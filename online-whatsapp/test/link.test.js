import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { parseWhatsAppLines } from "../src/config.js";
import { createHttp } from "../src/http.js";
import { toInternational, WhatsAppLink } from "../src/link.js";
import { FakeWhatsApp } from "./fake-socket.js";

const A = "01012345678";
const B = "01112345678";
let wa, link, dir;

beforeEach(() => {
  wa = new FakeWhatsApp();
  dir = join(mkdtempSync(join(tmpdir(), "wa-")), "session");
  link = new WhatsAppLink({ openSocket: wa.openSocket, sessionDir: dir, ackWaitMs: 50, sendGapMs: 0 });
});

async function linked() {
  await link.start();
  await wa.last.scan();
}

test("a scan links the number and a restart comes back without one", async () => {
  await link.start();
  assert.equal(link.status().state, "qr");
  assert.equal(link.status().qr, "2@fake-qr-text");
  await wa.last.scan();
  assert.deepEqual([link.status().state, link.status().phone, link.status().qr], ["connected", "+201000000001", null]);

  await link.close();
  const again = new WhatsAppLink({ openSocket: wa.openSocket, sessionDir: dir });
  await again.start();
  assert.equal(again.status().state, "connected");
});

test("starting twice opens one connection", async () => {
  await Promise.all([link.start(), link.start()]);
  await link.start();
  assert.equal(wa.sockets.length, 1);
});

test("codes nobody scanned end the attempt, and it can start again", async () => {
  await link.start();
  wa.last.close(408);
  assert.deepEqual([link.status().state, link.status().problem], ["off", "qr_expired"]);
  await link.start();
  await wa.last.scan();
  assert.equal(link.status().state, "connected");
  assert.ok(existsSync(join(dir, "creds.json")));
});

test("a network cut reconnects; being removed from the phone forgets the session", async () => {
  await linked();
  wa.last.close(428);
  assert.equal(link.status().state, "reconnecting");
  await assert.rejects(link.check([A]), { code: "not_connected" });
  wa.last.update({ connection: "open" });
  assert.equal(link.status().state, "connected");

  wa.last.close(401);
  assert.deepEqual([link.status().state, link.status().problem, link.status().phone], ["off", "logged_out", null]);
  await link.start();
  assert.equal(link.status().state, "qr");
});

test("another program taking the session keeps it for later", async () => {
  await linked();
  wa.last.close(440);
  assert.deepEqual([link.status().state, link.status().problem], ["off", "replaced"]);
  await link.start();
  assert.equal(link.status().state, "connected");
});

test("unlinking logs out and removes the session", async () => {
  await linked();
  const sock = wa.last;
  await link.stop();
  assert.ok(sock.loggedOut && sock.destroyed);
  assert.equal(existsSync(dir), false);
  assert.equal(link.status().state, "off");
});

test("numbers are checked together and a found one is remembered", async () => {
  await linked();
  wa.absent.add(toInternational(B));
  assert.deepEqual(await link.check([A, B, A]), { [A]: true, [B]: false });
  assert.equal(wa.checks, 1);
  await link.check([A]);
  assert.equal(wa.checks, 1);
  await assert.rejects(link.check(["0223456789"]), { code: "bad_number" });
});

test("no answer from WhatsApp is an error, not «not on WhatsApp»", async () => {
  await linked();
  wa.offline = true;
  await assert.rejects(link.check([A]), { code: "failed" });
});

test("sending reports what WhatsApp said", async () => {
  await linked();
  assert.deepEqual(await link.send(A, "hello"), { confirmed: true });
  assert.deepEqual(wa.sent, [{ to: "201012345678", text: "hello" }]);
  wa.absent.add(toInternational(B));
  await assert.rejects(link.send(B, "x"), { code: "not_on_whatsapp" });
  wa.absent.clear();
  wa.refused.add(toInternational(B));
  await assert.rejects(link.send(B, "x"), { code: "refused" });
  // One failure does not hold up the next message.
  assert.deepEqual(await link.send(A, "again"), { confirmed: true });
  // No word back within the wait: said so.
  wa.last.sendMessage = async () => ({ key: { id: "SILENT" } });
  assert.deepEqual(await link.send(A, "quiet"), { confirmed: false });
});

test("the HTTP side needs the key and answers with plain codes", async (t) => {
  const key = "k".repeat(32);
  assert.throws(() => createHttp({ link, key: "short", qrImage: async () => "" }));
  const server = createHttp({ link, key, qrImage: async (s) => `img:${s}` });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const call = async (path, body, k = key) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method: body ? "POST" : "GET",
      headers: { "X-Key": k },
      body: body && JSON.stringify(body),
    });
    return [res.status, await res.json()];
  };
  assert.equal((await call("/status", null, "wrong"))[0], 401);
  assert.equal((await call("/nothing"))[0], 404);
  assert.deepEqual(await call("/send", { to: A, text: "x" }), [503, { code: "not_connected" }]);
  const [, body] = await call("/link", {});
  assert.deepEqual([body.state, body.qr], ["qr", "img:2@fake-qr-text"]);
  await wa.last.scan();
  assert.deepEqual(await call("/check", { numbers: [A] }), [200, { numbers: { [A]: true } }]);
  assert.equal((await call("/check", { numbers: [] }))[0], 400);
  assert.equal((await call("/send", { to: A, text: " " }))[0], 400);
  assert.equal((await call("/send", { to: A, text: "y".repeat(20000) }))[0], 400);
  assert.deepEqual(await call("/send", { to: A, text: "hi" }), [200, { confirmed: true }]);
});

test("only the WHATSAPP lines of the .env are read", () => {
  assert.deepEqual(parseWhatsAppLines("DB_PASSWORD=x\r\nWHATSAPP_KEY=abc=1\n#WHATSAPP_PORT=1\n"), { WHATSAPP_KEY: "abc=1" });
});
