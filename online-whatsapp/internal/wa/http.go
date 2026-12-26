package wa

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"
	"strings"
)

const maxText = 2000

var egyptian = regexp.MustCompile(`^01[0125][0-9]{8}$`)

// Number is the platform's one WhatsApp number: Bridge, or the pretend one that trials use.
type Number interface {
	Status() Status
	Link(ctx context.Context) error
	Unlink(ctx context.Context) error
	Check(ctx context.Context, digits []string) (map[string]bool, error)
	Send(ctx context.Context, digits, text string) (confirmed bool, err error)
}

var statuses = map[error]int{
	ErrNotConnected: http.StatusServiceUnavailable, ErrResting: http.StatusServiceUnavailable,
	ErrLimit: http.StatusTooManyRequests, ErrBusy: http.StatusTooManyRequests,
	ErrNotOnWhatsApp: http.StatusUnprocessableEntity,
	ErrRefused:       http.StatusBadGateway, ErrFailed: http.StatusBadGateway,
}

// Handler is the bridge's small API, for online-server only. Every request carries the shared key: without
// it, any web page open on this computer could send messages from the number.
func Handler(n Number, key string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /status", func(w http.ResponseWriter, _ *http.Request) { write(w, 200, n.Status()) })
	mux.HandleFunc("POST /link", func(w http.ResponseWriter, r *http.Request) {
		if err := n.Link(context.WithoutCancel(r.Context())); err != nil {
			refuse(w, err)
			return
		}
		write(w, 200, n.Status())
	})
	mux.HandleFunc("POST /unlink", func(w http.ResponseWriter, r *http.Request) {
		if err := n.Unlink(r.Context()); err != nil {
			refuse(w, err)
			return
		}
		write(w, 200, n.Status())
	})
	mux.HandleFunc("POST /check", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Numbers []string }
		if !read(w, r, &in) || len(in.Numbers) == 0 || len(in.Numbers) > 5 || !all(in.Numbers) {
			write(w, 400, map[string]string{"code": "bad_request"})
			return
		}
		digits := make([]string, len(in.Numbers))
		for i, s := range in.Numbers {
			digits[i] = "2" + s
		}
		found, err := n.Check(r.Context(), digits)
		if err != nil {
			refuse(w, err)
			return
		}
		out := map[string]*bool{} // null: WhatsApp gave no word about it
		for _, s := range in.Numbers {
			out[s] = nil
			if yes, known := found["2"+s]; known {
				out[s] = &yes
			}
		}
		write(w, 200, map[string]any{"numbers": out})
	})
	mux.HandleFunc("POST /send", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ To, Text string }
		if !read(w, r, &in) || !egyptian.MatchString(in.To) || strings.TrimSpace(in.Text) == "" || len(in.Text) > maxText {
			write(w, 400, map[string]string{"code": "bad_request"})
			return
		}
		confirmed, err := n.Send(r.Context(), "2"+in.To, strings.TrimSpace(in.Text))
		if err != nil {
			refuse(w, err)
			return
		}
		write(w, 200, map[string]bool{"confirmed": confirmed})
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Key")), []byte(key)) != 1 {
			write(w, 401, map[string]string{"code": "unauthorized"})
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func all(numbers []string) bool {
	for _, n := range numbers {
		if !egyptian.MatchString(n) {
			return false
		}
	}
	return true
}

func read(w http.ResponseWriter, r *http.Request, into any) bool {
	return json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(into) == nil
}

func refuse(w http.ResponseWriter, err error) {
	for known, status := range statuses {
		if errors.Is(err, known) {
			write(w, status, map[string]string{"code": known.Error()})
			return
		}
	}
	log.Printf("a request failed: %T", err)
	write(w, 500, map[string]string{"code": "failed"})
}

func write(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
