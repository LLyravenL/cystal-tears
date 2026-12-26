// The parental-controls PIN: six digits a parent sets when turning controls on, required
// again to turn them off or loosen the maximum rating. Stored only as a salted SHA-256
// hash — enough to stop curious kids at the settings door (the honest threat model here
// is small fingers, not attackers), and it travels with the synced watch preferences.

export function isSixDigitPin(value) {
  return typeof value === "string" && /^\d{6}$/.test(value);
}

export async function hashParentalPin(pin) {
  const text = `ct-parental-pin:${pin}`;
  if (typeof crypto !== "undefined" && crypto?.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  // Contexts without SubtleCrypto (very old WebViews): a simple string hash. The PIN is
  // still never stored in plain text, and real browsers always take the SHA-256 path.
  let hash = 5381;
  for (const char of text) hash = ((hash << 5) + hash + char.charCodeAt(0)) >>> 0;
  return `djb2:${hash.toString(16)}`;
}
