{
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const tiles = window.TILES;
const byTile = new Map(tiles.map(t => [t.tile, t]));
const spectrum = window.SPECTRUM.map(n => byTile.get(n));
const colourRank = new Map(spectrum.map((t, i) => [t.tile, i]));
const key = v => (v || "").toLowerCase();
const nameOf = t => t.bottom || "No glaze recorded";
const thumb = t => `photos/thumb/${t.photo}.webp`;
const full = t => `photos/full/${t.photo}.webp`;
const VIEWS = ["tiles", "glazes", "table"];
const CLAYS = [...new Set(tiles.map(t => t.clay).filter(Boolean))];
const LEVELS = ["Low", "Medium", "High"];

const state = { view: "tiles", q: "", clay: "", runs: "", layers: "", sort: "tile" };
let shown = [];
let openedHere = false;

/* Every spreadsheet column, in its original order. */
const COLUMNS = [
  ["Tile #", t => t.tile], ["Clay Body", t => t.clay], ["Bottom Glaze", t => t.bottom], ["Bottom Coats", t => t.bottomCoats],
  ["Top Glaze", t => t.top], ["Top Coats", t => t.topCoats], ["Cone", t => t.cone], ["Runs/Movement", t => t.runs], ["Notes", t => t.notes],
];

const plate = t => t.photo
  ? `<span class="plate"><img src="${esc(thumb(t))}" alt="Tile ${esc(t.tile)}, ${esc(nameOf(t))} on ${esc(t.clay)}" loading="lazy" decoding="async" width="560" height="747"></span>`
  : `<span class="plate empty">No photo yet</span>`;

const card = t => `<a class="card" href="#tile-${esc(t.tile)}">${plate(t)}
  <h2>${esc(nameOf(t))}</h2>
  ${t.top ? `<p>Top glaze: ${esc(t.top)}</p>` : ""}
  <p>${esc(t.clay || "No clay recorded")}</p>
  <p>Tile ${esc(t.tile)}${t.runs ? `, ${esc(key(t.runs))} movement` : ""}</p></a>`;

function filtered() {
  const words = key(state.q).split(/\s+/).filter(Boolean);
  const out = tiles.filter(t => {
    if (state.clay && t.clay !== state.clay) return false;
    if (state.runs && (state.runs === "none" ? t.runs : t.runs !== state.runs)) return false;
    if (state.layers && (state.layers === "layered") !== Boolean(t.top)) return false;
    const text = key([t.clay, t.bottom, t.top, t.runs, t.notes, t.cone].filter(Boolean).join(" "));
    return words.every(w => /^#?\d+$/.test(w) && w.replace("#", "") === String(t.tile) || text.includes(w));
  });
  const last = t => colourRank.get(t.tile) ?? 9999;
  if (state.sort === "name") out.sort((a, b) => !a.bottom - !b.bottom || nameOf(a).localeCompare(nameOf(b)) || a.tile - b.tile);
  if (state.sort === "colour") out.sort((a, b) => last(a) - last(b));
  return out;
}

function groups(list) {
  const map = new Map();
  for (const t of list) {
    const k = key(t.bottom) + "|" + key(t.top);
    map.has(k) ? map.get(k).push(t) : map.set(k, [t]);
  }
  return [...map.values()];
}

const drawGroup = g => `<article class="glaze">
  <h2>${esc(nameOf(g[0]))}${g[0].top ? `<small>Top glaze: ${esc(g[0].top)}</small>` : ""}</h2>
  <div class="set">${g.map(t => `<a href="#tile-${esc(t.tile)}">${plate(t)}<p>${esc(t.clay || `Tile ${t.tile}`)}</p></a>`).join("")}</div>
</article>`;

const drawTable = list => `<div class="wrap" tabindex="0" role="region" aria-label="Spreadsheet table"><table>
  <thead><tr><th>Tile #</th><th>Photo</th>${COLUMNS.slice(1).map(c => `<th>${esc(c[0])}</th>`).join("")}</tr></thead>
  <tbody>${list.map(t => `<tr data-tile="${esc(t.tile)}"><td><a href="#tile-${esc(t.tile)}">${esc(t.tile)}</a></td>
    <td>${t.photo ? `<img src="${esc(thumb(t))}" alt="" loading="lazy" width="45" height="60">` : ""}</td>
    ${COLUMNS.slice(1).map(c => `<td>${esc(c[1](t))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

function render() {
  const list = filtered();
  const sets = state.view === "glazes" ? groups(list) : null;
  shown = sets ? sets.flat() : list;
  $("list").innerHTML = !list.length ? "" : sets ? sets.map(drawGroup).join("")
    : state.view === "table" ? drawTable(list) : `<div class="grid">${list.map(card).join("")}</div>`;
  const narrowed = state.q.trim() || state.clay || state.runs || state.layers;
  const n = list.length;
  const named = sets ? sets.filter(g => g[0].bottom).length : 0;
  $("count").innerHTML = (n ? `${n} ${n === 1 ? "tile" : "tiles"}${named ? ` in ${named} ${named === 1 ? "glaze" : "glazes"}` : ""}` : "No tiles match these filters.")
    + (narrowed ? `<button type="button" id="clear">Clear filters</button>` : "");
  document.querySelectorAll("nav a").forEach(a => a.hash.slice(1) === state.view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.querySelectorAll("#clays button").forEach(b => b.setAttribute("aria-pressed", b.value === state.clay));
}

function syncFields() {
  for (const id of ["q", "runs", "layers", "sort"]) $(id).value = state[id];
}

/* Tile record */
function drawTile(t) {
  const same = t.bottom ? tiles.filter(o => o !== t && key(o.bottom) === key(t.bottom) && key(o.top) === key(t.top)) : [];
  const level = LEVELS.indexOf(t.runs) + 1;
  const meter = level ? `<span class="meter" aria-hidden="true">${LEVELS.map((_, i) => `<i class="${i < level ? "on" : ""}"></i>`).join("")}</span>` : "";
  $("detail").innerHTML = (t.photo
    ? `<div id="photo" style="background-image:url('${esc(thumb(t))}')"><button type="button" aria-label="Zoom photo"><img src="${esc(full(t))}" alt="Tile ${esc(t.tile)}, ${esc(nameOf(t))} on ${esc(t.clay)}"></button></div>`
    : `<div id="photo" class="empty">No photo yet</div>`)
    + `<div class="info"><h2 id="name">${esc(nameOf(t))}</h2><p>${esc(t.clay ? `on ${t.clay}` : "No clay recorded")}</p>
    <dl>${COLUMNS.map(([label, get]) => {
      const v = get(t);
      return `<div><dt>${esc(label)}</dt><dd${v == null ? ' class="none"' : ""}>${v == null ? "Not recorded" : esc(v)}${label === "Runs/Movement" ? meter : ""}</dd></div>`;
    }).join("")}</dl>
    ${same.length ? `<h3>Same glaze on other clay</h3><div class="set">${same.map(o => `<a href="#tile-${esc(o.tile)}" data-swap>${plate(o)}<p>${esc(o.clay)}</p></a>`).join("")}</div>` : ""}</div>`;
  // If the large photo cannot load offline, the thumbnail behind it stays visible.
  $("detail").querySelector("#photo img")?.addEventListener("error", e => e.target.style.visibility = "hidden");
  if (!shown.includes(t)) shown = tiles;
  const i = shown.indexOf(t);
  $("place").textContent = `${i + 1} of ${shown.length}`;
  $("prev").disabled = i === 0;
  $("next").disabled = i === shown.length - 1;
  $("sheet").scrollTop = 0;
  const after = shown[i + 1];
  if (after?.photo) new Image().src = full(after);
}

const current = () => byTile.get(Number(location.hash.match(/^#tile-(\d+)$/)?.[1]));
const swap = t => location.replace(`#tile-${t.tile}`);

function step(by) {
  const next = shown[shown.indexOf(current()) + by];
  if (next) swap(next);
}

function closeTile() {
  if (openedHere) return history.back();
  location.replace(`#${state.view}`);
}

function route() {
  const t = current();
  const sheet = $("sheet");
  if (t) {
    drawTile(t);
    if (!sheet.open) { sheet.showModal(); sheet.focus(); }
    return;
  }
  openedHere = false;
  if (sheet.open) { sheet.close(); render(); }
  const view = location.hash.slice(1) || "tiles";
  if (VIEWS.includes(view) && view !== state.view) {
    state.view = view;
    render();
  }
}

/* Colour strip */
let at = -1;
function pick(i) {
  i = Math.max(0, Math.min(spectrum.length - 1, i));
  if (i === at) return;
  at = i;
  const t = spectrum[i], strip = $("spectrum"), lens = $("lens");
  lens.hidden = false;
  lens.firstElementChild.src = thumb(t);
  const x = (i + .5) / spectrum.length * strip.clientWidth, half = lens.offsetWidth / 2;
  lens.style.transform = `translate(${Math.max(8, Math.min(strip.clientWidth - 2 * half - 8, x - half))}px, -50%)`;
  strip.setAttribute("aria-valuenow", i + 1);
  strip.setAttribute("aria-valuetext", `${nameOf(t)} on ${t.clay}, tile ${t.tile}`);
  $("picked").innerHTML = `<a href="#tile-${esc(t.tile)}"><span>${esc(nameOf(t))}, ${esc(t.clay)}</span><span>Open tile ${esc(t.tile)}</span></a>`;
}

/* Fields */
$("clays").innerHTML = ["", ...CLAYS].map(c => `<button type="button" value="${esc(c)}">${esc(c || "All clay")}</button>`).join("");
$("runs").innerHTML = `<option value="">Any</option>${LEVELS.map(l => `<option>${l}</option>`).join("")}<option value="none">Not recorded</option>`;
const names = new Set(tiles.filter(t => t.bottom).map(t => key(t.bottom)));
$("totals").textContent = `${tiles.length} test tiles, ${names.size} base glazes, ${CLAYS.length} clay bodies.`;

document.querySelector(".tools").addEventListener("submit", e => { e.preventDefault(); $("q").blur(); });
$("q").addEventListener("input", e => { state.q = e.target.value; render(); });
for (const id of ["runs", "layers", "sort"]) $(id).addEventListener("change", e => { state[id] = e.target.value; render(); });
$("clays").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.clay = b.value; render(); } });
$("count").addEventListener("click", e => {
  if (e.target.id !== "clear") return;
  Object.assign(state, { q: "", clay: "", runs: "", layers: "" });
  syncFields(); render();
});
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="#tile-"]');
  if (a?.dataset.swap !== undefined) { e.preventDefault(); return swap(byTile.get(Number(a.hash.slice(6)))); }
  if (a) return void (openedHere = true);
  const row = e.target.closest("tr[data-tile]");
  if (row) { openedHere = true; location.hash = `tile-${row.dataset.tile}`; }
});

const strip = $("spectrum");
strip.setAttribute("aria-valuemax", spectrum.length);
const pickAt = e => { const r = strip.getBoundingClientRect(); pick(Math.floor((e.clientX - r.left) / r.width * spectrum.length)); };
strip.addEventListener("pointerdown", e => { strip.setPointerCapture(e.pointerId); pickAt(e); });
strip.addEventListener("pointermove", pickAt);
strip.addEventListener("keydown", e => {
  const move = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
  if (move) pick(at < 0 ? 0 : at + move);
  else if (e.key === "Home") pick(0);
  else if (e.key === "End") pick(spectrum.length - 1);
  else if (e.key === "Enter" && at >= 0) { openedHere = true; location.hash = `tile-${spectrum[at].tile}`; }
  else return;
  e.preventDefault();
});
addEventListener("resize", () => { const i = at; if (i >= 0) { at = -1; pick(i); } });

$("close").addEventListener("click", closeTile);
$("prev").addEventListener("click", () => step(-1));
$("next").addEventListener("click", () => step(1));
$("sheet").addEventListener("cancel", e => { e.preventDefault(); closeTile(); });
$("sheet").addEventListener("keydown", e => {
  if (e.key === "ArrowLeft") step(-1);
  if (e.key === "ArrowRight") step(1);
});
let start = null, swiped = false;
$("detail").addEventListener("click", e => {
  const b = e.target.closest("#photo button");
  if (!b || swiped) return;
  const box = b.parentElement, r = b.getBoundingClientRect();
  const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
  if (box.classList.toggle("zoom")) {
    box.scrollLeft = fx * box.scrollWidth - box.clientWidth / 2;
    box.scrollTop = fy * box.scrollHeight - box.clientHeight / 2;
  } else box.scrollTo(0, 0);
  b.setAttribute("aria-label", box.classList.contains("zoom") ? "Zoom out" : "Zoom photo");
});
$("detail").addEventListener("touchstart", e => {
  swiped = false;
  const box = e.target.closest("#photo");
  start = box && !box.classList.contains("zoom") && e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
}, { passive: true });
$("detail").addEventListener("touchend", e => {
  if (!start) return;
  const dx = e.changedTouches[0].clientX - start[0], dy = e.changedTouches[0].clientY - start[1];
  if (Math.abs(dx) > 50 && Math.abs(dx) > 1.6 * Math.abs(dy)) { swiped = true; step(dx < 0 ? 1 : -1); }
});

/* Start */
const boot = saved => { if (saved?.view) Object.assign(state, saved); syncFields(); render(); route(); };
window.claude?.hot?.snapshot?.(() => ({ ...state }));
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot();
addEventListener("hashchange", route);

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  Promise.resolve().then(() => navigator.serviceWorker.register("sw.js")).then(() => {
    const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    $("install").hidden = Boolean(installed);
  }).catch(() => {});
}
}
