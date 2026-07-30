/**
 * TrainerDB Boost — background service worker
 *
 * Only job: fetch a FIDE ratings profile page on behalf of the content
 * script. This has to happen here (not in content.js) because a content
 * script's fetch() is still subject to the browser's normal cross-origin
 * rules — a page running on trainerdb.com can't just fetch
 * ratings.fide.com. An extension's background worker can, because
 * "ratings.fide.com" is declared in host_permissions in manifest.json.
 *
 * This does NOT use any official FIDE API (FIDE doesn't offer a public
 * one) — it fetches the public profile page's HTML and the content
 * script regex-parses a rating out of it. That's inherently fragile: if
 * FIDE changes their page layout, parsing will need updating. See
 * README.md -> Assumptions & Limitations.
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "TDB_FIDE_LOOKUP") {
    const fideId = String(message.fideId || "").trim();
    if (!/^\d{5,10}$/.test(fideId)) {
      sendResponse({ ok: false, error: "That doesn't look like a valid FIDE ID (expects 5-10 digits)." });
      return true;
    }

    fetch(`https://ratings.fide.com/profile/${encodeURIComponent(fideId)}`)
      .then((r) => {
        if (!r.ok) throw new Error(`FIDE site responded with ${r.status}`);
        return r.text();
      })
      .then((html) => sendResponse({ ok: true, html }))
      .catch((err) => sendResponse({ ok: false, error: String(err.message || err) }));

    return true; // keep the message channel open for the async response
  }
  return false;
});
