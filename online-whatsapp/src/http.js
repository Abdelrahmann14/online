// The service's HTTP face, for online-server only: it listens on this machine
// and every request must carry the shared key (without it any web page open on
// this computer could send messages from the number).
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { LinkError } from "./link.js";

const MAX_BODY = 16 * 1024;
const MAX_TEXT = 2000;
const STATUS = { not_connected: 503, failed: 502, refused: 502, not_on_whatsapp: 422, bad_number: 400 };

const digest = (s) => createHash("sha256").update(String(s)).digest();

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new LinkError("bad_request");
    chunks.push(c);
  }
  try {
    return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
  } catch {
    throw new LinkError("bad_request");
  }
}

export function createHttp({ link, key, qrImage }) {
  if (!key || key.length < 16) throw new Error("WHATSAPP_KEY is missing or shorter than 16 characters");
  const expected = digest(key);

  const routes = {
    "GET /status": async () => {
      const s = link.status();
      return { ...s, qr: s.qr ? await qrImage(s.qr) : null };
    },
    "POST /link": async () => {
      await link.start();
      return routes["GET /status"]();
    },
    "POST /unlink": async () => {
      await link.stop();
      return link.status();
    },
    "POST /check": async (body) => {
      const numbers = body.numbers;
      if (!Array.isArray(numbers) || !numbers.length || numbers.length > 10) throw new LinkError("bad_request");
      return { numbers: await link.check(numbers.map(String)) };
    },
    "POST /send": async (body) => {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text || text.length > MAX_TEXT) throw new LinkError("bad_request");
      return link.send(String(body.to ?? ""), text);
    },
  };

  return createServer(async (req, res) => {
    const reply = (status, body) => {
      const json = JSON.stringify(body);
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(json);
    };
    try {
      if (!timingSafeEqual(digest(req.headers["x-key"] ?? ""), expected)) return reply(401, { code: "unauthorized" });
      const route = routes[`${req.method} ${req.url}`];
      if (!route) return reply(404, { code: "not_found" });
      reply(200, await route(req.method === "POST" ? await readJson(req) : {}));
    } catch (e) {
      const code = e instanceof LinkError ? e.code : "failed";
      if (!(e instanceof LinkError)) console.error("Request failed:", e?.message);
      reply(code === "bad_request" ? 400 : (STATUS[code] ?? 500), { code });
    }
  });
}
