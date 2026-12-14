// One loader for the YouTube IFrame API.
//
// There used to be two, one in the app and one in the room, each with its own `data-` attribute on the
// script tag and each installing its own `window.onYouTubeIframeAPIReady`. In a room both run, and the
// second one to install wins the callback: the loser's promise never settles, so a player waiting on it
// sits on "Connecting…" forever with a frame that never mounts. One module, one script, one callback,
// every caller resolved from the same place.
let apiPromise = null;

export function loadYouTubeApi() {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const settle = (value) => { if (value) resolve(value); else reject(new Error("The video player did not start.")); };
    const prior = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try { prior?.(); } catch { /* somebody else's callback is not our problem */ }
      settle(window.YT || null);
    };
    if (!document.querySelector("script[data-ct-youtube-api]")) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.dataset.ctYoutubeApi = "true";
      script.onerror = () => { apiPromise = null; script.remove(); reject(new Error("The video player could not load.")); };
      document.head.appendChild(script);
    }
  });
  return apiPromise;
}
