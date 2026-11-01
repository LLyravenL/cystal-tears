// Viewer preference: skip the opening and ending themes. On by default (the embeds' own default).
// Remembered in this browser. Only servers whose documented embed options accept it get the setting.
export const SKIP_OP_ED_KEY = "ct-skip-op-ed";

export function readSkipOpEd(storage) {
  try {
    const raw = storage?.getItem(SKIP_OP_ED_KEY);
    return raw === null || raw === undefined ? true : JSON.parse(raw) !== false;
  } catch {
    return true;
  }
}

export function writeSkipOpEd(storage, value) {
  try {
    storage?.setItem(SKIP_OP_ED_KEY, JSON.stringify(!!value));
  } catch {
    // Storage can be unavailable (private mode). The choice then lasts for this visit only.
  }
}

// Servers whose embed documents an auto-skip option, keyed by the PROVIDERS key in App.jsx.
// Koenigsegg (anixo.buzz): autoSkipIntro / autoSkipOutro, 1 or 0, from the provider's own docs.
// Hennessey (AniFlow): autoskipIntro / autoskipOutro, 1 or 0, from the project's README.
const SKIP_PARAMS = {
  koenigsegg: (on) => `autoSkipIntro=${on ? 1 : 0}&autoSkipOutro=${on ? 1 : 0}`,
  hennessey: (on) => `autoskipIntro=${on ? 1 : 0}&autoskipOutro=${on ? 1 : 0}`,
};

export const supportsSkipSetting = (providerKey) => Object.prototype.hasOwnProperty.call(SKIP_PARAMS, providerKey);

// Adds the skip parameters to an embed URL, if this server takes them. Other URLs are returned unchanged.
export function withSkipSetting(providerKey, url, on) {
  if (!url || !supportsSkipSetting(providerKey)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${SKIP_PARAMS[providerKey](on)}`;
}
