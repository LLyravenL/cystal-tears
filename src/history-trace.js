// A small tape recorder for history.
//
// Back navigation is the one thing that cannot be checked from here: it depends on the phone, the
// gesture and the browser chrome. So the page records every push, replace and pop into
// sessionStorage, and ?vndiag=1 prints the last two dozen. Reproduce the problem, open the
// diagnostics, and the sequence - which entry was on screen, which marker it carried, and how
// long the history was - is on the page instead of in a guess.

const KEY = "ct-history-trace";
const MAX = 24;

function read() {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(list) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
  } catch {
    /* private mode: the trace is a convenience, not a feature */
  }
}

export function trace(kind, detail = {}) {
  const list = read();
  list.push({ at: new Date().toISOString().slice(11, 19), kind, ...detail });
  write(list);
}

export function readTrace() {
  return read();
}

export function clearTrace() {
  write([]);
}

const marker = (state) => {
  if (!state || typeof state !== "object") return "none";
  if (state.vn) return `vn:${state.vn}`;
  if (state.ctNav && state.ctNav.view) return `view:${state.ctNav.view}`;
  return "bare";
};

export function installHistoryTrace() {
  if (typeof window === "undefined" || window.__ctTraceInstalled) return;
  window.__ctTraceInstalled = true;

  try {
    for (const method of ["pushState", "replaceState"]) {
      const original = window.history[method].bind(window.history);
      window.history[method] = (state, ...rest) => {
        const result = original(state, ...rest);
        trace(method, { marker: marker(state), len: window.history.length });
        return result;
      };
    }
  } catch {
    /* a WebView that refuses history has nothing to record */
  }

  window.addEventListener("popstate", () => {
    trace("pop", { marker: marker(window.history.state), len: window.history.length });
  });
}
