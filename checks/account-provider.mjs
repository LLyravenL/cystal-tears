// Provider persistence and mutual-exclusion checks. No browser or network needed.
import assert from "node:assert/strict";
import {
  ACCOUNT_PROVIDER_KEY,
  ACCOUNT_USERNAME_KEYS,
  accountProviderName,
  clearSavedAccount,
  readSavedAccount,
  saveSavedAccount, saveDisplayName, withDisplayName,
  clearAvatarOverride, readAvatarOverride, saveAvatarOverride, withAvatarOverride,
} from "../src/account-provider.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    has: (key) => values.has(key),
  };
}

const cases = [
  ["display aliases preserve source identity, avatar and syncing username", () => {
    const storage = memoryStorage();
    const account = saveSavedAccount(storage, "anilist", "PrivateHandle");
    const original = { name: "PrivateHandle", avatar: { medium: "provider-avatar" }, siteUrl: "https://anilist.co/user/PrivateHandle" };
    assert.equal(saveDisplayName(storage, account, "  Moon Reader  "), "Moon Reader");
    const user = withDisplayName(storage, account, original);
    assert.equal(user.name, "Moon Reader");
    assert.equal(user.sourceName, "PrivateHandle");
    assert.deepEqual(user.avatar, original.avatar);
    assert.equal(user.siteUrl, original.siteUrl);
    assert.equal(readSavedAccount(storage).username, "PrivateHandle");
    assert.equal(withDisplayName(storage, account, user).sourceName, "PrivateHandle");
    clearSavedAccount(storage);
    assert.equal(withDisplayName(storage, account, original).name, "Moon Reader", "Alias survives reconnect and refresh");
    assert.equal(withDisplayName(storage, {provider:"mal",username:"PrivateHandle"}, original).name, "PrivateHandle");
    assert.equal(withDisplayName(storage, {provider:"anilist",username:"SomeoneElse"}, original).name, "PrivateHandle");
    for (const invalid of ["", "   ", "x".repeat(33), "bad\nname"]) assert.throws(() => saveDisplayName(storage, account, invalid));
    assert.equal(withDisplayName(storage, account, original).name, "Moon Reader", "Invalid edits preserve the saved alias");
  }],
  ["an empty browser has no saved account", () => {
    assert.equal(readSavedAccount(memoryStorage()), null);
  }],
  ["an existing AniList-only login survives the provider migration", () => {
    const storage = memoryStorage({ [ACCOUNT_USERNAME_KEYS.anilist]: "  ExistingUser  " });
    assert.deepEqual(readSavedAccount(storage), { provider: "anilist", username: "ExistingUser" });
  }],
  ["saving MAL removes every trace of the AniList login", () => {
    const storage = memoryStorage({
      [ACCOUNT_PROVIDER_KEY]: "anilist",
      [ACCOUNT_USERNAME_KEYS.anilist]: "AniUser",
    });
    assert.deepEqual(saveSavedAccount(storage, "mal", "  MalUser  "), { provider: "mal", username: "MalUser" });
    assert.equal(storage.has(ACCOUNT_USERNAME_KEYS.anilist), false);
    assert.deepEqual(readSavedAccount(storage), { provider: "mal", username: "MalUser" });
  }],
  ["switching back to AniList removes the MAL login", () => {
    const storage = memoryStorage();
    saveSavedAccount(storage, "mal", "MalUser");
    saveSavedAccount(storage, "anilist", "AniUser");
    assert.equal(storage.has(ACCOUNT_USERNAME_KEYS.mal), false);
    assert.deepEqual(readSavedAccount(storage), { provider: "anilist", username: "AniUser" });
  }],
  ["logout clears both providers so both login choices can return", () => {
    const storage = memoryStorage();
    saveSavedAccount(storage, "mal", "MalUser");
    clearSavedAccount(storage);
    assert.equal(storage.has(ACCOUNT_PROVIDER_KEY), false);
    assert.equal(storage.has(ACCOUNT_USERNAME_KEYS.anilist), false);
    assert.equal(storage.has(ACCOUNT_USERNAME_KEYS.mal), false);
    assert.equal(readSavedAccount(storage), null);
  }],
  ["unknown providers and inherited object keys are rejected", () => {
    const storage = memoryStorage();
    assert.throws(() => saveSavedAccount(storage, "other", "User"), /Unknown account provider/);
    assert.throws(() => saveSavedAccount(storage, "toString", "User"), /Unknown account provider/);
    assert.equal(readSavedAccount(storage), null);
  }],
  ["blank usernames do not erase a working connection", () => {
    const storage = memoryStorage();
    saveSavedAccount(storage, "anilist", "AniUser");
    assert.throws(() => saveSavedAccount(storage, "mal", "   "), /Enter a username/);
    assert.deepEqual(readSavedAccount(storage), { provider: "anilist", username: "AniUser" });
  }],
  ["a MAL image URL override is stored per account and preserves the imported image for reset", () => {
    const storage = memoryStorage();
    const account = saveSavedAccount(storage, "mal", "Leloill-vi");
    const original = { large: "", medium: "" };
    const image = "https://cdn.myanimelist.net/s/common/userimages/a8e8364e-1f05-413c-b82c-e552ed024294_225w?s=104fda2328af749bb2669c0892ac1bb8";
    assert.equal(saveAvatarOverride(storage, account, image), image);
    const user = withAvatarOverride(storage, account, { name: "Leloill-vi", avatar: original });
    assert.equal(user.avatar.large, image);
    assert.equal(user.avatarIsCustom, true);
    assert.deepEqual(user.avatarOriginal, original);
    assert.equal(readAvatarOverride(storage, account), image);
    clearAvatarOverride(storage, account);
    assert.equal(readAvatarOverride(storage, account), "");
    assert.deepEqual(withAvatarOverride(storage, account, { avatar: original }).avatar, original);
  }],
  ["gallery photos accept compressed raster data but reject unsafe URLs and oversized values", () => {
    const storage = memoryStorage();
    const account = saveSavedAccount(storage, "mal", "GalleryUser");
    const dataImage = "data:image/jpeg;base64,Zm9v";
    assert.equal(saveAvatarOverride(storage, account, dataImage), dataImage);
    assert.throws(() => saveAvatarOverride(storage, account, "https://evil.example/userimages/a.jpg"));
    assert.throws(() => saveAvatarOverride(storage, account, "http://cdn.myanimelist.net/images/userimages/a.jpg"));
    assert.throws(() => saveAvatarOverride(storage, account, "data:image/svg+xml;base64,PHN2Zz4="));
    assert.throws(() => saveAvatarOverride(storage, account, `data:image/jpeg;base64,${"A".repeat(1_500_001)}`));
  }],
  ["avatar overrides stay MAL-only and are isolated by account", () => {
    const storage = memoryStorage();
    const mal = { provider: "mal", username: "User" };
    const other = { provider: "mal", username: "Other" };
    const ani = { provider: "anilist", username: "User" };
    const value = "https://cdn.myanimelist.net/images/userimages/1.jpg";
    assert.throws(() => saveAvatarOverride(storage, ani, value));
    saveAvatarOverride(storage, mal, value);
    assert.equal(readAvatarOverride(storage, mal), value);
    assert.equal(readAvatarOverride(storage, other), "");
    assert.equal(withAvatarOverride(storage, ani, { avatar: { large: "ani" } }).avatar.large, "ani");
  }],
  ["provider names are consistent across Profile and Statistics", () => {
    assert.equal(accountProviderName("anilist"), "AniList");
    assert.equal(accountProviderName("mal"), "MyAnimeList");
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log("ok   -", name);
  } catch (error) {
    failed++;
    console.log("FAIL -", name, "\n     ", error.message);
  }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
