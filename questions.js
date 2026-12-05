import { CURRENT, SUPABASE_KEY, SUPABASE_URL, SURVEYS } from "./config.js";

const QUESTIONS = SURVEYS[CURRENT].questions;
const form = document.getElementById("survey");
const host = document.getElementById("questions");
const error = document.getElementById("error");
const thanks = document.getElementById("thanks");
const zoom = document.getElementById("zoom");

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

function legend(number, question) {
  const hint = question.hint ? el("span", { class: "hint" }, ` ${question.hint}`)
    : question.pick ? el("span", { class: "hint" }, ` Pick ${question.pick}.`) : "";
  return el("legend", {}, el("span", { class: "num" }, `${number}`), el("span", {}, question.title, hint));
}

// Ranked questions: the option ids in the order she tapped them, first choice first.
const rankings = new Map();
const resetters = [];
function choiceQuestion(number, question) {
  const multi = question.type === "multi";
  const limit = question.pick ?? question.max;
  const set = el("fieldset", { class: "question", "data-key": question.key });
  set.append(legend(number, question));
  const grid = el("div", { class: `options ${question.layout}` });
  for (const option of question.options) {
    const input = el("input", { type: multi ? "checkbox" : "radio", name: question.key, value: option.id });
    const parts = [input];
    if (option.img) {
      const open = el("button", { type: "button", class: "zoom-button", "aria-label": `Enlarge ${option.label}` }, "⤢");
      open.addEventListener("click", (event) => {
        event.preventDefault();
        zoom.querySelector("img").src = option.img;
        zoom.querySelector("img").alt = option.label;
        zoom.showModal();
      });
      parts.push(el("span", { class: "picture" }, el("img", { src: option.img, alt: "", loading: "lazy" }), open));
    }
    parts.push(el("span", { class: "label" }, option.label));
    if (question.rank) parts.push(el("span", { class: "rank-badge", "aria-hidden": "true" }));
    if (option.note) parts.push(el("span", { class: "note" }, option.note));
    grid.append(el("label", { class: "option" }, ...parts));
  }
  set.append(grid);
  const other = question.options.find((o) => o.other);
  if (other) {
    set.append(el("input", { type: "text", class: "other-text", name: other.other, maxlength: "120", hidden: "",
      placeholder: "Please specify", "aria-label": `${question.short}: other` }));
  }
  const showRanks = () => {
    const order = rankings.get(question.key);
    for (const box of set.querySelectorAll(`input[name="${question.key}"]`)) {
      const place = order.indexOf(box.value) + 1;
      box.closest(".option").querySelector(".rank-badge").textContent = place ? String(place) : "";
      const name = question.options.find((o) => o.id === box.value).label;
      box.setAttribute("aria-label", place ? `${name}, choice ${place}` : name);
    }
  };
  if (question.rank) {
    rankings.set(question.key, []);
    resetters.push(() => { rankings.set(question.key, []); showRanks(); });
  }
  set.addEventListener("change", (event) => {
    if (question.rank && event.target.name === question.key) {
      // Unticking an option closes the gap: the picks after it move up one place.
      const order = rankings.get(question.key).filter((id) => id !== event.target.value);
      if (event.target.checked) order.push(event.target.value);
      rankings.set(question.key, order);
      showRanks();
    }
    const ticked = set.querySelectorAll(`input[name="${question.key}"]:checked`);
    // Once the limit is reached the rest are disabled, so an answer never has more than `limit` items.
    if (multi) {
      for (const box of set.querySelectorAll(`input[name="${question.key}"]:not(:checked)`)) box.disabled = ticked.length >= limit;
    }
    if (other) {
      const field = set.querySelector(".other-text");
      field.hidden = ![...ticked].some((box) => box.value === other.id);
      if (field.hidden) field.value = "";
    }
  });
  return set;
}

function handlesQuestion(number, question) {
  const set = el("fieldset", { class: "question", "data-key": question.key });
  set.append(legend(number, { ...question, hint: "Optional." }));
  const list = el("div", { class: "handles" });
  for (let i = 1; i <= 3; i += 1) {
    list.append(el("input", { type: "text", name: question.key, placeholder: `@influencer ${i}`, autocomplete: "off",
      autocapitalize: "none", maxlength: "60", "aria-label": `Influencer ${i}` }));
  }
  set.append(list);
  return set;
}

function noteQuestion(number, question) {
  const set = el("fieldset", { class: "question", "data-key": question.key });
  set.append(legend(number, { ...question, hint: "" }));
  set.append(el("p", { class: "hint" }, question.hint));
  set.append(el("textarea", { name: question.key, rows: "4", maxlength: String(question.maxLength),
    "aria-label": question.title,
    placeholder: "e.g. 27, works in finance, does Pilates twice a week; liked the cat shape, asked about sugar" }));
  return set;
}

const builders = { single: choiceQuestion, multi: choiceQuestion, handles: handlesQuestion, note: noteQuestion };
QUESTIONS.forEach((question, index) => host.append(builders[question.type](index + 1, question)));

function answers() {
  const data = new FormData(form);
  const row = { survey: CURRENT };
  for (const q of QUESTIONS) {
    if (q.type === "single") row[q.key] = data.get(q.key);
    if (q.type === "multi") row[q.key] = q.rank ? [...rankings.get(q.key)] : data.getAll(q.key);
    if (q.type === "handles") row[q.key] = data.getAll(q.key).map((h) => h.trim()).filter(Boolean);
    if (q.type === "note") row[q.key] = (data.get(q.key) ?? "").trim() || null;
    const other = q.options?.find((o) => o.other);
    if (other) {
      const chosen = [].concat(row[q.key] ?? []).includes(other.id);
      row[other.other] = chosen ? (data.get(other.other) ?? "").trim() || null : null;
    }
  }
  return row;
}

// The first unanswered question and what to tell her; the database enforces the same rules.
function firstMissing(row) {
  for (const q of QUESTIONS) {
    const value = row[q.key];
    if (q.type === "single" && !value) return [q, "Please answer every question."];
    if (q.type === "multi" && q.pick && value.length !== q.pick) {
      return [q, `Please ${q.rank ? "rank" : "pick"} ${q.pick} for question ${QUESTIONS.indexOf(q) + 1}.`];
    }
    if (q.type === "multi" && q.max && !value.length) return [q, `Please pick at least one for question ${QUESTIONS.indexOf(q) + 1}.`];
    const other = q.options?.find((o) => o.other);
    if (other && [].concat(value ?? []).includes(other.id) && !row[other.other]) return [q, "Please fill in \"Other\"."];
  }
  return null;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const row = answers();
  const missing = firstMissing(row);
  for (const set of host.querySelectorAll(".question")) set.classList.toggle("missing", set.dataset.key === missing?.[0].key);
  if (missing) {
    error.textContent = missing[1];
    error.hidden = false;
    host.querySelector(`[data-key="${missing[0].key}"]`).scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  error.hidden = true;
  const button = form.querySelector(".submit");
  button.disabled = true;
  button.textContent = "Saving…";
  try {
    // INVARIANT: `return=minimal`; the publishable key may insert but not read rows back.
    const response = await fetch(`${SUPABASE_URL}/rest/v1/interview_responses`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(row),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    form.hidden = true;
    thanks.hidden = false;
    thanks.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch {
    error.textContent = "Couldn't save your answers. Check your connection and try again.";
    error.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "Submit";
  }
});

document.getElementById("again").addEventListener("click", () => {
  form.reset();
  for (const reset of resetters) reset();
  for (const input of host.querySelectorAll("input")) input.disabled = false;
  for (const field of host.querySelectorAll(".other-text")) field.hidden = true;
  thanks.hidden = true;
  form.hidden = false;
  window.scrollTo({ top: 0 });
});

zoom.addEventListener("click", () => zoom.close());
