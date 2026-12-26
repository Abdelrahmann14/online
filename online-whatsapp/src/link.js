// The one linked WhatsApp number: linking by QR, staying connected, asking
// whether a number is on WhatsApp, and sending a text. Incoming messages are
// not read, stored or logged.
import { rm } from "node:fs/promises";

/** Egyptian mobile as the platform stores it (01xxxxxxxxx) to WhatsApp's form. */
export function toInternational(number) {
  const m = /^0(1[0125]\d{8})$/.exec(String(number ?? ""));
  return m ? `20${m[1]}` : null;
}

export class LinkError extends Error {
  /** @param {"not_connected"|"not_on_whatsapp"|"bad_number"|"refused"|"failed"} code */
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

/** What to tell the admin about a connection that ended for good. */
const FINAL = { 401: "logged_out", 403: "locked", 411: "logged_out", 440: "replaced" };
const LOGIN_FAILURES = {
  "temporarily-banned": "banned",
  banned: "banned",
  locked: "locked",
  "client-outdated": "outdated",
  "bad-client": "outdated",
};

const ACK_WAIT_MS = 8000;
/** A number found on WhatsApp is not asked about again for this long. */
const KNOWN_MS = 60 * 60 * 1000;
const SEND_GAP_MS = 400;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withTimeout(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new LinkError("failed", "timeout")), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

export class WhatsAppLink {
  #open;
  #dir;
  #log;
  #ackWait;
  #gap;
  #sock = null;
  /** Bumped by every start/stop, so events of an old socket are ignored. */
  #run = 0;
  #starting = null;
  #known = new Map();
  #acks = new Map();
  #queue = Promise.resolve();
  /** The last session removal: a new link waits for it. */
  #wiped = Promise.resolve();

  /** off | starting | qr | connected | reconnecting */
  state = "off";
  /** Why it is off or not coming back; null when all is well. */
  problem = null;
  qr = null;
  me = null;
  since = null;

  /**
   * @param openSocket async (dir) => { sock, paired }: an idle Baileys socket
   *                   (autoConnect: false) on the session kept in `dir`.
   */
  constructor({ openSocket, sessionDir, log = () => {}, ackWaitMs = ACK_WAIT_MS, sendGapMs = SEND_GAP_MS }) {
    this.#open = openSocket;
    this.#dir = sessionDir;
    this.#log = log;
    this.#ackWait = ackWaitMs;
    this.#gap = sendGapMs;
  }

  status() {
    return {
      state: this.state,
      problem: this.problem,
      qr: this.state === "qr" ? this.qr : null,
      phone: this.me?.phone ?? null,
      name: this.me?.name ?? null,
      since: this.since,
    };
  }

  /** Begins linking (or comes back on the saved session). Safe to call twice. */
  start() {
    if (this.state === "connected" || this.state === "qr") return Promise.resolve();
    if (!this.#starting) {
      this.#starting = this.#connect().finally(() => {
        this.#starting = null;
      });
    }
    return this.#starting;
  }

  async #connect() {
    const old = this.#sock;
    this.#sock = null;
    const run = ++this.#run;
    if (old) await old.destroy?.().catch(() => {});
    this.#set("starting", null);
    let sock, paired;
    try {
      await this.#wiped;
      ({ sock, paired } = await this.#open(this.#dir));
    } catch (e) {
      this.#set("off", "failed");
      throw e;
    }
    if (run !== this.#run) return void sock.destroy?.().catch(() => {});
    this.#sock = sock;
    if (paired) this.#set("reconnecting", null);
    sock.ev.on("connection.update", (u) => {
      if (run === this.#run) this.#onUpdate(u, sock);
    });
    sock.ev.on("messages.update", (list) => {
      for (const { key, update } of list) this.#onAck(key?.id, update);
    });
    // Resolves only once linked (minutes, while someone scans): not awaited.
    // How it ends arrives through connection.update.
    sock.connect().catch(() => {});
  }

  #onUpdate(u, sock) {
    if (u.passkeyRequired) this.problem = "passkey";
    if (u.loginFailure) this.problem = LOGIN_FAILURES[u.loginFailure.kind] ?? this.problem;
    if (u.qr) {
      this.qr = u.qr;
      this.#set("qr", null);
    }
    if (u.connection === "open") {
      const id = String(sock.user?.id ?? "").split(/[:@]/)[0];
      this.me = { phone: id ? `+${id}` : null, name: sock.user?.name ?? sock.user?.verifiedName ?? null };
      this.#set("connected", null);
      return;
    }
    if (u.connection !== "close") return;

    const code = u.lastDisconnect?.error?.output?.statusCode;
    const paired = !!sock.user;
    if (code === 515 || (paired && !(code in FINAL))) {
      // Right after the scan, a network cut, WhatsApp restarting: the socket
      // comes back by itself.
      this.#set("reconnecting", this.problem);
      return;
    }
    const problem = this.problem ?? FINAL[code] ?? (paired ? "failed" : "qr_expired");
    this.#drop();
    this.#set("off", problem);
    // A session WhatsApp ended, or one nobody scanned, is of no use any more.
    if (!paired || code === 401 || code === 411) this.#wipe();
  }

  /** Unlinks the number (also from the phone's list of linked devices). */
  async stop() {
    const sock = this.#sock;
    const paired = this.state === "connected";
    this.#drop();
    this.#set("off", null);
    if (sock) {
      if (paired) await withTimeout(sock.logout(), 5000).catch(() => {});
      await sock.destroy?.().catch(() => {});
    }
    await this.#wipe();
  }

  /** Process ending: close the connection, keep the session. */
  async close() {
    const sock = this.#sock;
    this.#drop();
    await sock?.destroy?.().catch(() => {});
  }

  /** { "01…": true | false } */
  async check(numbers) {
    const sock = this.#connected();
    const out = {};
    const ask = new Map();
    for (const n of new Set(numbers)) {
      const intl = toInternational(n);
      if (!intl) throw new LinkError("bad_number");
      if ((this.#known.get(intl) ?? 0) > Date.now()) out[n] = true;
      else ask.set(intl, n);
    }
    if (ask.size) {
      const found = await withTimeout(sock.onWhatsApp(...ask.keys()), 10_000).catch((e) => {
        throw e instanceof LinkError ? e : new LinkError("failed", e?.message);
      });
      // No answer at all is not "not on WhatsApp".
      if (!found) throw new LinkError("failed", "no answer");
      for (const n of ask.values()) out[n] = false;
      for (const f of found) {
        const intl = String(f.jid).split(/[:@]/)[0];
        if (f.exists && ask.has(intl)) {
          out[ask.get(intl)] = true;
          this.#known.set(intl, Date.now() + KNOWN_MS);
        }
      }
      if (this.#known.size > 5000) this.#forgetOld();
    }
    return out;
  }

  /** One at a time. Resolves to whether WhatsApp confirmed taking the message. */
  send(number, text) {
    const job = this.#queue.then(() => this.#sendNow(number, text));
    this.#queue = job.catch(() => {}).then(() => sleep(this.#gap));
    return job;
  }

  async #sendNow(number, text) {
    if (!(await this.check([number]))[number]) throw new LinkError("not_on_whatsapp");
    const sock = this.#connected();
    let id;
    try {
      const sent = await withTimeout(sock.sendMessage(`${toInternational(number)}@s.whatsapp.net`, { text }), 15_000);
      id = sent?.key?.id;
    } catch (e) {
      throw e instanceof LinkError ? e : new LinkError("failed", e?.message);
    }
    if (!id) throw new LinkError("failed", "no message id");
    const ack = await this.#ackOf(id);
    if (ack === "error") throw new LinkError("refused");
    return { confirmed: ack === "ok" };
  }

  /* The server's answer may arrive before anyone waits for it, so answers are
     kept for a while under the message's id. */
  #onAck(id, update) {
    if (!id || update?.status == null) return;
    const result = Number(update.status) === 0 ? "error" : Number(update.status) >= 2 ? "ok" : null;
    if (!result) return;
    const waiting = this.#acks.get(id);
    if (typeof waiting === "function") waiting(result);
    else this.#acks.set(id, result);
    if (this.#acks.size > 500) this.#acks.delete(this.#acks.keys().next().value);
  }

  async #ackOf(id) {
    const early = this.#acks.get(id);
    if (early) {
      this.#acks.delete(id);
      return early;
    }
    const ack = await Promise.race([
      new Promise((resolve) => this.#acks.set(id, resolve)),
      sleep(this.#ackWait).then(() => null),
    ]);
    this.#acks.delete(id);
    return ack;
  }

  #connected() {
    if (this.state !== "connected" || !this.#sock) throw new LinkError("not_connected");
    return this.#sock;
  }

  #set(state, problem) {
    if (this.state !== state) {
      this.since = new Date().toISOString();
      this.#log(`${state}${problem ? ` (${problem})` : ""}`);
    }
    this.state = state;
    this.problem = problem;
    if (state !== "qr") this.qr = null;
    if (state === "off") this.me = null;
  }

  #drop() {
    this.#run++;
    this.#sock = null;
    this.#known.clear();
  }

  #wipe() {
    this.#wiped = rm(this.#dir, { recursive: true, force: true, maxRetries: 3 }).catch((e) =>
      this.#log(`session not removed: ${e.message}`),
    );
    return this.#wiped;
  }

  #forgetOld() {
    const now = Date.now();
    for (const [k, until] of this.#known) if (until <= now) this.#known.delete(k);
  }
}
