// VN-only transport using the collection's iframe/postMessage technique, but
// deliberately NOT its shared tape singleton, host, queue, or event handlers.
export function youtubeVideoId(url) {
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    const id = parsed.hostname === "youtu.be" ? parsed.pathname.slice(1)
      : /^(www\.)?youtube\.com$/.test(parsed.hostname) ? parsed.searchParams.get("v") : "";
    return /^[\w-]{11}$/.test(id || "") ? id : null;
  } catch { return null; }
}

export function createVnYouTubeAudio(videoId, label = "Visual novel soundtrack") {
  // A DOM event target also works in older Android WebViews.
  const events = document.createElement("span");
  const host = document.createElement("div");
  host.setAttribute(label === "Visual novel soundtrack" ? "data-vn-soundtrack" : "data-background-video", videoId);
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:200px;height:200px;opacity:.01;pointer-events:none;";
  const frame = document.createElement("iframe");
  frame.title = label;
  frame.width = "200"; frame.height = "200";
  frame.allow = "autoplay; encrypted-media";
  frame.tabIndex = -1;
  frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  const origin = "https://www.youtube.com";
  frame.src = `${origin}/embed/${videoId}?autoplay=0&controls=0&playsinline=1&enablejsapi=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`;
  let volume = 0, ready = false, wanted = false, destroyed = false, playing = false;
  let pending = null, resolvePlay, rejectPlay, watchdog;
  const post = message => { if (!destroyed) frame.contentWindow?.postMessage(JSON.stringify(message), origin); };
  const command = (func, args = []) => post({event:"command",func,args});
  const settle = error => {
    clearTimeout(watchdog);
    if (error) rejectPlay?.(error); else resolvePlay?.();
    pending = null; resolvePlay = rejectPlay = null;
  };
  const start = () => {
    if (!ready || !wanted || destroyed) return;
    command("setVolume", [Math.round(volume * 100)]);
    command("playVideo");
  };
  const receive = event => {
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    // The collection has a legacy global YouTube listener. Consume only this
    // frame's messages in capture phase so VN events cannot advance its queue.
    event.stopImmediatePropagation();
    let message;
    try { message = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return; }
    if (!message || destroyed) return;
    if (message.event === "onError") {
      settle(new Error("Soundtrack embedding unavailable"));
      events.dispatchEvent(new window.Event("error"));
      return;
    }
    if (message.event === "onAutoplayBlocked") {
      wanted = false; command("pauseVideo"); settle(new Error("Autoplay blocked")); return;
    }
    if (!ready && ["onReady", "initialDelivery", "infoDelivery"].includes(message.event)) {
      ready = true;
      command("addEventListener", ["onStateChange"]);
      command("addEventListener", ["onError"]);
      command("addEventListener", ["onAutoplayBlocked"]);
      start();
    }
    const state = message.event === "onStateChange" ? Number(message.info) : Number(message.info?.playerState);
    if (state === 1 || state === 2 || state === 0) playing = state === 1;
    if (state === 1) {
      if (wanted) settle(); else command("pauseVideo");
    } else if (state === 0 && wanted) { command("seekTo", [0, true]); command("playVideo"); }
  };
  window.addEventListener("message", receive, true);
  frame.addEventListener("load", () => post({event:"listening",id:`vn-ost-${videoId}`}));
  host.appendChild(frame); document.body.appendChild(host);
  return {
    get volume() { return volume; },
    set volume(value) { volume = Math.max(0, Math.min(1, Number(value) || 0)); if (ready) command("setVolume", [Math.round(volume * 100)]); },
    loop: true,
    get paused() { return !wanted; },
    addEventListener: (...args) => events.addEventListener(...args),
    removeEventListener: (...args) => events.removeEventListener(...args),
    play() {
      if (destroyed) return Promise.reject(new Error("Soundtrack closed"));
      if (pending) return pending;
      // Already playing: the player sends no new state, so waiting for one would time out and pause it.
      if (wanted && playing) return Promise.resolve();
      wanted = true;
      pending = new Promise((resolve,reject) => { resolvePlay=resolve; rejectPlay=reject; });
      const result = pending;
      watchdog = setTimeout(() => { wanted=false; command("pauseVideo"); settle(new Error("Playback did not start")); }, 12000);
      start(); return result;
    },
    pause() { wanted=false; playing=false; command("pauseVideo"); settle(new Error("Paused")); },
    destroy() {
      if (destroyed) return;
      wanted=false; command("pauseVideo"); settle(new Error("Soundtrack closed"));
      destroyed=true; window.removeEventListener("message", receive, true); host.remove();
    },
  };
}

// Keep just one silent prepared transport. Preparing never calls play or holds
// site music; the title hook adopts this exact frame when the user opens it.
let prepared = null;
let expiry = null;
export function discardPreparedVnAudio() {
  clearTimeout(expiry);
  prepared?.audio.destroy();
  prepared = null;
}
export function prepareVnAudio(url) {
  const id = youtubeVideoId(url);
  if (!id || prepared?.id === id) return;
  discardPreparedVnAudio();
  const audio = createVnYouTubeAudio(id);
  prepared = { id, audio };
  audio.addEventListener("error", () => { if (prepared?.audio === audio) discardPreparedVnAudio(); });
  expiry = setTimeout(discardPreparedVnAudio, 30000);
}
export function takeVnYouTubeAudio(id) {
  if (prepared?.id === id) {
    clearTimeout(expiry);
    const audio = prepared.audio;
    prepared = null;
    return audio;
  }
  discardPreparedVnAudio();
  return createVnYouTubeAudio(id);
}
