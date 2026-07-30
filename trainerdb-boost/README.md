# TrainerDB Boost

A Chrome extension for [TrainerDB](https://trainerdb.com) that bundles five feature groups, each tied to a real gap or bug found while using the site as a coach — not a generic add-on.

## What it does

The extension adds a small floating knight-icon button to every trainerdb.com page. Clicking it opens a panel with four tabs:

### 🔧 Fixes
Bugs found directly during exploration:
- **Dark mode** — full-page dark theme, saved via `chrome.storage` (the UI was flagged as plain/flat).
- **Fix filters** — one-click reset for the job filters ("Clear All" didn't work; combining filters confused the results). Clears the page's query-string/hash state and reloads.
- **Export jobs** — dumps visible job listings to CSV using a generic repeated-card detector (no hard-coded class names, since the live authenticated DOM wasn't inspectable ahead of time).
- **Auto-retry blog** — clicking a blog post sometimes showed an error. Watches the rendered page for error text and reloads once (see limitation below on why this can't be done as a simple link check).
- **Flag old posts** — tags blog dates older than 90 days with an "⏱ Outdated" badge (addresses the "old news" observation).

### 📋 Tracker
A mini job board, like a small Huntr just for TrainerDB: save the current listing into **Wishlist / Applied / Interview / Offer**, then open a separate full-page kanban board (drag cards between columns, click a card to reopen the original listing, delete with ✕). Stored locally via `chrome.storage.local` — nothing leaves your browser.

### 👤 Profile
- **Profile check** — scores the current page against four signals (photo actually loads, bio is 25+ words, mentions a rating/certification, contact info visible) and shows a checklist with a completeness %.
- **Contact template** — since Follow/Message/Share are broken on the site, this generates a ready-to-send intro message (using the page's heading + your name) and copies it to your clipboard so you have a working way to reach out.

### ✅ Verify
- **FIDE verification** — enter your FIDE ID, and the extension fetches your real public rating from `ratings.fide.com` and shows a "✅ Verified FIDE 1850"-style badge. TrainerDB itself has no verification — a coach can type any rating into their profile — so this is a genuine credibility feature the site doesn't have.
- **Match score** — paste your bio/keywords once (saved locally), then click "Check Match" on any job page for a rough keyword-overlap percentage plus which of your keywords are/aren't mentioned in the listing.

Keyboard shortcuts: `Ctrl+Shift+D` dark mode, `Ctrl+Shift+E` export jobs, `Ctrl+Shift+B` scan blog for outdated posts.

## Why I built this

While exploring TrainerDB as a coach, I hit several concrete problems: a plain UI, buggy job filters, no way to export listings, a blog that errors out and shows stale news, dead Follow/Message/Share buttons, and no verification of a coach's claimed rating (unlike a comparable niche competitor, MyChessTutor, which requires a minimum *verified* FIDE/USCF rating before you can even apply). Each feature here targets one of those specific, observed gaps rather than a generic "AI summarizer" bolt-on.

## Installation

1. Download/unzip this project.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `trainerdb-boost` folder.
5. Visit [trainerdb.com](https://trainerdb.com) — a dark knight icon appears bottom-right.

## Assumptions & limitations

Being upfront about what's solid vs. what's a best-effort workaround:

- **No access to TrainerDB's internal markup ahead of time.** I couldn't inspect the live, logged-in DOM (class names, component structure), so nothing here depends on TrainerDB-specific selectors:
  - *Fix filters* resets the URL's query string/hash rather than clicking a specific "Clear" button (though it tries a generic text match on one first).
  - *Export jobs* and *Profile check* use generic "repeated element" / text-pattern heuristics rather than a hard-coded `.job-card` or `.profile-bio` selector. They're built to degrade gracefully — showing a clear "couldn't find X" message — rather than fail silently or grab the wrong thing.
- **Blog error detection can't be predictive.** TrainerDB is a client-rendered app, so a broken blog post's URL still returns a normal 200 from the server — the error only appears after the page's own JS renders it. A fetch()-and-check-status approach would report every post as "fine." Instead, the extension watches the *rendered* page for common error phrasing and reacts to what's actually on screen. If TrainerDB's real error text doesn't match the patterns in `content.js`, it may miss some cases — the pattern list is easy to extend.
- **FIDE verification scrapes a public profile page, not an API.** FIDE doesn't offer a public ratings API, so the background service worker fetches `ratings.fide.com/profile/<id>` and a regex pulls a rating number out of the HTML. This is inherently fragile — if FIDE changes their page layout, the regex will need updating — and it fails with a clear "couldn't verify" message rather than showing a false badge. The fetch has to happen in `background.js` rather than the content script, because a script running on trainerdb.com can't cross-origin-fetch a different site without the extension's declared `host_permissions`.
- **Match score is keyword overlap, not real NLP.** It's a rough directional signal ("do the words in your bio show up on this job page"), not a scored/weighted match like a real ATS tool. It's meant to nudge, not grade.
- **Tracker board is local-only.** Saved jobs live in `chrome.storage.local` on your machine — they won't sync across devices or survive uninstalling the extension.
- **Dark mode** uses a CSS `invert()` filter (with images re-inverted so they still look normal) rather than a hand-tuned palette, since I don't have TrainerDB's actual color tokens to theme precisely.
- Manifest V3, Chrome only. Reviewed for correctness and validated (`manifest.json` parses, `content.js`/`background.js`/`tracker.js` pass a syntax check), but not run against a live, authenticated TrainerDB session — if any selector assumption doesn't match the real site, the built-in fallbacks should degrade gracefully rather than break the page.

## Project structure

```
trainerdb-boost/
├── manifest.json      # MV3 config: permissions, content script + background worker registration
├── background.js       # service worker — only job is the cross-origin FIDE ratings fetch
├── content.js          # injected panel: Fixes / Tracker / Profile / Verify tabs
├── content.css         # panel styling, tabs, dark-mode CSS override
├── popup.html           # toolbar icon popup (feature summary)
├── tracker.html/.js/.css  # standalone kanban board page for the job tracker
├── icons/               # 16/48/128 px extension icons
└── README.md
```
