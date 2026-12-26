// Settings: real environment variables first, then online-server/.env (the API
// and this service share the key, so locally it is written in one place). Only
// the WHATSAPP_* lines of that file are read; its other secrets are not ours.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ENV_FILE = fileURLToPath(new URL("../../online-server/.env", import.meta.url));

export function parseWhatsAppLines(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(WHATSAPP_[A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

export function loadConfig(env = process.env) {
  let file = {};
  try {
    file = parseWhatsAppLines(readFileSync(ENV_FILE, "utf8"));
  } catch {
    // no .env (hosted): environment variables only
  }
  const get = (k) => env[k] || file[k] || "";
  return {
    key: get("WHATSAPP_KEY"),
    port: Number(get("WHATSAPP_PORT")) || 8011,
    // The linked number's keys: whoever has this folder can use the number. It
    // stays out of the project (public repository, OneDrive-synced folder).
    sessionDir: get("WHATSAPP_SESSION_DIR") || join(homedir(), ".online-whatsapp", "session"),
  };
}
