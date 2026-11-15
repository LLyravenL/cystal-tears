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

// Local display aliases never replace the provider username used for syncing.
function displayNameKey(account) {
  return `ct-display-name:${account.provider}:${encodeURIComponent(account.username.toLowerCase())}`;
}
export function saveDisplayName(storage, account, value) {
  const name = String(value || "").trim();
  if (!name || name.length > 32 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new Error("Choose a name between 1 and 32 characters, without control characters.");
  }
  storage.setItem(displayNameKey(account), name);
  return name;
}
export function withDisplayName(storage, account, user) {
  const sourceName = user.sourceName || user.name;
  return { ...user, sourceName, name: storage.getItem(displayNameKey(account)) || sourceName };
}
