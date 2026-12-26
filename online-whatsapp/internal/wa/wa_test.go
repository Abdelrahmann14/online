package wa

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

const (
	a = "201012345678"
	b = "201112345678"
)

// world is a bridge on a real store whose WhatsApp is pretended.
type world struct {
	*Bridge
	state  string
	absent []string // answered "no"
	mute   []string // given no word at all
	fail   error
	asked  [][]string
	sent   []string
	now    time.Time
}

func pretend(t *testing.T) *world {
	t.Helper()
	br, err := Open(t.Context(), filepath.ToSlash(filepath.Join(t.TempDir(), "n.db")))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { br.gate.db.Close() })
	w := &world{Bridge: br, state: StateConnected, now: time.Now()}
	br.gate.now = func() time.Time { return w.now }
	br.gate.gap = func() time.Duration { return 0 }
	br.sendGap = func() time.Duration { return 0 }
	br.live = func() string {
		if w.state == StateConnected && !br.gate.AllResting().IsZero() {
			return StateResting
		}
		return w.state
	}
	br.isOn = func(_ context.Context, numbers []string) (out []types.IsOnWhatsAppResponse, err error) {
		w.asked = append(w.asked, numbers)
		if w.fail != nil {
			return nil, w.fail
		}
		for _, n := range numbers {
			if !slices.Contains(w.mute, n[1:]) {
				out = append(out, types.IsOnWhatsAppResponse{Query: n, IsIn: !slices.Contains(w.absent, n[1:])})
			}
		}
		return out, nil
	}
	br.deliver = func(_ context.Context, to types.JID, text string) error {
		if w.fail != nil {
			return w.fail
		}
		w.sent = append(w.sent, to.User+":"+text)
		return nil
	}
	return w
}

func (w *world) check(t *testing.T, want map[string]bool, wantErr error, numbers ...string) {
	t.Helper()
	got, err := w.Check(t.Context(), numbers)
	if !errors.Is(err, wantErr) || (err == nil && fmt.Sprint(got) != fmt.Sprint(want)) {
		t.Fatalf("got %v %v, want %v %v", got, err, want, wantErr)
	}
}

func TestCheckAsksTogetherAndOnlyWhatIsNotKnown(t *testing.T) {
	w := pretend(t)
	w.absent = []string{b}
	w.check(t, map[string]bool{a: true, b: false}, nil, a, b)
	w.check(t, map[string]bool{a: true, b: false}, nil, a, b)
	if len(w.asked) != 1 || w.gate.asked(time.Hour) != 2 {
		t.Fatalf("asked %v, counted %d", w.asked, w.gate.asked(time.Hour))
	}
	// They installed WhatsApp and came back: a "no" is soon asked again, a "yes" is not.
	w.absent, w.now = nil, w.now.Add(trustNo+time.Second)
	w.check(t, map[string]bool{a: true, b: true}, nil, a, b)
	if last := w.asked[1]; len(last) != 1 || last[0] != "+"+b {
		t.Fatalf("asked again about %v", last)
	}
	// What is known is answered with no connection at all.
	w.state = StateReconnecting
	w.check(t, map[string]bool{a: true}, nil, a)
	w.check(t, nil, ErrNotConnected, "201212345678")
}

func TestNoWordAboutANumberIsNotANo(t *testing.T) {
	w := pretend(t)
	w.mute = []string{b}
	w.check(t, map[string]bool{a: true}, nil, a, b)
	w.fail = errors.New("socket closed")
	w.check(t, nil, ErrFailed, b)
}

func TestTheHourlyCap(t *testing.T) {
	w := pretend(t)
	for i := range perHour / 2 {
		w.check(t, map[string]bool{num(2 * i): true, num(2*i + 1): true}, nil, num(2*i), num(2*i+1))
	}
	w.check(t, nil, ErrLimit, a)
	w.check(t, map[string]bool{num(0): true}, nil, num(0)) // known: not a question
	w.now = w.now.Add(61 * time.Minute)
	w.check(t, map[string]bool{a: true}, nil, a)
}

func num(i int) string { return fmt.Sprintf("2010%08d", i) }

func TestSlowDownRestsTheChecksButKnownStudentsStillGetTheirMessages(t *testing.T) {
	w := pretend(t)
	w.check(t, map[string]bool{a: true}, nil, a)
	w.fail = whatsmeow.ErrIQRateOverLimit
	w.check(t, nil, ErrResting, b)
	w.fail = nil
	w.check(t, nil, ErrResting, b)
	if ok, err := w.Send(t.Context(), a, "code"); !ok || err != nil {
		t.Fatalf("known number: %v %v", ok, err)
	}
	if s := w.Status(); s.State != StateConnected || s.RestingUntil == nil {
		t.Fatalf("%+v", s)
	}
	w.now = w.now.Add(restAfter + time.Minute)
	w.check(t, map[string]bool{b: true}, nil, b)
}

func TestARestrictedAccountStopsEverything(t *testing.T) {
	w := pretend(t)
	w.check(t, map[string]bool{a: true}, nil, a)
	w.onEvent(w.client(), &events.TemporaryBan{Expire: 2 * time.Hour})
	if _, err := w.Send(t.Context(), a, "code"); !errors.Is(err, ErrResting) {
		t.Fatalf("sent while restricted: %v", err)
	}
	w.now = w.now.Add(3 * time.Hour)
	if _, err := w.Send(t.Context(), a, "code"); err != nil {
		t.Fatal(err)
	}
}

func TestSend(t *testing.T) {
	w := pretend(t)
	w.absent = []string{b}
	if ok, err := w.Send(t.Context(), a, "hi"); !ok || err != nil || w.sent[0] != a+":hi" {
		t.Fatalf("%v %v %v", ok, err, w.sent)
	}
	if _, err := w.Send(t.Context(), b, "hi"); !errors.Is(err, ErrNotOnWhatsApp) {
		t.Fatal(err)
	}
	for give, want := range map[error]error{
		whatsmeow.ErrMessageTimedOut:                           nil, // may have gone: said by confirmed
		fmt.Errorf("%w 463", whatsmeow.ErrServerReturnedError): ErrRefused,
		whatsmeow.ErrNotConnected:                              ErrNotConnected,
		errors.New("something else"):                           ErrFailed,
	} {
		w.fail = give
		if ok, err := w.Send(t.Context(), a, "hi"); ok || !errors.Is(err, want) {
			t.Fatalf("%v: %v %v", give, ok, err)
		}
	}
	w.state = StateOff
	if _, err := w.Send(t.Context(), a, "hi"); !errors.Is(err, ErrNotConnected) {
		t.Fatal(err)
	}
}

func TestOneQuestionAtATime(t *testing.T) {
	w := pretend(t)
	done, err := w.gate.Take(t.Context(), 1)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancel()
	if _, err := w.gate.Take(ctx, 1); !errors.Is(err, ErrBusy) {
		t.Fatalf("two at once: %v", err)
	}
	done()
}

func TestAnEndedLinkSaysWhyAndIsReadyForANewOne(t *testing.T) {
	for reason, want := range map[events.ConnectFailureReason]string{
		events.ConnectFailureLoggedOut: ProblemRemoved, events.ConnectFailureMainDeviceGone: ProblemLocked,
		events.ConnectFailureUnknownLogout: ProblemBanned,
	} {
		w := pretend(t)
		w.live = w.liveState
		w.onEvent(w.client(), &events.LoggedOut{Reason: reason})
		if s := w.Status(); s.State != StateOff || s.Problem == nil || *s.Problem != want {
			t.Fatalf("%d: %+v", reason, s)
		}
	}
}

func TestHTTP(t *testing.T) {
	w := pretend(t)
	w.mute = []string{b}
	h := Handler(w, "the-shared-key-of-both-sides")
	call := func(method, path, key, body string) (int, map[string]any) {
		r := httptest.NewRequest(method, path, bytes.NewBufferString(body))
		r.Header.Set("X-Key", key)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, r)
		var out map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec.Code, out
	}
	const key = "the-shared-key-of-both-sides"
	if s, _ := call("GET", "/status", "wrong", ""); s != http.StatusUnauthorized {
		t.Fatal(s)
	}
	if s, o := call("GET", "/status", key, ""); s != 200 || o["state"] != StateConnected || o["cap_hour"] != float64(perHour) {
		t.Fatal(s, o)
	}
	s, o := call("POST", "/check", key, `{"numbers":["01012345678","01112345678"]}`)
	if got := o["numbers"].(map[string]any); s != 200 || got["01012345678"] != true || got["01112345678"] != nil || len(got) != 2 {
		t.Fatal(s, o)
	}
	for _, bad := range []string{``, `{}`, `{"numbers":["0223456789"]}`} {
		if s, _ := call("POST", "/check", key, bad); s != 400 {
			t.Fatal(bad, s)
		}
	}
	if s, o := call("POST", "/send", key, `{"to":"01012345678","text":" hi "}`); s != 200 || o["confirmed"] != true || w.sent[0] != a+":hi" {
		t.Fatal(s, o, w.sent)
	}
	if s, _ := call("POST", "/send", key, `{"to":"01012345678","text":" "}`); s != 400 {
		t.Fatal(s)
	}
	w.state = StateReconnecting
	if s, o := call("POST", "/send", key, `{"to":"01012345678","text":"hi"}`); s != 503 || o["code"] != "not_connected" {
		t.Fatal(s, o)
	}
}
