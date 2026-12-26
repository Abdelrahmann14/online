// The real WhatsApp connection (Baileys: WhatsApp Web's own protocol, the
// number is one of the phone's "linked devices").
import makeWASocket, {
  Browsers,
  isJidBroadcast,
  isJidGroup,
  isJidNewsletter,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from "baileys";
import pino from "pino";

// Silent: the library's logs carry phone numbers and message contents.
const logger = pino({ level: "silent" });

export async function openSocket(dir) {
  const { state, saveCreds } = await useMultiFileAuthState(dir);
  const sock = makeWASocket({
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
    logger,
    autoConnect: false, // connect() when asked; it then reconnects by itself
    browser: Browsers.windows("Chrome"),
    // Sending only: the phone keeps its own notifications, no old chats are
    // downloaded, and groups, channels and statuses are skipped.
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    shouldIgnoreJid: (jid) => !!(isJidGroup(jid) || isJidBroadcast(jid) || isJidNewsletter(jid)),
  });
  sock.ev.on("creds.update", saveCreds);
  return { sock, paired: !!state.creds.me };
}
