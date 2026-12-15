import { KITSU_DEFAULT_BANNER } from "./kitsu-banner-default.js";

/**
 * The addresses for the My List banner, in order.
 *
 * The forest picture is what Kitsu answers when a title has no art. It is not what it shows while
 * it is still looking. While the lookup is pending the default is left out entirely: offered early,
 * it wins the race, so a title that does have a banner looked as if it had none.
 */
export function editorBannerSources({ customBanner = "", syncBanner = "", kitsuPending = false, defaultBanner = KITSU_DEFAULT_BANNER } = {}) {
  const fallbackDefault = kitsuPending ? "" : defaultBanner;
  if (customBanner) {
    return {
      src: customBanner,
      fallbackSrc: syncBanner || fallbackDefault,
      secondFallbackSrc: syncBanner ? fallbackDefault : "",
      finalFallbackSrc: fallbackDefault,
    };
  }
  return {
    src: syncBanner || fallbackDefault,
    fallbackSrc: fallbackDefault,
    secondFallbackSrc: "",
    finalFallbackSrc: fallbackDefault,
  };
}
