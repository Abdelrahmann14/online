// bridge holds the platform's WhatsApp number and answers online-server only.
//
//	WHATSAPP_KEY    the key both sides share, 16 characters or more
//	WHATSAPP_PORT   where it listens on this machine (8011)
//	WHATSAPP_STORE  the session's database (~/.online-whatsapp/number.db)
//
// What is not in the environment is read from online-server/.env, so the key is written once.
package main

import (
	"cmp"
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"online/whatsapp/internal/wa"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

// setting reads the environment, then the .env's WHATSAPP_ line. The file's other secrets are not ours.
func setting(name string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	b, err := os.ReadFile(filepath.Join("..", "online-server", ".env"))
	if err != nil {
		return ""
	}
	for line := range strings.Lines(string(b)) {
		if k, v, ok := strings.Cut(strings.TrimSpace(line), "="); ok && strings.TrimSpace(k) == name {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	key := setting("WHATSAPP_KEY")
	if len(key) < 16 {
		return errors.New("WHATSAPP_KEY is missing or shorter than 16 characters")
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	// Whoever has this file can use the number: it stays out of the project (a public repository in a
	// synced folder).
	path := cmp.Or(setting("WHATSAPP_STORE"), filepath.Join(home, ".online-whatsapp", "number.db"))
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	b, err := wa.Open(ctx, filepath.ToSlash(path))
	if err != nil {
		return err
	}
	srv := &http.Server{Addr: "127.0.0.1:" + cmp.Or(setting("WHATSAPP_PORT"), "8011"), Handler: wa.Handler(b, key),
		ReadHeaderTimeout: 5 * time.Second, WriteTimeout: 90 * time.Second}
	go func() {
		<-ctx.Done()
		end, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(end)
	}()
	finished := make(chan struct{})
	go func() { defer close(finished); b.Run(ctx) }()
	log.Printf("listening on %s", srv.Addr)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-finished
	return nil
}
