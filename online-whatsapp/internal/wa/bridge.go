// Package wa holds the platform's linked WhatsApp number: it says whether a number is on WhatsApp, at a
// pace WhatsApp puts up with, and sends the students' messages.
//
// It runs on the owner's laptop, on their home internet. Were the platform moved to a server, this program
// should stay on the laptop and be reached through a tunnel, never go out from the server's own address.
package wa

import (
	"context"
	"database/sql"
	"encoding/base64"
	"errors"
	"log"
	"math/rand/v2"
	"net/http"
	"strings"
	"sync"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/store/sqlstore"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	waLog "go.mau.fi/whatsmeow/util/log"
	"google.golang.org/protobuf/proto"
	_ "modernc.org/sqlite" // the database driver
	"rsc.io/qr"
)

// States of the number, as the dashboard shows them.
const (
	StateOff          = "off"
	StateStarting     = "starting"
	StateQR           = "qr"
	StateConnected    = "connected"
	StateReconnecting = "reconnecting"
	StateResting      = "resting"
)

// Problems: why the last link ended, or why it is not up.
const (
	ProblemExpired  = "qr_expired"
	ProblemRemoved  = "logged_out" // unlinked from the phone
	ProblemLocked   = "locked"
	ProblemBanned   = "banned"
	ProblemReplaced = "replaced"
	ProblemFailed   = "failed"
)

// Why something could not be done; the text is the code the api gets.
var (
	ErrNotConnected  = errors.New("not_connected")
	ErrNotOnWhatsApp = errors.New("not_on_whatsapp")
	ErrRefused       = errors.New("refused")
	ErrResting       = errors.New("resting")
	ErrLimit         = errors.New("limit")
	ErrBusy          = errors.New("busy")
	ErrFailed        = errors.New("failed")
)

const (
	firstRetry   = 5 * time.Second
	longestRetry = 30 * time.Second // a laptop's network comes and goes: be back soon after it
	refusedRetry = 5 * time.Minute
	linkWithin   = 4 * time.Minute
	askWithin    = 15 * time.Second
	sendWithin   = 20 * time.Second
)

// Bridge is the one linked number.
type Bridge struct {
	gate *Gate
	box  *sqlstore.Container
	wlog waLog.Logger
	kick chan struct{}

	// One message at a time, a moment apart; no hourly cap, each answers something a student just did.
	sending  sync.Mutex
	nextSend time.Time
	sendGap  func() time.Duration

	mu       sync.Mutex
	cli      *whatsmeow.Client
	linking  bool
	stopLink context.CancelFunc
	qrCode   string
	problem  string
	outdated bool
	retry    time.Duration
	nextTry  time.Time
	since    time.Time

	// What touches WhatsApp, replaced in tests.
	live    func() string
	isOn    func(context.Context, []string) ([]types.IsOnWhatsAppResponse, error)
	deliver func(context.Context, types.JID, string) error
}

// Open reads the store and prepares the session; Run connects it.
func Open(ctx context.Context, path string) (*Bridge, error) {
	db, err := sql.Open("sqlite", "file:"+path+"?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_txlock=immediate")
	if err != nil {
		return nil, err
	}
	gate, err := NewGate(db)
	if err != nil {
		return nil, err
	}
	// Errors only: the library's warnings name the numbers they are about.
	wlog := waLog.Stdout("whatsapp", "ERROR", false)
	box := sqlstore.NewWithDB(db, "sqlite3", wlog)
	if err := box.Upgrade(ctx); err != nil {
		return nil, err
	}
	store.SetOSInfo("Online", [3]uint32{1, 0, 0}) // the name in the phone's "linked devices"
	b := &Bridge{gate: gate, box: box, wlog: wlog, kick: make(chan struct{}, 1), retry: firstRetry, stopLink: func() {},
		sendGap: func() time.Duration { return time.Second + rand.N(1500*time.Millisecond) }}
	b.live = b.liveState
	b.isOn = func(ctx context.Context, numbers []string) ([]types.IsOnWhatsAppResponse, error) {
		return b.client().IsOnWhatsApp(ctx, numbers)
	}
	b.deliver = func(ctx context.Context, to types.JID, text string) error {
		_, err := b.client().SendMessage(ctx, to, &waE2E.Message{Conversation: proto.String(text)},
			whatsmeow.SendRequestExtra{Timeout: sendWithin})
		return err
	}
	dev, err := box.GetFirstDevice(ctx)
	if err != nil {
		return nil, err
	}
	b.use(dev)
	return b, nil
}

// use makes the client for a device. Callers hold mu, or run before anything else does.
func (b *Bridge) use(dev *store.Device) {
	cli := whatsmeow.NewClient(dev, b.wlog)
	cli.EnableAutoReconnect = false // tend does it
	cli.ManualHistorySyncDownload = true
	cli.AddEventHandler(func(e any) { b.onEvent(cli, e) })
	b.cli = cli
}

func (b *Bridge) nudge() {
	select {
	case b.kick <- struct{}{}:
	default:
	}
}

// Run keeps the number connected while it is linked, until ctx ends.
func (b *Bridge) Run(ctx context.Context) {
	t := time.NewTicker(2 * time.Second)
	defer t.Stop()
	for {
		b.tend(ctx)
		select {
		case <-ctx.Done():
			b.client().Disconnect()
			return
		case <-t.C:
		case <-b.kick:
		}
	}
}

func (b *Bridge) client() *whatsmeow.Client {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.cli
}

func (b *Bridge) tend(ctx context.Context) {
	b.mu.Lock()
	cli, linking, outdated := b.cli, b.linking, b.outdated
	due := !time.Now().Before(b.nextTry)
	b.mu.Unlock()
	if linking || cli.Store.ID == nil {
		return
	}
	resting := !b.gate.AllResting().IsZero()
	if cli.IsConnected() {
		if resting {
			cli.Disconnect()
		}
		return
	}
	if resting || !due {
		return
	}
	if outdated {
		b.refreshVersion(ctx)
	}
	b.mu.Lock()
	b.nextTry = time.Now().Add(b.retry)
	b.retry = min(b.retry*2, longestRetry)
	b.mu.Unlock()
	if err := cli.ConnectContext(ctx); err != nil && !errors.Is(err, whatsmeow.ErrAlreadyConnected) {
		log.Printf("could not connect: %v", err)
	}
}

func (b *Bridge) refreshVersion(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	v, err := whatsmeow.GetLatestVersion(ctx, http.DefaultClient)
	if err != nil {
		log.Printf("could not read WhatsApp's current version: %v", err)
		return
	}
	store.SetWAVersion(*v)
	b.mu.Lock()
	b.outdated = false
	b.mu.Unlock()
}

func (b *Bridge) onEvent(cli *whatsmeow.Client, e any) {
	switch v := e.(type) {
	case *events.Connected:
		log.Printf("connected")
		b.mu.Lock()
		b.problem, b.retry, b.nextTry, b.since = "", firstRetry, time.Now().Add(2*firstRetry), time.Now()
		b.mu.Unlock()
	case *events.Disconnected:
		log.Printf("disconnected")
		b.nudge()
	case *events.LoggedOut:
		why := ProblemRemoved
		switch v.Reason {
		case events.ConnectFailureMainDeviceGone: // 403, which WhatsApp's own code calls LOCKED
			why = ProblemLocked
		case events.ConnectFailureUnknownLogout: // 406: BANNED
			why = ProblemBanned
		}
		log.Printf("the link ended: %s (%d)", why, int(v.Reason))
		b.renew(cli, why)
	case *events.TemporaryBan:
		until := time.Now().Add(max(v.Expire, time.Hour))
		log.Printf("WhatsApp restricted the number (%d) until %s", int(v.Code), until.UTC().Format(time.RFC3339))
		_ = b.gate.RestAll(until)
	case *events.NotifyAccountReachoutTimelock:
		// WhatsApp's own warning that the account is limited, before any ban.
		if v.IsActive {
			until := time.Now().Add(restAfter)
			if v.TimeEnforcementEnds.After(until) {
				until = v.TimeEnforcementEnds.Time
			}
			log.Printf("WhatsApp limited the account (%s) until %s", v.EnforcementType, until.UTC().Format(time.RFC3339))
			_ = b.gate.RestAll(until)
			b.nudge()
		}
	case *events.ClientOutdated:
		b.mu.Lock()
		b.outdated = true
		b.mu.Unlock()
	case *events.PairSuccess:
		b.gate.Fresh()
		log.Printf("a number was linked")
	case *events.StreamReplaced:
		log.Printf("another program opened this number's session")
		b.mu.Lock()
		b.problem, b.nextTry = ProblemReplaced, time.Now().Add(refusedRetry)
		b.mu.Unlock()
	case *events.ConnectFailure:
		log.Printf("WhatsApp refused the connection (%d)", int(v.Reason))
		b.mu.Lock()
		b.nextTry = time.Now().Add(refusedRetry)
		b.mu.Unlock()
	}
	// Messages are never read, kept or logged.
}

// renew puts an empty device in place of one whose link ended.
func (b *Bridge) renew(old *whatsmeow.Client, problem string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.cli != old {
		return
	}
	b.problem = problem
	b.use(b.box.NewDevice())
}

// Link starts linking a number; Status carries the code to scan. Nothing to do when one is linked, or a
// code is already up.
func (b *Bridge) Link(ctx context.Context) error {
	b.mu.Lock()
	outdated := b.outdated
	b.mu.Unlock()
	if outdated {
		b.refreshVersion(ctx)
	}
	b.mu.Lock()
	if b.cli.Store.ID != nil || b.linking {
		b.mu.Unlock()
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, linkWithin)
	b.linking, b.qrCode, b.problem, b.stopLink = true, "", "", cancel
	b.use(b.box.NewDevice())
	cli := b.cli
	b.mu.Unlock()

	codes, err := cli.GetQRChannel(ctx)
	if err == nil {
		err = cli.ConnectContext(context.WithoutCancel(ctx))
	}
	if err != nil {
		cancel()
		log.Printf("linking could not start: %v", err)
		b.endLink(cli, ProblemFailed)
		return ErrFailed
	}
	go func() {
		defer cancel()
		b.endLink(cli, b.followLink(ctx, cli, codes))
	}()
	return nil
}

// followLink keeps the shown code current and returns why the linking ended, "" for a linked number or a
// cancelled link.
func (b *Bridge) followLink(ctx context.Context, cli *whatsmeow.Client, codes <-chan whatsmeow.QRChannelItem) string {
	for {
		var it whatsmeow.QRChannelItem
		select {
		case it = <-codes: // closed only after one of the last events below
		case <-ctx.Done():
		}
		switch it.Event {
		case whatsmeow.QRChannelEventCode:
			b.mu.Lock()
			b.qrCode = it.Code
			b.mu.Unlock()
			continue
		case whatsmeow.QRChannelSuccess.Event:
			return ""
		}
		if cli.Store.ID != nil {
			return ""
		}
		cli.Disconnect()
		switch it.Event {
		case whatsmeow.QRChannelTimeout.Event:
			return ProblemExpired
		case "":
			if errors.Is(ctx.Err(), context.Canceled) {
				return ""
			}
			return ProblemExpired
		case whatsmeow.QRChannelClientOutdated.Event:
			b.mu.Lock()
			b.outdated = true
			b.mu.Unlock()
		}
		log.Printf("linking failed: %s %v", it.Event, it.Error)
		return ProblemFailed
	}
}

func (b *Bridge) endLink(cli *whatsmeow.Client, problem string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.cli != cli {
		return // a newer link took its place
	}
	b.linking, b.qrCode, b.problem = false, "", problem
	// The library reconnects by itself right after a scan; give it room before tend steps in.
	b.nextTry = time.Now().Add(firstRetry)
}

// Unlink stops showing a code, or removes the number, on WhatsApp's side too when it can be reached.
func (b *Bridge) Unlink(ctx context.Context) error {
	b.mu.Lock()
	if b.linking && b.cli.Store.ID == nil {
		b.stopLink()
		b.linking, b.qrCode = false, ""
	}
	cli := b.cli
	b.mu.Unlock()
	if cli.Store.ID == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, askWithin)
	defer cancel()
	if err := cli.Logout(ctx); err != nil {
		log.Printf("unlinked here only: %v", err)
		cli.Disconnect()
		if err := cli.Store.Delete(context.WithoutCancel(ctx)); err != nil {
			return err
		}
	}
	b.renew(cli, "")
	return nil
}

func (b *Bridge) ready() error {
	switch b.live() {
	case StateConnected:
		return nil
	case StateResting:
		return ErrResting
	default:
		return ErrNotConnected
	}
}

// Check says which of these numbers (international digits, no +) are on WhatsApp. A number WhatsApp gives
// no word about is left out: that is not a "no". What is already known is not asked again.
func (b *Bridge) Check(ctx context.Context, numbers []string) (map[string]bool, error) {
	out := map[string]bool{}
	var ask []string
	for _, n := range numbers {
		if yes, known := b.gate.Answer(n); known {
			out[n] = yes
		} else {
			ask = append(ask, "+"+n)
		}
	}
	if len(ask) == 0 {
		return out, nil
	}
	if err := b.ready(); err != nil {
		return nil, err
	}
	done, err := b.gate.Take(ctx, len(ask))
	if err != nil {
		return nil, err
	}
	defer done()
	if err := b.ready(); err != nil { // it may have dropped while waiting for the turn
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, askWithin)
	defer cancel()
	res, err := b.isOn(ctx, ask)
	if errors.Is(err, whatsmeow.ErrIQRateOverLimit) {
		until := time.Now().Add(restAfter)
		log.Printf("WhatsApp asked to slow down: no checks until %s", until.UTC().Format(time.RFC3339))
		_ = b.gate.RestChecks(until)
		return nil, ErrResting
	}
	// Answers may come with an error about storing a side detail; they still count.
	if err != nil && len(res) == 0 {
		log.Printf("a check failed: %v", err)
		return nil, ErrFailed
	}
	for _, r := range res {
		n := strings.TrimPrefix(r.Query, "+")
		out[n] = r.IsIn
		b.gate.Keep(n, r.IsIn)
	}
	return out, nil
}

// Send sends a text. confirmed is false when WhatsApp said nothing back in time: it may have gone.
func (b *Bridge) Send(ctx context.Context, digits, text string) (confirmed bool, err error) {
	if err := b.ready(); err != nil {
		return false, err
	}
	if yes, _ := b.gate.Answer(digits); !yes {
		found, err := b.Check(ctx, []string{digits})
		if err != nil {
			return false, err
		}
		if yes, known := found[digits]; known && !yes {
			return false, ErrNotOnWhatsApp
		}
	}
	b.sending.Lock()
	defer b.sending.Unlock()
	select {
	case <-time.After(time.Until(b.nextSend)):
	case <-ctx.Done():
		return false, ErrBusy
	}
	defer func() { b.nextSend = time.Now().Add(b.sendGap()) }()
	if err := b.ready(); err != nil {
		return false, err
	}
	// Finished even if the caller gives up: half a send is the one thing nobody could explain.
	err = b.deliver(context.WithoutCancel(ctx), types.NewJID(digits, types.DefaultUserServer), text)
	switch {
	case err == nil:
		return true, nil
	case errors.Is(err, whatsmeow.ErrMessageTimedOut):
		return false, nil
	case errors.Is(err, whatsmeow.ErrRecipientNotOnWhatsApp):
		return false, ErrNotOnWhatsApp
	case errors.Is(err, whatsmeow.ErrServerReturnedError):
		log.Printf("WhatsApp refused a message: %v", err)
		return false, ErrRefused
	case errors.Is(err, whatsmeow.ErrNotConnected), errors.Is(err, whatsmeow.ErrNotLoggedIn):
		return false, ErrNotConnected
	}
	log.Printf("a message failed: %T", err) // the error's text may name the number
	return false, ErrFailed
}

func (b *Bridge) liveState() string {
	b.mu.Lock()
	cli, linking, code := b.cli, b.linking, b.qrCode
	b.mu.Unlock()
	switch {
	case linking && code != "":
		return StateQR
	case linking:
		return StateStarting
	case cli.Store.ID == nil:
		return StateOff
	case !b.gate.AllResting().IsZero():
		return StateResting
	case cli.IsLoggedIn() && cli.IsConnected():
		return StateConnected
	default:
		return StateReconnecting
	}
}

// Status is what the dashboard shows. Empty strings and zero times are sent as null.
type Status struct {
	State        string     `json:"state"`
	Problem      *string    `json:"problem"`
	QR           *string    `json:"qr"` // a data: address of the code's picture
	Phone        *string    `json:"phone"`
	Name         *string    `json:"name"`
	Since        *time.Time `json:"since"`
	RestingUntil *time.Time `json:"resting_until"`
	UsedHour     int        `json:"used_hour"`
	CapHour      int        `json:"cap_hour"`
}

func some(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func when(t time.Time) *time.Time {
	if t.IsZero() {
		return nil
	}
	return &t
}

// Status reads the number and the hour's use.
func (b *Bridge) Status() Status {
	s := Status{State: b.live(), UsedHour: b.gate.asked(time.Hour), CapHour: perHour, RestingUntil: when(b.gate.Resting())}
	b.mu.Lock()
	code, dev := b.qrCode, b.cli.Store
	s.Problem = some(b.problem)
	if s.State == StateConnected {
		s.Since = when(b.since)
	}
	b.mu.Unlock()
	if id := dev.ID; id != nil {
		s.Phone, s.Name = some("+"+id.User), some(dev.PushName)
	}
	if s.State == StateQR && code != "" {
		if c, err := qr.Encode(code, qr.M); err == nil {
			c.Scale = 6
			s.QR = some("data:image/png;base64," + base64.StdEncoding.EncodeToString(c.PNG()))
		}
	}
	return s
}
