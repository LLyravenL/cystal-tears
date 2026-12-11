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

function avatarOverrideKey(account) {
  return `ct-profile-avatar:${account.provider}:${encodeURIComponent(account.username.toLowerCase())}`;
}

function validMalAvatarUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && ["cdn.myanimelist.net", "myanimelist.cdn-dena.com"].includes(url.hostname.toLowerCase())
      && url.pathname.toLowerCase().includes("/userimages/");
  } catch {
    return false;
  }
}

export function readAvatarOverride(storage, account) {
  if (!account || account.provider !== "mal") return "";
  return storage.getItem(avatarOverrideKey(account)) || "";
}

export function saveAvatarOverride(storage, account, value) {
  if (!account || account.provider !== "mal") throw new Error("Custom profile pictures are available for MyAnimeList profiles.");
  const avatar = String(value || "").trim();
  const dataImage = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(avatar);
  if ((!dataImage && !validMalAvatarUrl(avatar)) || avatar.length > 1_500_000) {
    throw new Error("Choose a smaller photo or paste a valid MyAnimeList user-image URL.");
  }
  storage.setItem(avatarOverrideKey(account), avatar);
  return avatar;
}

export function clearAvatarOverride(storage, account) {
  if (account?.provider === "mal") storage.removeItem(avatarOverrideKey(account));
}

export function withAvatarOverride(storage, account, user) {
  const avatar = readAvatarOverride(storage, account);
  if (!avatar) return user;
  const originalAvatar = user.avatarOriginal || user.avatar || { large: "", medium: "" };
  return {
    ...user,
    avatarOriginal: originalAvatar,
    avatarIsCustom: true,
    avatar: { ...originalAvatar, large: avatar, medium: avatar },
  };
}
