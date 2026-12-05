import { CURRENT, SUPABASE_KEY, SUPABASE_URL, SURVEYS } from "./config.js";

const gate = document.getElementById("gate");
const gateError = document.getElementById("gate-error");
const report = document.getElementById("report");
const summary = document.getElementById("summary");
const total = document.getElementById("total");
const table = document.getElementById("rows");
const rounds = document.getElementById("rounds");
const from = document.getElementById("from");
const to = document.getElementById("to");
// Kept for this tab only, so a refresh does not ask again; the database checks it on every load.
const KEY = "herfect-interview-passcode";
// The round whose tab is selected, and the round whose rows are on screen. They differ only while a load is in flight.
let selected = CURRENT;
let shown = { survey: CURRENT, rows: [] };
// INVARIANT: only the newest load may replace `shown`; an older reply that arrives late is dropped.
let latest = 0;
const csvButton = document.getElementById("csv");

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

const questions = () => SURVEYS[shown.survey].questions;
const optionLabel = (q, id) => q.options?.find((o) => o.id === id)?.label ?? id;
const stamp = (row) => new Date(row.created_at).toLocaleString();

// An answer as text: option labels, with the "Other" text in place of the word Other; ranked picks are numbered.
function answerText(q, row) {
  if (q.type === "handles") return (row[q.key] ?? []).join(", ");
  if (q.type === "note") return row[q.key] ?? "";
  const other = q.options.find((o) => o.other);
  return [].concat(row[q.key] ?? []).map((id, i) => {
    const text = other && id === other.id && row[other.other] ? `Other: ${row[other.other]}` : optionLabel(q, id);
    return q.rank ? `${i + 1}. ${text}` : text;
  }).join("; ");
}

async function load(passcode, survey) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/interview_results`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_survey: survey, p_passcode: passcode }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function visible() {
  const start = from.value ? new Date(`${from.value}T00:00:00`) : null;
  const end = to.value ? new Date(`${to.value}T23:59:59.999`) : null;
  return shown.rows.filter((row) => {
    const at = new Date(row.created_at);
    return (!start || at >= start) && (!end || at <= end);
  });
}

function heading(number, q) {
  return el("h3", {}, el("span", { class: "num" }, `${number}`), q.title);
}

function bars(q, rows, number) {
  const counts = new Map(q.options.map((o) => [o.id, 0]));
  // places.get(id)[k] counts the respondents who ranked the option (k + 1)th.
  const places = new Map(q.options.map((o) => [o.id, [0, 0, 0]]));
  for (const row of rows) {
    [].concat(row[q.key] ?? []).forEach((v, i) => {
      counts.set(v, (counts.get(v) ?? 0) + 1);
      if (q.rank && i < 3) places.get(v)[i] += 1;
    });
  }
  // A ranked option scores 3 points for each first place, 2 for second and 1 for third.
  const points = (id) => places.get(id).reduce((sum, c, i) => sum + c * (3 - i), 0);
  // Shares are of respondents, also for multi-pick questions, so their shares add up to more than 100%.
  const n = rows.length || 1;
  const score = q.rank ? points : (id) => counts.get(id);
  const top = Math.max(...q.options.map((o) => score(o.id)));
  const card = el("section", { class: "card" }, heading(number, q));
  if (q.type === "multi") card.append(el("p", { class: "hint" }, q.rank
    ? "Ordered by points: 3 for each 1st place, 2 for 2nd, 1 for 3rd. Bars show the share of respondents who ranked it at all."
    : `Each respondent picked ${q.pick ?? `up to ${q.max}`}; shares are of respondents.`));
  for (const id of [...counts.keys()].sort((a, b) => score(b) - score(a) || counts.get(b) - counts.get(a))) {
    const count = counts.get(id);
    const option = q.options.find((o) => o.id === id);
    const share = Math.round((count / n) * 100);
    const line = el("div", { class: `bar-row${score(id) === top && top > 0 ? " lead" : ""}` });
    if (option?.img) line.append(el("img", { src: option.img, alt: "" }));
    const [first, second, third] = places.get(id) ?? [0, 0, 0];
    line.append(el("span", { class: "bar-label" }, option?.label ?? id, option?.note ? el("small", {}, ` ${option.note}`) : "",
        q.rank ? el("span", { class: "ranks" }, `1st ${first} · 2nd ${second} · 3rd ${third} · ${points(id)} pts`) : ""),
      el("span", { class: "bar" }, el("span", { class: "fill", style: `width:${Math.min(share, 100)}%` })),
      el("span", { class: "bar-value" }, `${count} · ${share}%`));
    card.append(line);
  }
  const other = q.options.find((o) => o.other);
  const written = other ? rows.map((row) => row[other.other]).filter(Boolean) : [];
  if (written.length) card.append(el("p", { class: "others" }, el("strong", {}, "Other answers: "), written.join(" · ")));
  return card;
}

function handles(q, rows, number) {
  const counts = new Map();
  for (const row of rows) {
    for (const raw of row[q.key] ?? []) {
      const handle = raw.trim().replace(/^@?/, "@").toLowerCase();
      if (handle !== "@") counts.set(handle, (counts.get(handle) ?? 0) + 1);
    }
  }
  const card = el("section", { class: "card" }, heading(number, q));
  if (!counts.size) {
    card.append(el("p", { class: "hint" }, "No influencers named yet."));
    return card;
  }
  const list = el("ol", { class: "handles-list" });
  for (const [handle, count] of [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    list.append(el("li", {}, el("a", { href: `https://www.instagram.com/${handle.slice(1)}/`, target: "_blank", rel: "noopener" }, handle),
      el("span", { class: "count" }, `${count}`)));
  }
  card.append(list);
  return card;
}

function notes(q, rows, number) {
  const card = el("section", { class: "card" }, heading(number, q));
  const written = rows.filter((row) => row[q.key]);
  if (!written.length) {
    card.append(el("p", { class: "hint" }, "No notes yet."));
    return card;
  }
  const list = el("ul", { class: "notes-list" });
  for (const row of written) {
    list.append(el("li", {}, el("p", { class: "note-text" }, row[q.key]),
      el("p", { class: "note-meta" }, `${stamp(row)}${row.ip ? ` · ${row.ip}` : ""}`)));
  }
  card.append(list);
  return card;
}

const cards = { single: bars, multi: bars, handles, note: notes };

function render() {
  const rows = visible();
  const all = shown.rows;
  total.textContent = `${rows.length} ${rows.length === 1 ? "response" : "responses"}${rows.length !== all.length ? ` of ${all.length}` : ""}`;
  summary.replaceChildren(...questions().map((q, i) => cards[q.type](q, rows, i + 1)));
  const head = el("tr", {}, ...["Submitted", "IP", ...questions().map((q) => q.short)].map((h) => el("th", {}, h)));
  table.replaceChildren(el("thead", {}, head), el("tbody", {}, ...rows.map((row) => el("tr", {},
    el("td", { class: "nowrap" }, stamp(row)),
    el("td", { class: "nowrap" }, row.ip ?? ""),
    ...questions().map((q) => el("td", { class: q.type === "note" ? "note-cell" : "" }, answerText(q, row)))))));
}

function csv() {
  // SAFETY: a leading apostrophe keeps spreadsheets from evaluating respondent text that starts like a formula.
  const quote = (v) => {
    const text = String(v);
    return `"${(/^[\s\x00-\x1f]*[=+\-@]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  const lines = [["submitted_at", "ip", ...questions().map((q) => q.key)].join(",")];
  for (const row of visible()) {
    lines.push([row.created_at, row.ip ?? "", ...questions().map((q) => answerText(q, row))].map(quote).join(","));
  }
  const link = el("a", { href: URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" })), download: `herfect-${shown.survey}.csv` });
  link.click();
  URL.revokeObjectURL(link.href);
}

function showRounds() {
  rounds.replaceChildren(...Object.entries(SURVEYS).map(([id, s]) => {
    const tab = el("button", { type: "button", role: "tab", "aria-selected": String(id === selected) }, s.label);
    tab.addEventListener("click", () => {
      if (id === selected) return;
      selected = id;
      showRounds();
      open(sessionStorage.getItem(KEY) ?? "");
    });
    return tab;
  }));
}

async function open(passcode) {
  const request = ++latest;
  const survey = selected;
  gateError.hidden = true;
  // Until this round's rows arrive, the previous round's summary and table are hidden and CSV cannot export.
  csvButton.disabled = true;
  report.classList.add("loading");
  total.textContent = `Loading ${SURVEYS[survey].label}…`;
  try {
    const rows = await load(passcode, survey);
    if (request !== latest) return;
    if (rows === null) {
      sessionStorage.removeItem(KEY);
      gate.hidden = false;
      report.hidden = true;
      gateError.textContent = "That passcode is not right.";
      gateError.hidden = false;
      return;
    }
    sessionStorage.setItem(KEY, passcode);
    shown = { survey, rows };
    gate.hidden = true;
    report.hidden = false;
    render();
    csvButton.disabled = false;
    report.classList.remove("loading");
  } catch {
    if (request !== latest) return;
    const message = "Couldn't load the results. Check your connection and try again.";
    total.textContent = message;
    gateError.textContent = message;
    gateError.hidden = false;
  }
}

gate.addEventListener("submit", (event) => {
  event.preventDefault();
  open(document.getElementById("passcode").value.trim());
});
const rerender = () => { if (!report.classList.contains("loading")) render(); };
from.addEventListener("change", rerender);
to.addEventListener("change", rerender);
document.getElementById("refresh").addEventListener("click", () => open(sessionStorage.getItem(KEY) ?? ""));
document.getElementById("csv").addEventListener("click", csv);

showRounds();
const saved = sessionStorage.getItem(KEY);
if (saved) open(saved);
