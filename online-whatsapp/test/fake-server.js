// The real service on a pretend WhatsApp, for trying the whole platform with
// no number: node test/fake-server.js. Needs its own WHATSAPP_KEY/PORT.
// Extra: POST /scan, GET /sent, POST /absent {numbers}, POST /drop {code}.
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import QRCode from "qrcode";
import { createHttp } from "../src/http.js";
import { toInternational, WhatsAppLink } from "../src/link.js";
import { FakeWhatsApp } from "./fake-socket.js";

const wa = new FakeWhatsApp();
const link = new WhatsAppLink({ openSocket: wa.openSocket, sessionDir: join(mkdtempSync(join(tmpdir(), "wa-")), "s") });
const real = createHttp({
  link,
  key: process.env.WHATSAPP_KEY,
  qrImage: (t) => QRCode.toDataURL(t.padEnd(230, "x"), { errorCorrectionLevel: "L", margin: 1, width: 640 }),
});
const extra = {
  "/scan": () => wa.last.scan(),
  "/sent": () => wa.sent,
  "/absent": ({ numbers }) => void (wa.absent = new Set(numbers.map(toInternational))),
  "/drop": ({ code }) => wa.last.close(code),
  "/open": () => wa.last.update({ connection: "open" }),
};
createServer(async (req, res) => {
  const run = extra[req.url];
  if (!run) return real.emit("request", req, res);
  let raw = "";
  for await (const c of req) raw += c;
  res.end(JSON.stringify((await run(raw ? JSON.parse(raw) : {})) ?? {}));
}).listen(Number(process.env.WHATSAPP_PORT), "127.0.0.1", () => console.log("fake WhatsApp ready"));
