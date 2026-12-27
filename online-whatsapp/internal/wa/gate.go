package wa

import (
	"context"
	"database/sql"
	"math/rand/v2"
	"time"
)

// Every question about a number passes here, one at a time with a gap, because bulk checking is what gets
// a number restricted. What is known from use: at 1000 an hour WhatsApp locks a number within a day, with
// no warning first; at 100 an hour one has kept working. Nothing in between has been tried.
const (
	minGap      = 1500 * time.Millisecond
	maxGap      = 3500 * time.Millisecond
	waitForTurn = 20 * time.Second
	perHour     = 300 // the owner's figure (2026-12-27)
	restAfter   = 12 * time.Hour

	// A "yes" is kept for good. A "no" is asked again soon: the student may install WhatsApp and come back.
	trustNo = 10 * time.Minute
)

// Gate paces the questions and remembers, across restarts, how many were asked and what the answers were.
type Gate struct {
	db   *sql.DB
	turn chan struct{}
	now  func() time.Time
	gap  func() time.Duration
	next time.Time // read and written only by whoever holds the turn
}

// NewGate makes the gate's tables when they are not there.
func NewGate(db *sql.DB) (*Gate, error) {
	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS gate_asks (at INTEGER NOT NULL);
		CREATE INDEX IF NOT EXISTS gate_asks_at ON gate_asks(at);
		CREATE TABLE IF NOT EXISTS gate_meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
		CREATE TABLE IF NOT EXISTS gate_answers (digits TEXT PRIMARY KEY, yes INTEGER NOT NULL, at INTEGER NOT NULL);`); err != nil {
		return nil, err
	}
	return &Gate{db: db, turn: make(chan struct{}, 1), now: time.Now,
		gap: func() time.Duration { return minGap + rand.N(maxGap-minGap) }}, nil
}

func (g *Gate) meta(k string) time.Time {
	var v int64
	if g.db.QueryRow(`SELECT v FROM gate_meta WHERE k = ?`, k).Scan(&v) != nil || v == 0 {
		return time.Time{}
	}
	return time.Unix(v, 0)
}

func (g *Gate) setMeta(k string, t time.Time) error {
	_, err := g.db.Exec(`INSERT INTO gate_meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v`, k, t.Unix())
	return err
}

func (g *Gate) until(k string) time.Time {
	if t := g.meta(k); t.After(g.now()) {
		return t
	}
	return time.Time{}
}

// RestChecks stops the questions until t; messages still go. For "slow down".
func (g *Gate) RestChecks(t time.Time) error { return g.setMeta("checks_rest_until", t) }

// RestAll stops everything until t. For a restricted account.
func (g *Gate) RestAll(t time.Time) error { return g.setMeta("all_rest_until", t) }

// AllResting and Resting are zero when there is no such rest now; Resting is the later of the two.
func (g *Gate) AllResting() time.Time { return g.until("all_rest_until") }
func (g *Gate) Resting() time.Time {
	a, c := g.until("all_rest_until"), g.until("checks_rest_until")
	if a.After(c) {
		return a
	}
	return c
}

// Fresh forgets the rests: they were the old number's.
func (g *Gate) Fresh() {
	_, _ = g.db.Exec(`DELETE FROM gate_meta WHERE k IN ('all_rest_until', 'checks_rest_until')`)
}

func (g *Gate) asked(within time.Duration) int {
	var n int
	if g.db.QueryRow(`SELECT count(*) FROM gate_asks WHERE at > ?`, g.now().Add(-within).Unix()).Scan(&n) != nil {
		return perHour // cannot count: ask nothing rather than ask without a limit
	}
	return n
}

// Answer is what is already known about a number.
func (g *Gate) Answer(digits string) (yes, known bool) {
	var at int64
	if g.db.QueryRow(`SELECT yes, at FROM gate_answers WHERE digits = ?`, digits).Scan(&yes, &at) != nil {
		return false, false
	}
	return yes, yes || g.now().Sub(time.Unix(at, 0)) < trustNo
}

// Keep stores an answer.
func (g *Gate) Keep(digits string, yes bool) {
	_, _ = g.db.Exec(`INSERT INTO gate_answers (digits, yes, at) VALUES (?, ?, ?)
		ON CONFLICT (digits) DO UPDATE SET yes = excluded.yes, at = excluded.at`, digits, yes, g.now().Unix())
}

// Take waits for a turn to ask about n numbers. On a nil error the caller asks its one question, then
// calls done; otherwise there is nothing to release.
func (g *Gate) Take(ctx context.Context, n int) (done func(), err error) {
	ctx, cancel := context.WithTimeout(ctx, waitForTurn)
	defer cancel()
	select {
	case g.turn <- struct{}{}:
	case <-ctx.Done():
		return nil, ErrBusy
	}
	release := func() { <-g.turn }
	if !g.Resting().IsZero() {
		release()
		return nil, ErrResting
	}
	if g.asked(time.Hour)+n > perHour {
		release()
		return nil, ErrLimit
	}
	if d := g.next.Sub(g.now()); d > 0 {
		select {
		case <-time.After(d):
		case <-ctx.Done():
			release()
			return nil, ErrBusy
		}
	}
	// Counted before it is asked: a question that failed half way was still seen by WhatsApp.
	now := g.now().Unix()
	for range n {
		if _, err := g.db.Exec(`INSERT INTO gate_asks (at) VALUES (?)`, now); err != nil {
			release()
			return nil, ErrFailed
		}
	}
	_, _ = g.db.Exec(`DELETE FROM gate_asks WHERE at < ?`, g.now().Add(-48*time.Hour).Unix())
	return func() {
		g.next = g.now().Add(g.gap())
		release()
	}, nil
}
