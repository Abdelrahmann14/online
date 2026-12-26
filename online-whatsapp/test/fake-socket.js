// A stand-in for WhatsApp with the parts of a Baileys socket link.js uses, so
// linking, checking and sending can be tried with no real number.
import { EventEmitter } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

export class FakeWhatsApp {
  /** Numbers (international) that are not on WhatsApp. */
  absent = new Set();
  /** Numbers WhatsApp refuses to deliver to. */
  refused = new Set();
  sent = [];
  sockets = [];
  checks = 0;
  offline = false;
  #n = 0;

  openSocket = async (dir) => {
    await mkdir(dir, { recursive: true });
    const file = join(dir, "creds.json");
    const paired = existsSync(file) && !!JSON.parse(await readFile(file, "utf8")).me;
    const sock = new FakeSocket(this, file, paired);
    this.sockets.push(sock);
    return { sock, paired };
  };
  get last() {
    return this.sockets.at(-1);
  }
  nextId() {
    return `FAKE${++this.#n}`;
  }
}

class FakeSocket {
  ev = new EventEmitter();
  user = null;
  destroyed = false;
  loggedOut = false;

  constructor(wa, file, paired) {
    this.wa = wa;
    this.file = file;
    if (paired) this.user = { id: "201000000001:7@s.whatsapp.net", name: "Test" };
  }
  update(u) {
    this.ev.emit("connection.update", u);
  }
  async connect() {
    this.update({ connection: "connecting" });
    if (this.user) this.update({ connection: "open" });
    else this.update({ qr: "2@fake-qr-text" });
  }
  /** Someone scanned the code: paired, WhatsApp restarts, then it is open. */
  async scan() {
    this.user = { id: "201000000001:7@s.whatsapp.net", name: "Test" };
    await writeFile(this.file, JSON.stringify({ me: this.user }));
    this.close(515);
    this.update({ connection: "open" });
  }
  close(statusCode) {
    this.update({ connection: "close", lastDisconnect: { error: { output: { statusCode } } } });
  }
  async onWhatsApp(...numbers) {
    this.wa.checks++;
    if (this.wa.offline) return undefined;
    return numbers.filter((n) => !this.wa.absent.has(n)).map((n) => ({ jid: `${n}@s.whatsapp.net`, exists: true }));
  }
  async sendMessage(jid, { text }) {
    const id = this.wa.nextId();
    const to = jid.split("@")[0];
    const status = this.wa.refused.has(to) ? 0 : 2;
    if (status) this.wa.sent.push({ to, text });
    this.ev.emit("messages.update", [{ key: { id }, update: { status } }]);
    return { key: { id } };
  }
  async logout() {
    this.loggedOut = true;
  }
  async destroy() {
    this.destroyed = true;
  }
}
