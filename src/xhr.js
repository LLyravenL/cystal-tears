// src/xhr.js
// Small XMLHttpRequest wrapper for Tenrai, TMDB and other catalogue calls.
// Old Android WebViews (including Android 6) can be missing or unreliable with
// fetch/AbortController, while XMLHttpRequest works everywhere, so these calls
// use this module instead. Deliberately ES5-style: no async/await, no template
// literals in the hot path, no Object.entries/includes.

var DEFAULT_TIMEOUT = 20000;

function parseBody(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    return undefined; // Marks "body was not valid JSON".
  }
}

/**
 * Performs an HTTP request with XMLHttpRequest.
 * Resolves with { ok, status, data, text } for every HTTP response (2xx or not).
 * Rejects only for network failures, aborts, timeouts and invalid requests.
 *
 * @param {string} url
 * @param {{method?: string, headers?: Object, body?: string, timeout?: number, withCredentials?: boolean}} [options]
 * @returns {Promise<{ok: boolean, status: number, data: any, text: string}>}
 */
export function xhrRequest(url, options) {
  var opts = options || {};
  var method = (opts.method || "GET").toUpperCase();
  var timeout = opts.timeout || DEFAULT_TIMEOUT;

  return new Promise(function (resolve, reject) {
    var xhr;
    var timer = null;
    var settled = false;

    function settle(fn, value) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn(value);
    }

    try {
      xhr = new XMLHttpRequest();
      xhr.open(method, url, true);
      if (opts.withCredentials) xhr.withCredentials = true;

      var headers = opts.headers || {};
      for (var name in headers) {
        if (Object.prototype.hasOwnProperty.call(headers, name)) {
          xhr.setRequestHeader(name, headers[name]);
        }
      }

      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        // status 0 means the request never got an HTTP response (offline, CORS
        // refusal, abort, or timeout handled below).
        if (!xhr.status) {
          settle(reject, new Error("Network request failed."));
          return;
        }
        var text = xhr.responseText || "";
        settle(resolve, {
          ok: xhr.status >= 200 && xhr.status < 300,
          status: xhr.status,
          data: parseBody(text),
          text: text,
        });
      };

      xhr.onerror = function () {
        settle(reject, new Error("Network request failed."));
      };

      timer = setTimeout(function () {
        settle(reject, new Error("Request timed out."));
        try {
          xhr.abort();
        } catch (e) {}
      }, timeout);

      xhr.send(opts.body == null ? null : opts.body);
    } catch (e) {
      settle(reject, e instanceof Error ? e : new Error("Request could not be sent."));
    }
  });
}

/**
 * Like xhrRequest, but resolves with the parsed JSON body for 2xx responses.
 * Rejects with an Error carrying `status` and `data` for non-2xx responses, and
 * when a successful response is not valid JSON.
 */
export function xhrJson(url, options) {
  return xhrRequest(url, options).then(function (res) {
    if (!res.ok) {
      var error = new Error("Request failed with status " + res.status + ".");
      error.status = res.status;
      error.data = res.data;
      throw error;
    }
    if (res.data === undefined) {
      throw new Error("Response was not valid JSON.");
    }
    return res.data;
  });
}
