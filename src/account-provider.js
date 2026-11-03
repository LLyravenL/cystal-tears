// Username-only, read-only profile connections. One provider is saved at a time.
export const ACCOUNT_PROVIDER_KEY = "ct-anime-account-provider";
export const ACCOUNT_USERNAME_KEYS = {
  anilist: "ct-anilist-username", // keep the existing key for current users
  mal: "ct-myanimelist-username",
};

export function accountProviderName(provider) {
  return provider === "mal" ? "MyAnimeList" : "AniList";
}

export function readSavedAccount(storage) {
  const preferred = storage.getItem(ACCOUNT_PROVIDER_KEY);
  if (preferred === "anilist" || preferred === "mal") {
    const username = storage.getItem(ACCOUNT_USERNAME_KEYS[preferred])?.trim();
    return username ? { provider: preferred, username } : null;
  }
  // Before MAL support there was no provider key, so an existing AniList login
  // must continue to work without asking the user to sign in again.
  for (const provider of ["anilist", "mal"]) {
    const username = storage.getItem(ACCOUNT_USERNAME_KEYS[provider])?.trim();
    if (username) return { provider, username };
  }
  return null;
}

export function saveSavedAccount(storage, provider, username) {
  if (!Object.hasOwn(ACCOUNT_USERNAME_KEYS, provider)) throw new Error("Unknown account provider.");
  const clean = String(username || "").trim();
  if (!clean) throw new Error("Enter a username.");
  clearSavedAccount(storage);
  storage.setItem(ACCOUNT_PROVIDER_KEY, provider);
  storage.setItem(ACCOUNT_USERNAME_KEYS[provider], clean);
  return { provider, username: clean };
}

export function clearSavedAccount(storage) {
  storage.removeItem(ACCOUNT_PROVIDER_KEY);
  for (const key of Object.values(ACCOUNT_USERNAME_KEYS)) storage.removeItem(key);
}
