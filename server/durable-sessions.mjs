import { createClient } from "redis";
import { RedisStore } from "connect-redis";
import { createFileSessionStore } from "./session-store.mjs";

// OAuth credentials remain server-side. Redis/Valkey must itself have durable
// storage and be private, authenticated, and encrypted in transit where needed.
export async function openSessionStore({ url = process.env.REDIS_URL, production = false, log = () => {}, makeClient = createClient } = {}) {
  if (!url) {
    if (production) log("REDIS_URL is not configured: local session files may be lost on deployment or instance replacement.");
    const store = createFileSessionStore({ log });
    return { store, kind: "file", close: async () => store.close() };
  }
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error("Invalid REDIS_URL for session storage."); }
  if (!['redis:', 'rediss:'].includes(parsed.protocol)) throw new Error("REDIS_URL must use redis:// or rediss://.");

  const client = makeClient({
    url,
    disableOfflineQueue: true,
    socket: { connectTimeout: 5000, reconnectStrategy: retries => Math.min(1000 * 2 ** Math.min(retries, 5), 30000) },
  });
  // Do not log connection errors: client error strings can contain credentials or addresses.
  client.on("error", () => log("Session store connection error; requests cannot use saved sessions until it reconnects."));
  let timer;
  try {
    await Promise.race([
      client.connect(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Session store connection timed out.")), 10000); }),
    ]);
  } catch {
    try { client.destroy(); } catch { /* already closed */ }
    throw new Error("Could not connect to the configured session store; refusing to start with temporary sessions.");
  } finally { clearTimeout(timer); }
  const store = new RedisStore({ client, prefix: "ct:session:", ttl: 30 * 86400 });
  // RedisStore.touch extends the key TTL without rewriting its stored cookie.
  // Socket tickets must use that live TTL, not the cookie's older saved expiry.
  store.getLiveExpiry = async (sid) => {
    const remaining = await client.pTTL(store.prefix + sid);
    return remaining > 0 ? Date.now() + remaining : 0;
  };
  return {
    store,
    kind: "redis",
    client,
    close: async () => { if (client.isOpen) await client.close(); },
  };
}
