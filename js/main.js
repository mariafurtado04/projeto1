const $ = (id) => document.getElementById(id);

const el = {
  generator: $("generator"),
  about: $("about"),
  aboutLink: $("about-link"),
  picked: $("picked"),
  words: $("words"),
  path: $("path"),
  steps: $("steps"),
  voices: $("voices"),
  actions: $("actions"),
  excerpt: $("excerpt"),
  masks: $("masks"),
  line: $("line"),
};

const ALL_WORDS = [...new Set(Object.values(EXCERPTS).flatMap((e) => e.words))].sort();

let steps = [];
let used = new Set();
let focus = -1;
let finished = false;

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const capitalize = (s) => s[0].toUpperCase() + s.slice(1);
const randomItem = (list) => list[Math.floor(Math.random() * list.length)];
const unique = (list) => [...new Set(list)];
const excerptOf = (quote) => EXCERPTS[quote.excerpt];
const lastStep = () => steps[steps.length - 1];

const wordButton = (word, cls = "", blocked = false) =>
  `<li class="${cls}"><button type="button" data-word="${word}"${blocked ? " disabled" : ""}>${capitalize(word)}</button></li>`;

function showPage() {
  const isAbout = location.hash === "#about";
  el.generator.hidden = isAbout;
  el.about.hidden = !isAbout;
  el.aboutLink.textContent = isAbout ? "×" : "About";
  el.aboutLink.classList.toggle("close", isAbout);
  el.aboutLink.ariaLabel = isAbout ? "Close About" : null;
  drawLine();
}

function quoteFor(word) {
  const options = QUOTES.filter((q) => excerptOf(q).words.includes(word));
  const voices = new Set(steps.map((s) => s.quote.excerpt));
  const fresh = options.filter((q) => !used.has(q));
  const quote = randomItem(
    [fresh.filter((q) => !voices.has(q.excerpt)), fresh, options].find((list) => list.length)
  );
  used.add(quote);
  return quote;
}

function nextWords() {
  if (!steps.length || finished) return [];
  const chosen = steps.map((s) => s.word);
  return excerptOf(lastStep().quote).words.filter((w) => !chosen.includes(w));
}

function addWord(word) {
  if (finished) restart();
  steps.push({ word, quote: quoteFor(word) });
  focus = steps.length - 1;
  render(focus);
  el.path.scrollTop = el.path.scrollHeight;
}

function changeSentence() {
  const last = lastStep();
  last.quote = quoteFor(last.word);
  focus = steps.length - 1;
  render(focus);
}

function endPath() {
  finished = true;
  render();
  el.path.scrollTop = el.path.scrollHeight;
}

function restart() {
  steps = [];
  used = new Set();
  focus = -1;
  finished = false;
}

function startAgain() {
  restart();
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function referencesHtml() {
  const refs = unique(steps.map((s) => excerptOf(s.quote).ref)).sort((a, b) => a - b);
  return `<ol class="refs">
    ${refs.map((n) => `<li><span>[${n}]</span><span>${REFERENCES[n - 1]}</span></li>`).join("")}
  </ol>`;
}

let pdfTools;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

async function savePdf(button) {
  button.textContent = "Preparing…";
  pdfTools ??= Promise.all(["js/vendor/jspdf.umd.min.js", "js/pdf-assets.js", "js/pdf.js"].map(loadScript));
  await pdfTools;
  await makePdf(steps);
  button.textContent = "PDF";
}

function render(newStep = -1) {
  renderWords();
  renderPath(newStep);
  renderExcerpt();
  renderMasks();
  drawLine();
}

function renderWords() {
  const next = nextWords();
  const chosen = unique(steps.map((s) => s.word));
  const rest = ALL_WORDS.filter((w) => !chosen.includes(w));
  const isDim = (w) => next.length > 0 && !next.includes(w);
  el.picked.innerHTML = chosen.map((w) => wordButton(w, "chosen", !finished)).join("");
  el.words.innerHTML = rest.map((w) => wordButton(w, isDim(w) ? "dim" : "", isDim(w))).join("");
}

function renderPath(newStep) {
  el.steps.innerHTML = steps.map((s, i) => `
    <li>
      <button type="button" class="sentence${i === newStep ? " new" : ""}" data-step="${i}" aria-pressed="${i === focus}">
        <span class="quote">“${escapeHtml(s.quote.text)}”</span>
        <span class="who">${escapeHtml(excerptOf(s.quote).author)}</span>
      </button>
    </li>`).join("");

  el.actions.hidden = steps.length === 0;
  el.actions.innerHTML = finished
    ? `<button type="button" data-action="pdf">PDF</button>
       <button type="button" data-action="restart">Start Again</button>`
    : `<button type="button" data-action="change">Change Sentence</button>
       <button type="button" data-action="end">End Path</button>`;
}

function renderExcerpt() {
  el.voices.hidden = !finished;
  el.voices.innerHTML = finished ? `<h2>The voices behind your path</h2>${referencesHtml()}` : "";

  el.excerpt.hidden = steps.length === 0 || finished;
  if (el.excerpt.hidden) return;

  const quote = steps[focus].quote;
  const excerpt = excerptOf(quote);
  let text = escapeHtml(excerpt.text);
  for (const part of quote.highlight) {
    text = text.replace(escapeHtml(part), `<mark>${escapeHtml(part)}</mark>`);
  }
  el.excerpt.innerHTML = `
    <p>${text}</p>
    <span class="ref">${escapeHtml(excerpt.author)} [${excerpt.ref}], ${escapeHtml(excerpt.pages)}</span>`;

  el.excerpt.style.animation = "none";
  el.excerpt.offsetHeight;
  el.excerpt.style.animation = "";
}

function renderMasks() {
  const shown = finished ? steps : steps.slice(focus, focus + 1);
  el.masks.classList.toggle("all", finished);
  el.masks.innerHTML = unique(shown.map((s) => CHAPTER_OF[s.quote.excerpt]))
    .map((c) => `<img src="images/masks/${c.mask}.svg" alt="">`)
    .join("");
}

function drawLine() {
  const path = el.line.querySelector("path");
  const sentence = el.steps.querySelector(`[data-step="${focus}"] .quote`);
  const lineHidden = getComputedStyle(el.line).display === "none";

  if (el.generator.hidden || finished || !sentence || lineHidden) {
    path.setAttribute("d", "");
    return;
  }

  const box = el.generator.getBoundingClientRect();
  const from = sentence.getBoundingClientRect();
  const to = el.excerpt.getBoundingClientRect();
  const column = el.path.getBoundingClientRect();
  const k = parseFloat(getComputedStyle(el.excerpt).fontSize) / 24;

  const x0 = column.right - box.left + 24 * k;
  const y0 = from.bottom - box.top - 14 * k;
  const x1 = to.left - box.left - 30 * k;
  const y1 = to.top - box.top + 46 * k;
  const xm = x0 + (x1 - x0) * 0.47;
  const dy = y1 - y0;

  const corners = Math.abs(dy) < 70 * k
    ? [[x0, y0], [xm, y0 + dy * 0.4 + 6 * k], [x1, y1]]
    : [[x0, y0], [xm, y0 + Math.sign(dy) * 0.06 * (x1 - x0)], [xm + 4, y1 - 0.12 * dy], [x1, y1]];

  path.setAttribute("d", handDrawn(corners, k));
}

function roundCorners(corners, radius) {
  const path = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const [a, b, c] = [corners[i - 1], corners[i], corners[i + 1]];
    const toward = (p) => {
      const len = Math.hypot(p[0] - b[0], p[1] - b[1]);
      const t = Math.min(radius, len / 2) / len;
      return [b[0] + (p[0] - b[0]) * t, b[1] + (p[1] - b[1]) * t];
    };
    const [p1, p2] = [toward(a), toward(c)];
    for (let j = 0; j <= 8; j++) {
      const t = j / 8, u = 1 - t;
      path.push([u * u * p1[0] + 2 * u * t * b[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * b[1] + t * t * p2[1]]);
    }
  }
  path.push(corners[corners.length - 1]);
  return path;
}

function resample(path, step) {
  const points = [path[0]];
  let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = step - carry;
    for (; d < len; d += step) points.push([a[0] + (b[0] - a[0]) * d / len, a[1] + (b[1] - a[1]) * d / len]);
    carry = len - (d - step);
  }
  points.push(path[path.length - 1]);
  return points;
}

function handDrawn(corners, k) {
  const step = 16 * k;
  const points = resample(roundCorners(corners, 34 * k), step);
  const seed = focus * 2.39;
  const total = (points.length - 1) * step;

  const wobbled = points.map(([x, y], i) => {
    const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const d = i * step;
    const fade = Math.min(1, d / (40 * k), (total - d) / (40 * k));
    const wobble = fade * k * (
      Math.sin(d / (61 * k) + seed) * 2.4 +
      Math.sin(d / (27 * k) + seed * 1.7) * 1.5 +
      Math.sin(d / (12 * k) + seed * 2.9) * 0.6);
    return [x - (b[1] - a[1]) / len * wobble, y + (b[0] - a[0]) / len * wobble];
  });

  const p = (i) => wobbled[Math.max(0, Math.min(wobbled.length - 1, i))];
  const f = (n) => n.toFixed(1);
  let d = `M${f(wobbled[0][0])} ${f(wobbled[0][1])}`;
  for (let i = 0; i < wobbled.length - 1; i++) {
    const [a, b, c, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    d += ` C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)}`
       + ` ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)}`
       + ` ${f(c[0])} ${f(c[1])}`;
  }
  return d;
}

el.generator.addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (!button) return;
  const { word, step, action } = button.dataset;

  if (word) return addWord(word);

  if (step && !finished) {
    focus = Number(step);
    return render();
  }

  if (action === "change") return changeSentence();
  if (action === "end") return endPath();
  if (action === "pdf") return savePdf(button);
  if (action === "restart") return startAgain();
});

el.aboutLink.addEventListener("click", (e) => {
  if (location.hash !== "#about") return;
  e.preventDefault();
  location.hash = "";
});

window.addEventListener("hashchange", () => {
  showPage();
  window.scrollTo(0, 0);
});

window.addEventListener("resize", drawLine);
el.path.addEventListener("scroll", drawLine);
document.fonts.ready.then(drawLine);

showPage();
render();
