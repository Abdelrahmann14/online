// fake is the bridge's API over a pretend WhatsApp, for trying the whole platform with no number. Never
// run it for real. It needs its own WHATSAPP_KEY and WHATSAPP_PORT. Extra, with no key: POST /scan,
// GET /sent, POST /absent {"numbers"}, POST /mute {"numbers"}, POST /state {"state"}, POST /refuse {"code"}.
package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"slices"
	"strings"
	"sync"
	"time"

	"online/whatsapp/internal/wa"
	"rsc.io/qr"
)

type pretend struct {
	mu           sync.Mutex
	state        string
	absent, mute []string
	refuse       error
	sent         []map[string]string
}

func (p *pretend) Status() wa.Status {
	p.mu.Lock()
	defer p.mu.Unlock()
	s := wa.Status{State: p.state, CapHour: 100, UsedHour: 12}
	switch p.state {
	case wa.StateQR:
		c, _ := qr.Encode(strings.Repeat("pretend code ", 18), qr.M)
		c.Scale = 6
		img := "data:image/png;base64," + base64.StdEncoding.EncodeToString(c.PNG())
		s.QR = &img
	case wa.StateConnected, wa.StateReconnecting, wa.StateResting:
		phone, name, now := "+201000000001", "Test", time.Now()
		s.Phone, s.Name, s.Since = &phone, &name, &now
		if p.state == wa.StateResting {
			until := now.Add(12 * time.Hour)
			s.RestingUntil = &until
		}
	}
	return s
}

func (p *pretend) set(state string) { p.mu.Lock(); p.state = state; p.mu.Unlock() }

func (p *pretend) Link(context.Context) error {
	if p.Status().State == wa.StateOff {
		p.set(wa.StateQR)
	}
	return nil
}

func (p *pretend) Unlink(context.Context) error { p.set(wa.StateOff); return nil }

func (p *pretend) ready() error {
	switch p.state {
	case wa.StateConnected:
		return p.refuse
	case wa.StateResting:
		return wa.ErrResting
	}
	return wa.ErrNotConnected
}

func (p *pretend) Check(_ context.Context, digits []string) (map[string]bool, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.ready(); err != nil {
		return nil, err
	}
	out := map[string]bool{}
	for _, d := range digits {
		if !slices.Contains(p.mute, d[1:]) {
			out[d] = !slices.Contains(p.absent, d[1:])
		}
	}
	return out, nil
}

func (p *pretend) Send(_ context.Context, digits, text string) (bool, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.ready(); err != nil {
		return false, err
	}
	if slices.Contains(p.absent, digits[1:]) {
		return false, wa.ErrNotOnWhatsApp
	}
	p.sent = append(p.sent, map[string]string{"to": digits, "text": text})
	return true, nil
}

func main() {
	p := &pretend{state: wa.StateOff}
	mux := http.NewServeMux()
	mux.Handle("/", wa.Handler(p, os.Getenv("WHATSAPP_KEY")))
	type in struct {
		Numbers     []string
		State, Code string
	}
	control := func(do func(in)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			var body in
			_ = json.NewDecoder(r.Body).Decode(&body)
			p.mu.Lock()
			do(body)
			_ = json.NewEncoder(w).Encode(p.sent)
			p.mu.Unlock()
		}
	}
	mux.HandleFunc("POST /scan", control(func(in) { p.state = wa.StateConnected }))
	mux.HandleFunc("GET /sent", control(func(in) {}))
	mux.HandleFunc("POST /absent", control(func(i in) { p.absent = i.Numbers }))
	mux.HandleFunc("POST /mute", control(func(i in) { p.mute = i.Numbers }))
	mux.HandleFunc("POST /state", control(func(i in) { p.state = i.State }))
	mux.HandleFunc("POST /refuse", control(func(i in) {
		p.refuse = nil
		for _, e := range []error{wa.ErrLimit, wa.ErrBusy, wa.ErrFailed, wa.ErrRefused} {
			if e.Error() == i.Code {
				p.refuse = e
			}
		}
	}))
	log.Println("pretend WhatsApp on " + os.Getenv("WHATSAPP_PORT"))
	log.Fatal(http.ListenAndServe("127.0.0.1:"+os.Getenv("WHATSAPP_PORT"), mux))
}
