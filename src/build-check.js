// Is this phone running the site that is actually deployed?
//
// Twice now a fix has been merged, deployed, and reported as "nothing changed" on an Android 6
// phone. That browser caches HTML and a module graph with no ceremony, so a page can happily keep
// running last week's bundle. This checks the address the page was served from for the name of the
// bundle this page is running; if the server now points at a different one, the page is stale and
// says so, with a reload that cannot be answered from cache.

const CHECK_MS = 4 * 60 * 1000;

function ownBundle() {
  const scripts = Array.from(document.querySelectorAll("script[src]"));
  const named = scripts
    .map((script) => script.getAttribute("src") || "")
    .filter((src) => /\/assets\/index-[\w-]+\.js$/.test(src));
  return named[0] || "";
}

async function isStale() {
  const mine = ownBundle();
  if (!mine) return false;
  const file = mine.split("/").pop() || "";
  try {
    const res = await fetch(`${location.pathname}${location.search}`, {
      cache: "no-store",
      headers: { Accept: "text/html" },
    });
    if (!res.ok) return false;
    const html = await res.text();
    // the new document names its own bundle; if that is not ours, the page is out of date
    return html.includes("/assets/index-") && !html.includes(file);
  } catch {
    return false;
  }
}

export function installBuildCheck({ onChange } = {}) {
  let stopped = false;
  let last = false;

  const run = () => {
    if (stopped || document.visibilityState === "hidden") return;
    isStale().then((stale) => {
      if (stopped || stale === last) return;
      last = stale;
      onChange?.(stale);
    });
  };

  const timer = window.setInterval(run, CHECK_MS);
  document.addEventListener("visibilitychange", run);
  window.addEventListener("focus", run);
  window.setTimeout(run, 12000);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", run);
    window.removeEventListener("focus", run);
  };
}

export function reloadForFreshBuild() {
  try {
    const url = new URL(location.href);
    url.searchParams.set("v", String(Date.now()));
    location.replace(url.toString());
  } catch {
    location.reload();
  }
}
