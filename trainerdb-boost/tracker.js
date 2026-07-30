/**
 * TrainerDB Boost — job tracker board
 * Reads/writes chrome.storage.local under the "tdbBoostJobs" key
 * (an array of {id, title, url, status, savedAt}). Purely local —
 * nothing here is sent anywhere.
 */

const STATUSES = ["Wishlist", "Applied", "Interview", "Offer"];

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str;
  return d.innerHTML;
}

function load() {
  chrome.storage.local.get(["tdbBoostJobs"], (res) => render(res.tdbBoostJobs || []));
}

function render(jobs) {
  document.getElementById("tk-empty").hidden = jobs.length > 0;

  STATUSES.forEach((status) => {
    const col = document.querySelector(`.tk-column[data-status="${status}"] .tk-col-body`);
    col.innerHTML = "";
    jobs
      .filter((j) => j.status === status)
      .sort((a, b) => b.savedAt - a.savedAt)
      .forEach((job) => col.appendChild(renderCard(job)));
  });
}

function renderCard(job) {
  const el = document.createElement("div");
  el.className = "tk-card";
  el.draggable = true;
  el.dataset.id = job.id;

  const link = document.createElement("a");
  link.href = job.url;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = job.title || job.url;

  const del = document.createElement("button");
  del.className = "tk-del";
  del.textContent = "✕";
  del.title = "Remove";
  del.addEventListener("click", () => removeJob(job.id));

  el.appendChild(link);
  el.appendChild(del);

  el.addEventListener("dragstart", (e) => {
    e.dataTransfer.setData("text/plain", job.id);
  });

  return el;
}

function removeJob(id) {
  chrome.storage.local.get(["tdbBoostJobs"], (res) => {
    const jobs = (res.tdbBoostJobs || []).filter((j) => j.id !== id);
    chrome.storage.local.set({ tdbBoostJobs: jobs }, load);
  });
}

function moveJob(id, status) {
  chrome.storage.local.get(["tdbBoostJobs"], (res) => {
    const jobs = res.tdbBoostJobs || [];
    const job = jobs.find((j) => j.id === id);
    if (job) job.status = status;
    chrome.storage.local.set({ tdbBoostJobs: jobs }, load);
  });
}

document.querySelectorAll(".tk-column").forEach((col) => {
  col.addEventListener("dragover", (e) => {
    e.preventDefault();
    col.classList.add("tk-dragover");
  });
  col.addEventListener("dragleave", () => col.classList.remove("tk-dragover"));
  col.addEventListener("drop", (e) => {
    e.preventDefault();
    col.classList.remove("tk-dragover");
    const id = e.dataTransfer.getData("text/plain");
    moveJob(id, col.dataset.status);
  });
});

load();
