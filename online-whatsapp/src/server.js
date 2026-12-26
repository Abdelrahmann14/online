import { existsSync } from "node:fs";
import { join } from "node:path";
import QRCode from "qrcode";
import { openSocket } from "./baileys.js";
import { loadConfig } from "./config.js";
import { createHttp } from "./http.js";
import { WhatsAppLink } from "./link.js";

const config = loadConfig();
const link = new WhatsAppLink({
  openSocket,
  sessionDir: config.sessionDir,
  log: (line) => console.log(`${new Date().toISOString()} WhatsApp: ${line}`),
});
const qrImage = (text) => QRCode.toDataURL(text, { errorCorrectionLevel: "L", margin: 1, width: 640 });

const server = createHttp({ link, key: config.key, qrImage });
server.listen(config.port, "127.0.0.1", () => {
  console.log(`online-whatsapp on http://127.0.0.1:${config.port}`);
  // A number linked before comes back without a new scan.
  if (existsSync(join(config.sessionDir, "creds.json"))) {
    link.start().catch((e) => console.error("Could not resume the session:", e?.message));
  }
});

// A broken stanza must not take the service down with everyone's codes.
process.on("unhandledRejection", (e) => console.error("Unhandled:", e?.message ?? e));
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    server.close();
    await link.close();
    process.exit(0);
  });
}
