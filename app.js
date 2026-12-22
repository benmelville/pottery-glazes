{
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const BASE = new Map(window.TILES.map(t => [t.tile, t]));
let tiles = [], byTile = new Map(), colourRank = new Map(), CLAYS = [];
let saved = [];
const key = v => (v || "").toLowerCase();
const nameOf = t => t.bottom || "No glaze recorded";
const thumb = t => t.thumbUrl || `photos/thumb/${t.photo}.webp`;
const full = t => t.fullUrl || `photos/full/${t.photo}.webp`;
const hasPhoto = t => Boolean(t.thumbUrl || t.photo);
/* Every piece sits on a soft field of its own glaze colour: hue and strength come from the photo. */
function fieldOf(hex) {
  if (!hex) return "--c:0;--h:80";
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
  const L = .2105 * l + .7936 * m - .0041 * s, A = 1.978 * l - 2.4286 * m + .4506 * s, B = .0259 * l + .7828 * m - .8087 * s;
  const C = Math.hypot(A, B), strong = Math.min(1, C / (L * .24 + .01)) * Math.min(1, L / .2);
  return `--c:${strong.toFixed(3)};--h:${((Math.atan2(B, A) * 180 / Math.PI + 360) % 360).toFixed(0)}`;
}
const isCut = t => !t.thumbUrl || Boolean(t.cut);
const VIEWS = ["tiles", "glazes", "table"];
const LEVELS = ["Low", "Medium", "High"];

const CLAY_COLOURS = { "Little Loafers (White)": "#e9dfc6", "Hazelnut Brown #211": "#bb9465", "Umbria Brown #266": "#75695d", "Scot's Red Clay": "#a84c31" };
const FAMILIES = Object.keys(window.COLOURS);

const EASE = "cubic-bezier(.32, .72, 0, 1)";
const state = { view: "tiles", q: "", colour: "", clay: "", runs: "", layers: "", sort: "tile" };
let shown = [];
let openedHere = false;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/* Elements are kept and moved, never redrawn, so photos do not flicker when filtering. */
const kept = new Map();
function keep(kind, t, html) {
  const id = `${kind}-${t.tile}`, old = kept.get(id);
  if (old?.html === html) return old.el;
  const box = document.createElement("template");
  box.innerHTML = html.trim();
  const el = box.content.firstElementChild;
  kept.set(id, { html, el });
  return el;
}

/* Every spreadsheet column, in its original order. */
const COLUMNS = [
  ["Tile #", t => t.tile], ["Clay Body", t => t.clay], ["Bottom Glaze", t => t.bottom], ["Bottom Coats", t => t.bottomCoats],
  ["Top Glaze", t => t.top], ["Top Coats", t => t.topCoats], ["Cone", t => t.cone], ["Runs/Movement", t => t.runs], ["Notes", t => t.notes],
];

const plate = t => hasPhoto(t)
  ? `<span class="plate${isCut(t) ? "" : " whole"}" style="${fieldOf(t.color)}"><img src="${esc(thumb(t))}" alt="Tile ${esc(t.tile)}, ${esc(nameOf(t))} on ${esc(t.clay)}" loading="lazy" decoding="async" width="560" height="700"></span>`
  : `<span class="plate empty">No photo yet</span>`;

const clayLine = t => `<span class="clay">${CLAY_COLOURS[t.clay] ? `<i style="background:${CLAY_COLOURS[t.clay]}"></i>` : ""}${esc(t.clay || "No clay recorded")}</span>`;

/* The header shows a few pieces, and follows the colour that is chosen. */
const PAINT = { Red: "#b23a26", Pink: "#d78f88", Purple: "#5b3346", Brown: "#7b4a26", Tan: "#c2a878", Green: "#3f7a5d", Blue: "#2f56a6", White: "#eceae4", Black: "#1b1b1d" };
let walled = null;
function drawWall() {
  if (walled === state.colour) return;
  const first = walled === null;
  walled = state.colour;
  const pick = walled ? tiles.filter(t => hasPhoto(t) && isCut(t) && coloursOf(t).includes(walled)) : [40, 3, 102, 34, 45, 28, 109].map(n => byTile.get(n)).filter(t => t && hasPhoto(t) && isCut(t));
  document.querySelector(".top").style.cssText = walled ? fieldOf(PAINT[walled]) : "";
  $("wall").innerHTML = pick.slice(0, 7).map(t => `<a href="#tile-${esc(t.tile)}"><img src="${esc(thumb(t))}" alt="${esc(nameOf(t))}, tile ${esc(t.tile)}" width="560" height="700"></a>`).join("");
  if (!calm.matches) [...$("wall").children].forEach((a, i) => a.firstChild.animate([{ transform: "translateY(22%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 620, delay: (first ? 80 : 0) + i * 45, easing: EASE, fill: "backwards" }));
}

const card = t => `<a class="card" href="#tile-${esc(t.tile)}">${plate(t)}
  <span class="text"><b>${esc(nameOf(t))}</b>
  ${t.top ? `<span>Top: ${esc(t.top)}</span>` : ""}
  ${clayLine(t)}
  <span class="foot">Tile ${esc(t.tile)}${t.runs ? `, ${key(t.runs)} movement` : ""}</span></span></a>`;

function filtered() {
  const words = key(state.q).split(/\s+/).filter(Boolean);
  const out = tiles.filter(t => {
    if (state.colour && !coloursOf(t).includes(state.colour)) return false;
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

const setItem = t => keep("set", t, `<a href="#tile-${esc(t.tile)}">${plate(t)}<p>${esc(t.clay || `Tile ${t.tile}`)}</p></a>`);
function drawGroup(g) {
  const el = document.createElement("article");
  el.className = "glaze";
  el.style.cssText = fieldOf(g[0].color);
  el.innerHTML = `<h2>${esc(nameOf(g[0]))}${g[0].top ? `<small>Top glaze: ${esc(g[0].top)}</small>` : ""}</h2><div class="set"></div>`;
  el.lastElementChild.append(...g.map(setItem));
  return el;
}

const row = t => keep("row", t, `<tr data-tile="${esc(t.tile)}"><td><a href="#tile-${esc(t.tile)}">${esc(t.tile)}</a></td>
  <td>${hasPhoto(t) ? `<img src="${esc(thumb(t))}" alt="" loading="lazy" width="45" height="56">` : ""}</td>
  ${COLUMNS.slice(1).map(c => `<td>${esc(c[1](t))}</td>`).join("")}</tr>`);
$("table-head").innerHTML = `<tr><th>Tile #</th><th>Photo</th>${COLUMNS.slice(1).map(c => `<th>${esc(c[0])}</th>`).join("")}</tr>`;

/* Each view keeps its own elements and scroll position. */
const drawn = {}, places = {};
function drawView(list, sets) {
  if (drawn[state.view]) return;
  drawn[state.view] = true;
  if (state.view === "tiles") $("view-tiles").replaceChildren(...list.map(t => keep("card", t, card(t))));
  if (state.view === "glazes") $("view-glazes").replaceChildren(...sets.map(drawGroup));
  if (state.view === "table") $("table-rows").replaceChildren(...list.map(row));
}
const refresh = () => { for (const v of VIEWS) drawn[v] = false; render(); };

function showView(view) {
  places[state.view] = scrollY;
  const fresh = !drawn[view];
  state.view = view;
  render();
  scrollTo({ top: fresh ? 0 : places[view] || 0, behavior: "instant" });
  if (!calm.matches) $(`view-${view}`).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
}

function render() {
  document.body.dataset.view = state.view;
  drawWall();
  const list = filtered();
  const sets = state.view === "glazes" ? groups(list) : null;
  shown = sets ? sets.flat() : list;
  for (const v of VIEWS) $(`view-${v}`).hidden = v !== state.view || !list.length;
  drawView(list, sets);
  const narrowed = state.q.trim() || state.colour || state.clay || state.runs || state.layers;
  const n = list.length;
  const named = sets ? sets.filter(g => g[0].bottom).length : 0;
  $("count").innerHTML = (n ? `${n} ${n === 1 ? "tile" : "tiles"}${named ? ` in ${named} ${named === 1 ? "glaze" : "glazes"}` : ""}` : "No tiles match these filters.")
    + (narrowed ? `<button type="button" id="clear">Clear filters</button>` : "");
  document.querySelectorAll("nav a").forEach(a => a.hash.slice(1) === state.view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.querySelectorAll("#colours button").forEach(b => b.setAttribute("aria-pressed", b.value === state.colour));
  for (const id of ["clay", "runs", "layers"]) $(id).classList.toggle("on", Boolean(state[id]));
}

function syncFields() {
  for (const id of ["q", "clay", "runs", "layers", "sort"]) $(id).value = state[id];
}

/* Tile pages: a row of full-width pages that scrolls sideways natively, so it follows the finger. */
const deck = $("detail");
let pages = [], now = -1, sheetOpen = false, deckWidth = 0, settle1;
const nowTile = () => pages[now];

function tileHTML(t) {
  const same = t.bottom ? tiles.filter(o => o !== t && key(o.bottom) === key(t.bottom) && key(o.top) === key(t.top)) : [];
  const level = LEVELS.indexOf(t.runs) + 1;
  const meter = level ? `<span class="meter" aria-hidden="true">${LEVELS.map((_, i) => `<i class="${i < level ? "on" : ""}"></i>`).join("")}</span>` : "";
  return `<div class="spread">` + (hasPhoto(t)
    ? `<div class="photo${isCut(t) ? "" : " whole"}"><button type="button" aria-label="Zoom photo"><img class="low" src="${esc(thumb(t))}" alt="Tile ${esc(t.tile)}, ${esc(nameOf(t))} on ${esc(t.clay)}"><img class="high" src="${esc(full(t))}" alt="" decoding="async"></button></div>`
    : `<div class="photo empty">No photo yet</div>`)
    + `<div class="info"><h2>${esc(nameOf(t))}</h2><p>${clayLine(t)}</p>
    <dl>${COLUMNS.map(([label, get]) => {
      const v = get(t);
      return `<div><dt>${esc(label)}</dt><dd${v == null ? ' class="none"' : ""}>${v == null ? "Not recorded" : esc(v)}${label === "Runs/Movement" ? meter : ""}</dd></div>`;
    }).join("")}</dl>
    ${hasPhoto(t) ? "" : `<button class="edit main" type="button">Add photo and details</button>`}
    ${same.length ? `<h3>Same glaze on other clays</h3><div class="set">${same.map(o => `<a href="#tile-${esc(o.tile)}" data-swap>${plate(o)}<p>${esc(o.clay)}</p></a>`).join("")}</div>` : ""}</div></div>`;
}

/* Only the page in view and its neighbours hold content. */
function fillNear(i) {
  [...deck.children].forEach((el, n) => {
    const near = Math.abs(n - i) <= 2;
    if (near && !el.firstChild) {
      el.style.cssText = fieldOf(pages[n].color);
      el.innerHTML = tileHTML(pages[n]);
      const high = el.querySelector(".high");
      if (high) high.decode().then(() => high.classList.add("ready"), () => high.remove());
    } else if (!near && Math.abs(n - i) > 4 && el.firstChild) el.replaceChildren();
  });
}

function setNow(i) {
  if (i === now || !pages[i]) return;
  deck.children[now]?.classList.remove("now");
  now = i;
  const el = deck.children[i];
  el.classList.add("now");
  fillNear(i);
  $("sheet").setAttribute("aria-label", nameOf(pages[i]));
  $("place").textContent = `${i + 1} of ${pages.length}`;
  $("prev").disabled = i === 0;
  $("next").disabled = i === pages.length - 1;
  [...deck.children].forEach((p, n) => { p.inert = n !== i; });
}

function jumpTo(i) {
  deckWidth = deck.clientWidth;
  deck.scrollTo({ left: i * deckWidth, behavior: "instant" });
}

function buildPages(t) {
  pages = shown.includes(t) ? shown : tiles;
  now = -1;
  deck.classList.remove("locked");
  deck.replaceChildren(...pages.map(() => Object.assign(document.createElement("article"), { className: "page" })));
  setNow(pages.indexOf(t));
  jumpTo(now);
}

deck.addEventListener("scroll", () => {
  if (!sheetOpen || deck.clientWidth !== deckWidth) return;
  setNow(Math.max(0, Math.min(pages.length - 1, Math.round(deck.scrollLeft / deckWidth))));
  clearTimeout(settle1);
  settle1 = setTimeout(() => {
    if (!sheetOpen) return;
    if (nowTile() !== current()) location.replace(`#tile-${nowTile().tile}`);
    [...deck.children].forEach((p, n) => { if (n !== now) p.scrollTop = 0; });
  }, 180);
}, { passive: true });
new ResizeObserver(() => { if (sheetOpen && deck.clientWidth !== deckWidth) jumpTo(now); }).observe(deck);

const current = () => byTile.get(Number(location.hash.match(/^#tile-(\d+)$/)?.[1]));
function step(by) {
  if (!pages[now + by] || deck.classList.contains("locked")) return;
  deck.scrollTo({ left: (now + by) * deckWidth, behavior: calm.matches ? "instant" : "smooth" });
}

/* Screens slide in and out: tile pages from the right, the form from below. */
const MOVES = { sheet: "translateX(100%)", editor: "translateY(100%)" };
function slideIn(el) {
  el.getAnimations().forEach(a => a.cancel());
  if (!el.open) el.showModal();
  el.focus();
  if (!calm.matches) el.animate([{ transform: MOVES[el.id] }, { transform: "none" }], { duration: 340, easing: EASE });
}
function slideOut(el) {
  if (calm.matches) return el.close();
  const a = el.animate([{ transform: "none" }, { transform: MOVES[el.id] }], { duration: 260, easing: EASE, fill: "forwards" });
  a.finished.then(() => { el.close(); a.cancel(); }, () => {});
}

function closeTile() {
  if (openedHere) return history.back();
  location.replace(`#${state.view}`);
}

function route() {
  const t = current();
  if (t) {
    if (sheetOpen && t === nowTile()) return;
    const swapping = sheetOpen;
    if (!sheetOpen) { sheetOpen = true; slideIn($("sheet")); }
    buildPages(t);
    if (swapping && !calm.matches) deck.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    return;
  }
  openedHere = false;
  if (sheetOpen) {
    const seen = nowTile();
    sheetOpen = false;
    clearTimeout(settle1);
    slideOut($("sheet"));
    // Bring the list to the tile last looked at, if swiping moved past the screen.
    const el = document.querySelector(`#view-${state.view} [href="#tile-${seen?.tile}"]`), box = el?.getBoundingClientRect();
    if (box && (box.bottom < 140 || box.top > innerHeight - 90)) el.scrollIntoView({ block: "center", behavior: "instant" });
  }
  const view = location.hash.slice(1) || "tiles";
  if (VIEWS.includes(view) && view !== state.view) showView(view);
}

/* Fields */
$("colours").innerHTML = FAMILIES.map(f => `<button type="button" value="${f}"><i style="background:${PAINT[f]}"></i>${f}</button>`).join("");
$("f-colour").innerHTML = `<option value="">Not set</option>${FAMILIES.map(f => `<option>${f}</option>`).join("")}`;
$("runs").innerHTML = `<option value="">All movement</option>${LEVELS.map(l => `<option value="${l}">${l} movement</option>`).join("")}<option value="none">Movement not recorded</option>`;

document.querySelector(".tools").addEventListener("submit", e => { e.preventDefault(); $("q").blur(); });
$("q").addEventListener("input", e => { state.q = e.target.value; refresh(); });
for (const id of ["clay", "runs", "layers", "sort"]) $(id).addEventListener("change", e => { state[id] = e.target.value; refresh(); });
$("colours").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.colour = state.colour === b.value ? "" : b.value; refresh(); } });
$("count").addEventListener("click", e => {
  if (e.target.id !== "clear") return;
  Object.assign(state, { q: "", colour: "", clay: "", runs: "", layers: "" });
  syncFields(); refresh();
});
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="#tile-"]');
  if (a?.dataset.swap !== undefined) { e.preventDefault(); return location.replace(a.hash); }
  if (a) return void (openedHere = true);
  const row = e.target.closest("tr[data-tile]");
  if (row) { openedHere = true; location.hash = `tile-${row.dataset.tile}`; }
});

$("close").addEventListener("click", closeTile);
$("prev").addEventListener("click", () => step(-1));
$("next").addEventListener("click", () => step(1));
$("sheet").addEventListener("cancel", e => { e.preventDefault(); closeTile(); });
$("sheet").addEventListener("keydown", e => {
  if (e.key === "ArrowLeft") step(-1);
  if (e.key === "ArrowRight") step(1);
});
deck.addEventListener("click", e => {
  const b = e.target.closest(".photo button");
  if (!b) return;
  const box = b.parentElement, r = b.getBoundingClientRect(), big = 2.6;
  const fx = (e.clientX - r.left) / r.width || .5, fy = (e.clientY - r.top) / r.height || .5;
  const on = box.classList.toggle("zoom");
  deck.classList.toggle("locked", on);
  if (on) {
    box.scrollLeft = fx * box.scrollWidth - box.clientWidth / 2;
    box.scrollTop = fy * box.scrollHeight - box.clientHeight / 2;
  } else box.scrollTo(0, 0);
  if (!calm.matches) {
    b.style.transformOrigin = `${fx * 100}% ${fy * 100}%`;
    b.animate([{ transform: `scale(${on ? 1 / big : big})` }, { transform: "none" }], { duration: 280, easing: EASE });
  }
  b.setAttribute("aria-label", on ? "Zoom out" : "Zoom photo");
});

/* Photos fade in the first time, and the rest load quietly ahead of scrolling. */
document.addEventListener("load", e => { if (e.target.matches?.(".plate img, td img")) e.target.classList.add("in"); }, true);
const loadAhead = () => document.querySelectorAll('#list img[loading="lazy"]').forEach(i => { i.loading = "eager"; });
addEventListener("load", () => setTimeout(loadAhead, 400));

/* Put the spreadsheet and the saved tiles together */
function colourKey(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, light = (max + min) / 2;
  if (d < .11) return [1, 0, -light];
  const hue = (max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6 % 1;
  return [0, Math.round((hue + .04) % 1 * 14), light];
}

/* Suggests a colour button for a new photo. The person can change it in the form. */
function guessColour(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, sat = max ? d / max : 0;
  if (max < .13 || (max < .3 && sat < .3)) return "Black";
  if (sat < .17) return max > .42 ? "White" : "Black";
  const hue = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  if (hue >= 172 && hue < 270) return "Blue";
  if (hue >= 65 && hue < 172) return "Green";
  if (hue >= 24 && hue < 65) return max > .45 ? "Tan" : "Brown";
  if (hue >= 270 || hue < 6) return max < .4 ? "Purple" : sat > .62 ? "Red" : "Pink";
  return max > .45 ? (sat > .62 ? "Red" : "Pink") : "Brown";
}
const coloursOf = t => t.colour ? [t.colour] : FAMILIES.filter(f => window.COLOURS[f].tiles.includes(t.tile));

function rebuild() {
  const was = nowTile(), before = JSON.stringify(was || null);
  byTile = new Map(BASE);
  for (const t of saved) byTile.set(t.tile, t);
  walled = walled === null ? null : undefined;
  tiles = [...byTile.values()].sort((a, b) => a.tile - b.tile);
  const ranked = tiles.filter(t => hasPhoto(t) && t.color).map(t => [t, colourKey(t.color)])
    .sort(([, a], [, b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(p => p[0]);
  colourRank = new Map(ranked.map((t, i) => [t.tile, i]));
  CLAYS = [...new Set(tiles.map(t => t.clay).filter(Boolean))];
  if (state.clay && !CLAYS.includes(state.clay)) state.clay = "";
  const glazes = new Map();
  for (const t of tiles) for (const g of [t.bottom, t.top]) if (g && !glazes.has(key(g))) glazes.set(key(g), g);
  const base = new Set(tiles.filter(t => t.bottom).map(t => key(t.bottom)));
  $("clay").innerHTML = ["", ...CLAYS].map(c => `<option value="${esc(c)}">${esc(c || "All clays")}</option>`).join("");
  $("clay").value = state.clay;
  $("clay-names").innerHTML = CLAYS.map(c => `<option value="${esc(c)}"></option>`).join("");
  $("glaze-names").innerHTML = [...glazes.values()].sort((a, b) => a.localeCompare(b)).map(g => `<option value="${esc(g)}"></option>`).join("");
  $("totals").textContent = `${tiles.length} test tiles, ${base.size} base glazes, ${CLAYS.length} clay bodies.`;
  refresh();
  if (sheetOpen && was) {
    const same = byTile.get(was.tile);
    if (!same) closeTile();
    else if (JSON.stringify(same) !== before) buildPages(same);
    else pages = pages.map(p => byTile.get(p.tile) || p);
  }
}

const picture = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/* Add and edit */
const FORM = ["tile", "clay", "bottom", "bottomCoats", "top", "topCoats", "cone", "runs", "notes"];
let editing = null, photo = null, previewUrl = null, touched = false, busy = false, listed = "", colourChosen = false;
const field = f => $(`f-${f}`);

function note(text) { $("formnote").textContent = text; $("formnote").hidden = !text; if (text) $("editor").scrollTop = 0; }
function preview(src, whole) {
  const box = $("preview");
  box.classList.toggle("empty", !src);
  box.classList.toggle("whole", Boolean(whole));
  if (!src) return void (box.textContent = "Add a photo");
  const img = new Image();
  img.src = src;
  img.alt = "Photo for this tile";
  box.replaceChildren(img);
}
function settle() {
  $("cancel").textContent = "Cancel";
  $("remove").textContent = BASE.has(editing?.tile) ? "Undo my changes to this tile" : "Delete tile";
}
const isBlank = t => !t.bottom && !hasPhoto(t);

function openForm(t) {
  editing = t || null;
  photo = null;
  touched = false;
  const n = t ? t.tile : tiles.find(isBlank)?.tile ?? Math.max(0, ...tiles.map(x => x.tile)) + 1;
  for (const f of FORM) field(f).value = (t || { tile: n })[f] ?? "";
  if (t?.runs && !field("runs").value) field("runs").add(new Option(t.runs, t.runs, true, true));
  field("colour").value = listed = (t && coloursOf(t)[0]) || "";
  colourChosen = Boolean(listed);
  field("tile").readOnly = Boolean(t);
  $("formtitle").textContent = t ? `Edit tile ${t.tile}` : "Add tile";
  $("remove").hidden = !t || !saved.some(s => s.tile === t.tile);
  preview(t && hasPhoto(t) ? thumb(t) : null, t && !isCut(t));
  $("preview").style.cssText = fieldOf(t?.color);
  note("");
  settle();
  slideIn($("editor"));
  $("editor").scrollTop = 0;
}
function closeForm() {
  if (busy) return;
  if (touched && $("cancel").textContent === "Cancel") { $("cancel").textContent = "Discard changes?"; return; }
  slideOut($("editor"));
}

/* A cutout (such as one lifted from its background in iPhone Photos) is centred like the other tiles. */
function tidyCutout(im) {
  const w = im.naturalWidth, h = im.naturalHeight, s = Math.min(1, 400 / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext("2d");
  g.drawImage(im, 0, 0, c.width, c.height);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0, clear = 0;
  for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) {
    if (px[i] < 40) { clear++; continue; }
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  if (clear < c.width * c.height * .02 || x1 <= x0) return { source: im, w, h };
  const pw = (x1 - x0) / s, ph = (y1 - y0) / s, out = document.createElement("canvas");
  const fit = Math.min(1, 2048 / Math.max(ph / .84, pw)), high = Math.max(ph / .84, pw / .8 * 1.25) * fit;
  out.height = Math.round(high);
  out.width = Math.round(high * .8);
  const o = out.getContext("2d");
  o.drawImage(im, x0 / s, y0 / s, pw, ph, (out.width - pw * fit) / 2, (out.height - ph * fit) / 2, pw * fit, ph * fit);
  return { source: out, w: out.width, h: out.height, cut: true };
}

/* Shrinks a photo to a large and a small picture (PNG for cutouts, which are see-through) and reads the glaze colour, as the spreadsheet import does. */
async function readPhoto(taken) {
  const url = URL.createObjectURL(taken);
  try {
    const im = tidyCutout(await picture(url));
    const scaled = s => {
      const c = document.createElement("canvas");
      c.width = Math.round(im.w * s);
      c.height = Math.round(im.h * s);
      const g = c.getContext("2d");
      g.drawImage(im.source, 0, 0, c.width, c.height);
      return c;
    };
    const file = (c, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("no image")), im.cut ? "image/png" : "image/jpeg", q));
    const { w, h } = im;
    const small = scaled(Math.min(1, Math.max(560 / w, 747 / h)));
    const fullSize = await file(scaled(Math.min(1, (im.cut ? 1500 : 2048) / Math.max(w, h))), .86);
    const px = small.getContext("2d").getImageData(small.width * .32, small.height * .24, small.width * .36, small.height * .14).data;
    const middle = c => { const v = []; for (let i = c; i < px.length; i += 4) if (px[i - c + 3] > 200) v.push(px[i]); return v.sort((a, b) => a - b)[v.length >> 1] ?? 128; };
    const color = "#" + [0, 1, 2].map(c => middle(c).toString(16).padStart(2, "0")).join("");
    return { full: fullSize, thumb: await file(small, .82), color, cut: Boolean(im.cut) };
  } finally { URL.revokeObjectURL(url); }
}

let reading = null;
async function takePhoto(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  touched = true;
  note("");
  const job = reading = readPhoto(file);
  $("save").disabled = true;
  try {
    const result = await job;
    if (job !== reading) return;
    photo = result;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    preview(previewUrl = URL.createObjectURL(photo.thumb), !photo.cut);
    $("preview").style.cssText = fieldOf(photo.color);
    if (!colourChosen) field("colour").value = guessColour(photo.color);
  } catch { if (job === reading) note("That photo couldn't be opened. Try taking it again or choosing another."); }
  finally { if (job === reading) $("save").disabled = false; }
}

async function work(label, act) {
  if (busy) return;
  busy = true;
  note("");
  const save = $("save");
  save.textContent = label;
  save.disabled = $("remove").disabled = $("cancel").disabled = true;
  let done = false;
  try { await act(); done = true; } catch (err) {
    note(err.friendly ? err.message : "That didn't save. Check your connection and try again. Nothing you entered was lost.");
  }
  busy = false;
  save.textContent = "Save";
  save.disabled = $("remove").disabled = $("cancel").disabled = false;
  return done;
}

async function submitForm(e) {
  e.preventDefault();
  if ($("save").disabled) return;
  const rec = {};
  for (const f of FORM) rec[f] = field(f).value.replace(f === "notes" ? /[ \t]+/g : /\s+/g, " ").trim() || null;
  const wrong = (f, text) => { note(text); field(f).focus(); };
  if (!/^[1-9]\d{0,5}$/.test(rec.tile || "")) return wrong("tile", "Enter a tile number, using digits only.");
  rec.tile = Number(rec.tile);
  for (const f of ["bottomCoats", "topCoats"]) {
    if (rec[f] === null) continue;
    if (!/^\d{1,2}$/.test(rec[f])) return wrong(f, "Enter the number of coats using digits only.");
    rec[f] = Number(rec[f]);
  }
  const old = byTile.get(rec.tile);
  if (!editing && old && !isBlank(old)) return wrong("tile", `Tile ${rec.tile} already exists. Use another number, or open that tile to edit it.`);
  if (!rec.bottom && !photo && !(old && hasPhoto(old))) return wrong("bottom", "Add a photo or a bottom glaze first.");
  rec.photo = photo ? null : old?.photo ?? null;
  rec.cut = photo ? photo.cut : old?.cut ?? null;
  rec.color = photo ? photo.color : old?.color ?? null;
  // Untouched tiles keep every colour they are listed under.
  const colour = field("colour").value || null;
  rec.colour = old && !old.colour && editing && colour === (listed || null) ? null : colour;
  const isNew = !editing;
  if (!await work("Saving", () => Store.save(rec, photo, saved.find(s => s.tile === rec.tile)))) return;
  slideOut($("editor"));
  if (isNew) { openedHere = true; location.hash = `tile-${rec.tile}`; }
}

async function removeTile() {
  const b = $("remove");
  if (!b.textContent.endsWith("?")) { b.textContent = BASE.has(editing.tile) ? "Go back to the spreadsheet version?" : `Delete tile ${editing.tile} for good?`; return; }
  const rec = saved.find(s => s.tile === editing.tile);
  if (await work("Saving", () => Store.remove(rec))) slideOut($("editor"));
}

$("add").addEventListener("click", () => openForm());
$("edit").addEventListener("click", () => openForm(nowTile()));
$("detail").addEventListener("click", e => { if (e.target.closest(".edit")) openForm(nowTile()); });
$("form").addEventListener("submit", submitForm);
$("form").addEventListener("input", e => { if (e.target.type !== "file") { touched = true; settle(); } });
field("colour").addEventListener("change", () => { colourChosen = true; });
$("camera").addEventListener("change", takePhoto);
$("library").addEventListener("change", takePhoto);
$("cancel").addEventListener("click", closeForm);
$("remove").addEventListener("click", removeTile);
$("editor").addEventListener("cancel", e => { if (e.target === $("editor")) { e.preventDefault(); closeForm(); } });

/* Start */
rebuild();
const where = Store.everywhere ? "Tiles you add or edit are saved with this page and appear on all your devices." : "Tiles you add or edit are saved on this device only.";
$("saved").textContent = where;
let last = "[]";
Store.watch((list, sure) => {
  if (sure) $("saved").textContent = where;
  const text = JSON.stringify(list);
  if (text === last) return;
  last = text;
  saved = list.filter(t => Number.isInteger(t.tile));
  rebuild();
  if (current() && !sheetOpen) route();
}, () => { $("saved").textContent = "Tiles you added can't be reached right now, so only the spreadsheet tiles may be showing."; });
const boot = saved => { if (saved?.view) Object.assign(state, saved); syncFields(); refresh(); route(); };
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
