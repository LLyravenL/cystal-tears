// The "request to add" channel, from the browser's side.
//
// Nothing here is required for the page to work: if the route is missing (an older deploy,
// or the site served statically) the button reports that it couldn't send and the rest of
// the title page carries on.

const JSON_HEADERS = { "Content-Type": "application/json", Accept: "application/json" };

export async function readRequests() {
  const res = await fetch("/api/vn/requests", { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`requests ${res.status}`);
  return res.json();
}

export async function askForNovel({ id, title }) {
  const res = await fetch("/api/vn/requests", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ vndbId: id, title }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `requests ${res.status}`);
  return data;
}

export async function clearRequest(id) {
  const res = await fetch(`/api/vn/requests/${encodeURIComponent(id)}/done`, { method: "POST" });
  if (!res.ok) throw new Error(`requests ${res.status}`);
  return res.json();
}
