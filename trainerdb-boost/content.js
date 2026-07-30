/**
 * TrainerDB Boost — content script
 *
 * Floating panel on trainerdb.com, organized into tabs:
 *
 *   Fixes    -> dark mode, filter reset, job export, blog auto-retry,
 *               flag old posts (all tied to bugs found during exploration)
 *   Tracker  -> save jobs into a Wishlist/Applied/Interview/Offer board
 *   Profile  -> profile-completeness score + a working contact-message
 *               generator (Follow/Message/Share are broken on the site)
 *   Verify   -> FIDE rating verification badge, and a bio-vs-job
 *               "match score"
 *
 * NONE of this depends on TrainerDB's internal class names — those
 * weren't available to inspect ahead of time. Every feature here uses
 * visible page text/structure and degrades gracefully if it can't find
 * what it's looking for, rather than breaking. See README.md ->
 * Assumptions & Limitations for the specifics on each one.
 */

(function () {
  const K = {
    dark: "tdbBoostDarkMode",
    blogWatch: "tdbBoostBlogWatch",
    jobs: "tdbBoostJobs",
    userName: "tdbBoostUserName",
    bio: "tdbBoostBio",
    fideId: "tdbBoostFideId",
    fideResult: "tdbBoostFideResult",
  };
  const ERROR_PATTERNS = /page not found|something went wrong|an error occurred|404[^\d]|failed to load|oops[,!]|this page (isn.t|is not) available/i;
  const STATUSES = ["Wishlist", "Applied", "Interview", "Offer"];
  let blogObserver = null;

  function knightSvg() {
    return `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M6 20h12v-1.5c0-.9-.6-1.6-1.5-1.9l-2-.7.3-1.7 1.6-.4c.6-.2 1-.7 1-1.3 0-.5-.3-1-.8-1.2l-2.9-1.3c.6-1 1-2.2.9-3.5-.2-2.4-2.2-4.3-4.6-4.3-1 0-1.9.3-2.6.9l1.1 1.4c.4-.3.9-.5 1.5-.5 1.3 0 2.4 1 2.5 2.3.1 1.1-.5 2.1-1.4 2.6L8.4 10c-.7.4-1.1 1.1-1.1 1.9v1.3l-1.2.5c-.7.3-1.1 1-1.1 1.7V17l-.5.3c-.5.3-.8.9-.8 1.5V20z"
        fill="#2E9E6C"/>
    </svg>`;
  }

  // ---------- shell / tabs ----------

  function buildUI() {
    if (document.getElementById("tdb-boost-fab")) return;

    const fab = document.createElement("div");
    fab.id = "tdb-boost-fab";
    fab.title = "TrainerDB Boost";
    fab.innerHTML = knightSvg();
    document.body.appendChild(fab);

    const panel = document.createElement("div");
    panel.id = "tdb-boost-panel";
    panel.hidden = true;
    panel.innerHTML = `
      <div class="tdb-header">
        <h1>TrainerDB Boost</h1>
        <span>v1.2</span>
      </div>
      <div class="tdb-tabs">
        <button class="tdb-tab active" data-tab="fixes">Fixes</button>
        <button class="tdb-tab" data-tab="tracker">Tracker</button>
        <button class="tdb-tab" data-tab="profile">Profile</button>
        <button class="tdb-tab" data-tab="verify">Verify</button>
      </div>

      <div class="tdb-tabpanel" data-panel="fixes">
        <div class="tdb-body">
          <div class="tdb-row">
            <div class="tdb-row-label"><strong>Dark mode</strong><small>Easier on the eyes</small></div>
            <label class="tdb-switch"><input type="checkbox" id="tdb-dark-toggle" /><span class="tdb-slider"></span></label>
          </div>
          <div class="tdb-row">
            <div class="tdb-row-label"><strong>Fix filters</strong><small>Reset stuck job filters</small></div>
            <button class="tdb-btn tdb-secondary" id="tdb-fix-filters">Reset</button>
          </div>
          <div class="tdb-row">
            <div class="tdb-row-label"><strong>Export jobs</strong><small>Save visible listings as CSV</small></div>
            <button class="tdb-btn" id="tdb-export-jobs">Export</button>
          </div>
          <div class="tdb-row">
            <div class="tdb-row-label"><strong>Auto-retry blog</strong><small>Reload once if a post errors</small></div>
            <label class="tdb-switch"><input type="checkbox" id="tdb-blog-watch-toggle" /><span class="tdb-slider"></span></label>
          </div>
          <div class="tdb-row">
            <div class="tdb-row-label"><strong>Flag old posts</strong><small>Mark blog dates 90+ days old</small></div>
            <button class="tdb-btn tdb-secondary" id="tdb-flag-stale">Scan</button>
          </div>
        </div>
      </div>

      <div class="tdb-tabpanel" data-panel="tracker" hidden>
        <div class="tdb-body">
          <div class="tdb-row">
            <div class="tdb-row-label"><strong>Save this page</strong><small>Add current job to your board</small></div>
          </div>
          <select id="tdb-save-status" class="tdb-select">
            ${STATUSES.map((s) => `<option value="${s}">${s}</option>`).join("")}
          </select>
          <button class="tdb-btn tdb-full" id="tdb-save-job">Save to Tracker</button>
          <button class="tdb-btn tdb-secondary tdb-full" id="tdb-open-board">Open Board</button>
        </div>
      </div>

      <div class="tdb-tabpanel" data-panel="profile" hidden>
        <div class="tdb-body">
          <div class="tdb-row-label"><strong>Profile check</strong><small>Photo, bio, credentials, contact</small></div>
          <button class="tdb-btn tdb-full" id="tdb-check-profile">Check This Page</button>
          <div id="tdb-profile-result" class="tdb-result" hidden></div>
          <hr class="tdb-divider" />
          <div class="tdb-row-label"><strong>Contact template</strong><small>Follow/Message are broken — this isn't</small></div>
          <input type="text" id="tdb-your-name" class="tdb-input" placeholder="Your name" />
          <button class="tdb-btn tdb-secondary tdb-full" id="tdb-copy-intro">Copy Intro Message</button>
        </div>
      </div>

      <div class="tdb-tabpanel" data-panel="verify" hidden>
        <div class="tdb-body">
          <div class="tdb-row-label"><strong>FIDE verification</strong><small>Checks your real rating on ratings.fide.com</small></div>
          <input type="text" id="tdb-fide-id" class="tdb-input" placeholder="FIDE ID (e.g. 12345678)" />
          <button class="tdb-btn tdb-full" id="tdb-verify-fide">Verify Rating</button>
          <div id="tdb-fide-result" class="tdb-result" hidden></div>
          <hr class="tdb-divider" />
          <div class="tdb-row-label"><strong>Match score</strong><small>Paste your bio once, compare to any job</small></div>
          <textarea id="tdb-bio" class="tdb-textarea" placeholder="Paste your bio / key skills here (saved automatically)"></textarea>
          <button class="tdb-btn tdb-secondary tdb-full" id="tdb-match-score">Check Match on This Page</button>
          <div id="tdb-match-result" class="tdb-result" hidden></div>
        </div>
      </div>

      <div class="tdb-footer">Ctrl+Shift+D dark · Ctrl+Shift+E export · Ctrl+Shift+B blog scan</div>
    `;
    document.body.appendChild(panel);

    fab.addEventListener("click", () => { panel.hidden = !panel.hidden; });
    document.addEventListener("click", (e) => {
      if (!panel.hidden && !panel.contains(e.target) && e.target !== fab && !fab.contains(e.target)) {
        panel.hidden = true;
      }
    });

    // tab switching
    panel.querySelectorAll(".tdb-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        panel.querySelectorAll(".tdb-tab").forEach((b) => b.classList.remove("active"));
        panel.querySelectorAll(".tdb-tabpanel").forEach((p) => (p.hidden = true));
        btn.classList.add("active");
        panel.querySelector(`.tdb-tabpanel[data-panel="${btn.dataset.tab}"]`).hidden = false;
      });
    });

    wireFixesTab();
    wireTrackerTab();
    wireProfileTab();
    wireVerifyTab();
  }

  function toast(msg) {
    const t = document.createElement("div");
    t.className = "tdb-toast";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2700);
  }

  function showResult(el, html) {
    el.innerHTML = html;
    el.hidden = false;
  }

  // ---------- Fixes tab ----------

  function wireFixesTab() {
    const darkToggle = document.getElementById("tdb-dark-toggle");
    darkToggle.addEventListener("change", () => setDarkMode(darkToggle.checked));
    document.getElementById("tdb-fix-filters").addEventListener("click", fixFilters);
    document.getElementById("tdb-export-jobs").addEventListener("click", exportJobs);

    const blogToggle = document.getElementById("tdb-blog-watch-toggle");
    blogToggle.addEventListener("change", () => setBlogWatch(blogToggle.checked));
    document.getElementById("tdb-flag-stale").addEventListener("click", flagStalePosts);

    chrome.storage.local.get([K.dark, K.blogWatch], (res) => {
      const on = !!res[K.dark];
      darkToggle.checked = on;
      applyDarkClass(on);

      const blogOn = res[K.blogWatch] !== false; // default ON
      blogToggle.checked = blogOn;
      if (blogOn) startBlogWatch();
    });
  }

  function applyDarkClass(on) { document.documentElement.classList.toggle("tdb-dark", on); }

  function setDarkMode(on) {
    applyDarkClass(on);
    chrome.storage.local.set({ [K.dark]: on });
    toast(on ? "Dark mode on" : "Dark mode off");
  }

  function fixFilters() {
    const candidates = Array.from(document.querySelectorAll("button, a"));
    const clearBtn = candidates.find((el) => /clear all|reset filters|clear filters/i.test(el.textContent || ""));
    if (clearBtn) clearBtn.click();

    const url = new URL(window.location.href);
    if (url.search || url.hash) {
      toast("Clearing stuck filters…");
      setTimeout(() => { window.location.href = url.origin + url.pathname; }, 400);
    } else {
      toast("No filters to clear");
    }
  }

  function findRepeatedCards() {
    const all = Array.from(document.querySelectorAll("body *"));
    const groups = new Map();
    for (const el of all) {
      if (!(el.offsetWidth || el.offsetHeight)) continue;
      const text = el.innerText && el.innerText.trim();
      if (!text || text.length < 20 || text.length > 600) continue;
      const sig = el.tagName + "." + el.className;
      if (!sig || sig.length > 200) continue;
      if (!groups.has(sig)) groups.set(sig, []);
      groups.get(sig).push(el);
    }
    let best = [];
    for (const [, els] of groups) if (els.length > best.length && els.length >= 3) best = els;
    return best;
  }

  function exportJobs() {
    const bestGroup = findRepeatedCards();
    if (bestGroup.length === 0) { toast("Couldn't find a job list on this page"); return; }

    const rows = bestGroup.map((el) => el.innerText.split("\n").map((s) => s.trim()).filter(Boolean).join(" | "));
    const csv = "Job Listing\n" + rows.map((r) => `"${r.replace(/"/g, '""')}"`).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `trainerdb-jobs-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast(`Exported ${rows.length} listing(s)`);
  }

  function setBlogWatch(on) {
    chrome.storage.local.set({ [K.blogWatch]: on });
    if (on) { startBlogWatch(); toast("Blog auto-retry on"); }
    else { stopBlogWatch(); toast("Blog auto-retry off"); }
  }

  function startBlogWatch() {
    if (blogObserver) return;
    blogObserver = new MutationObserver(() => checkForBlogError());
    blogObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    checkForBlogError();
  }

  function stopBlogWatch() { if (blogObserver) { blogObserver.disconnect(); blogObserver = null; } }

  function checkForBlogError() {
    if (!/blog/i.test(window.location.pathname)) return;
    const bodyText = document.body.innerText || "";
    if (!ERROR_PATTERNS.test(bodyText)) return;
    const guardKey = "tdb-boost-retried:" + window.location.href;
    if (sessionStorage.getItem(guardKey)) return;
    sessionStorage.setItem(guardKey, "1");
    toast("Blog post looks broken — reloading…");
    setTimeout(() => window.location.reload(), 900);
  }

  function flagStalePosts() {
    if (!/blog/i.test(window.location.pathname)) { toast("Open the blog page first"); return; }
    const dateRegex = /\b(\d{4}-\d{2}-\d{2}|[A-Z][a-z]+\s\d{1,2},?\s\d{4}|\d{1,2}\/\d{1,2}\/\d{4})\b/;
    const candidates = Array.from(document.querySelectorAll("body *")).filter(
      (el) => el.children.length === 0 && el.innerText && dateRegex.test(el.innerText)
    );
    const now = Date.now();
    const NINETY_DAYS = 90 * 24 * 60 * 60 * 1000;
    let flagged = 0;
    candidates.forEach((el) => {
      if (el.dataset.tdbFlagged) return;
      const match = el.innerText.match(dateRegex);
      if (!match) return;
      const parsed = new Date(match[0]);
      if (isNaN(parsed.getTime())) return;
      if (now - parsed.getTime() <= NINETY_DAYS) return;
      el.dataset.tdbFlagged = "1";
      const badge = document.createElement("span");
      badge.textContent = " ⏱ Outdated";
      badge.style.cssText = "color:#D98E3F;font-size:10px;font-weight:700;margin-left:6px;";
      el.appendChild(badge);
      flagged += 1;
    });
    toast(flagged ? `Flagged ${flagged} outdated post(s)` : "No outdated dates found on this page");
  }

  // ---------- Tracker tab ----------

  function guessPageTitle() {
    const h = document.querySelector("h1, h2");
    if (h && h.innerText.trim().length > 3) return h.innerText.trim().slice(0, 120);
    return document.title.slice(0, 120);
  }

  function wireTrackerTab() {
    document.getElementById("tdb-save-job").addEventListener("click", () => {
      const status = document.getElementById("tdb-save-status").value;
      const job = { id: window.location.href, title: guessPageTitle(), url: window.location.href, status, savedAt: Date.now() };
      chrome.storage.local.get([K.jobs], (res) => {
        const jobs = res[K.jobs] || [];
        const idx = jobs.findIndex((j) => j.id === job.id);
        if (idx >= 0) jobs[idx] = job; else jobs.push(job);
        chrome.storage.local.set({ [K.jobs]: jobs }, () => toast(`Saved to ${status}`));
      });
    });

    document.getElementById("tdb-open-board").addEventListener("click", () => {
      window.open(chrome.runtime.getURL("tracker.html"), "_blank");
    });
  }

  // ---------- Profile tab ----------

  function wireProfileTab() {
    document.getElementById("tdb-check-profile").addEventListener("click", checkProfile);
    document.getElementById("tdb-copy-intro").addEventListener("click", copyIntroMessage);

    const nameInput = document.getElementById("tdb-your-name");
    chrome.storage.local.get([K.userName], (res) => { nameInput.value = res[K.userName] || ""; });
    nameInput.addEventListener("input", () => chrome.storage.local.set({ [K.userName]: nameInput.value }));
  }

  function checkProfile() {
    const resultEl = document.getElementById("tdb-profile-result");
    const checks = [];

    const imgs = Array.from(document.querySelectorAll("img")).filter((i) => i.naturalWidth > 60 && i.naturalHeight > 60);
    checks.push({ label: "Profile photo loads", pass: imgs.length > 0 });

    const textBlocks = Array.from(document.querySelectorAll("p, div, span")).filter(
      (el) => el.children.length === 0 && el.innerText && el.innerText.trim().split(/\s+/).length >= 25
    );
    checks.push({ label: "Bio is detailed (25+ words)", pass: textBlocks.length > 0 });

    const bodyText = document.body.innerText || "";
    checks.push({ label: "Mentions rating/certification", pass: /fide|uscf|rating|certified|license|years?.{0,15}experience/i.test(bodyText) });

    checks.push({ label: "Contact info visible (email/phone)", pass: /[\w.+-]+@[\w-]+\.[a-z]{2,}|\+?\d[\d\s-]{8,}\d/i.test(bodyText) });

    const passed = checks.filter((c) => c.pass).length;
    const pct = Math.round((passed / checks.length) * 100);

    const list = checks.map((c) => `<div class="tdb-check-row">${c.pass ? "✅" : "❌"} ${c.label}</div>`).join("");

    showResult(resultEl, `<div class="tdb-score">${pct}% complete</div>${list}`);
    toast(`Profile score: ${pct}%`);
  }

  function copyIntroMessage() {
    const name = document.getElementById("tdb-your-name").value.trim() || "a fellow coach on TrainerDB";
    const heading = guessPageTitle();
    const msg = `Hi, I came across "${heading}" on TrainerDB and wanted to reach out directly since the in-app message button isn't working for me right now. Could we connect about it? — ${name}`;
    navigator.clipboard.writeText(msg).then(
      () => toast("Copied — paste it into WhatsApp or email"),
      () => toast("Couldn't copy — clipboard permission blocked")
    );
  }

  // ---------- Verify tab ----------

  function wireVerifyTab() {
    const fideInput = document.getElementById("tdb-fide-id");
    chrome.storage.local.get([K.fideId, K.fideResult], (res) => {
      if (res[K.fideId]) fideInput.value = res[K.fideId];
      if (res[K.fideResult]) renderFideResult(res[K.fideResult]);
    });
    document.getElementById("tdb-verify-fide").addEventListener("click", () => verifyFide(fideInput.value.trim()));

    const bioEl = document.getElementById("tdb-bio");
    chrome.storage.local.get([K.bio], (res) => { bioEl.value = res[K.bio] || ""; });
    bioEl.addEventListener("input", () => chrome.storage.local.set({ [K.bio]: bioEl.value }));
    document.getElementById("tdb-match-score").addEventListener("click", checkMatch);
  }

  function renderFideResult(result) {
    const el = document.getElementById("tdb-fide-result");
    if (result.rating) {
      showResult(el, `<div class="tdb-badge-ok">✅ Verified FIDE ${result.rating}</div><div class="tdb-check-row">ID ${result.fideId} · checked ${new Date(result.verifiedAt).toLocaleDateString()}</div>`);
    } else {
      showResult(el, `<div class="tdb-badge-fail">Couldn't verify — check the ID</div>`);
    }
  }

  function verifyFide(fideId) {
    if (!fideId) { toast("Enter a FIDE ID first"); return; }
    chrome.storage.local.set({ [K.fideId]: fideId });
    toast("Checking FIDE ratings…");

    chrome.runtime.sendMessage({ type: "TDB_FIDE_LOOKUP", fideId }, (response) => {
      if (!response || !response.ok) {
        const result = { fideId, rating: null, verifiedAt: Date.now() };
        chrome.storage.local.set({ [K.fideResult]: result });
        renderFideResult(result);
        toast(response?.error || "FIDE lookup failed");
        return;
      }
      const match = response.html.match(/std[^0-9]{0,40}(\d{3,4})/i) || response.html.match(/rating[^0-9]{0,40}(\d{3,4})/i);
      const rating = match ? match[1] : null;
      const result = { fideId, rating, verifiedAt: Date.now() };
      chrome.storage.local.set({ [K.fideResult]: result });
      renderFideResult(result);
      toast(rating ? `Verified FIDE ${rating}` : "Found the profile but couldn't read a rating");
    });
  }

  const STOPWORDS = new Set(["the","a","an","and","or","of","to","in","for","on","with","is","are","i","my","have","has","this","that","as","be","at","by","it","from"]);

  function tokenize(text) {
    return Array.from(new Set((text.toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !STOPWORDS.has(w))));
  }

  function checkMatch() {
    const bio = document.getElementById("tdb-bio").value.trim();
    const resultEl = document.getElementById("tdb-match-result");
    if (!bio) { toast("Paste your bio above first"); return; }

    const bioWords = tokenize(bio);
    if (bioWords.length === 0) { toast("Bio needs a few more words"); return; }

    const pageText = (document.body.innerText || "").slice(0, 20000);
    const pageWords = new Set(tokenize(pageText));
    const matched = bioWords.filter((w) => pageWords.has(w));
    const missing = bioWords.filter((w) => !pageWords.has(w)).slice(0, 6);
    const pct = Math.round((matched.length / bioWords.length) * 100);

    showResult(
      resultEl,
      `<div class="tdb-score">${pct}% match</div>
       <div class="tdb-check-row">Matched: ${matched.slice(0, 6).join(", ") || "none"}</div>
       <div class="tdb-check-row">Missing: ${missing.join(", ") || "none"}</div>`
    );
    toast(`Match score: ${pct}%`);
  }

  // ---------- keyboard shortcuts ----------

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "d") {
      const toggle = document.getElementById("tdb-dark-toggle");
      if (toggle) { toggle.checked = !toggle.checked; setDarkMode(toggle.checked); }
    }
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "e") exportJobs();
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "b") flagStalePosts();
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", buildUI);
  else buildUI();
})();
