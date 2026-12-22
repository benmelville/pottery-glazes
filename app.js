{
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const BASE = new Map(window.TILES.map(t => [t.tile, t]));
let tiles = [], byTile = new Map(), spectrum = [], colourRank = new Map(), CLAYS = [];
let saved = [];
const key = v => (v || "").toLowerCase();
const nameOf = t => t.bottom || "No glaze recorded";
const thumb = t => t.thumbUrl || `photos/thumb/${t.photo}.webp`;
const full = t => t.fullUrl || `photos/full/${t.photo}.webp`;
const hasPhoto = t => Boolean(t.thumbUrl || t.photo);
const VIEWS = ["tiles", "glazes", "table"];
const LEVELS = ["Low", "Medium", "High"];

const state = { view: "tiles", q: "", clay: "", runs: "", layers: "", sort: "tile" };
let shown = [];
let openedHere = false;

/* Every spreadsheet column, in its original order. */
const COLUMNS = [
  ["Tile #", t => t.tile], ["Clay Body", t => t.clay], ["Bottom Glaze", t => t.bottom], ["Bottom Coats", t => t.bottomCoats],
  ["Top Glaze", t => t.top], ["Top Coats", t => t.topCoats], ["Cone", t => t.cone], ["Runs/Movement", t => t.runs], ["Notes", t => t.notes],
];

const plate = t => hasPhoto(t)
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
    <td>${hasPhoto(t) ? `<img src="${esc(thumb(t))}" alt="" loading="lazy" width="45" height="60">` : ""}</td>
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
  $("detail").innerHTML = (hasPhoto(t)
    ? `<div id="photo" style="background-image:url('${esc(thumb(t))}')"><button type="button" aria-label="Zoom photo"><img src="${esc(full(t))}" alt="Tile ${esc(t.tile)}, ${esc(nameOf(t))} on ${esc(t.clay)}"></button></div>`
    : `<div id="photo" class="empty">No photo yet</div>`)
    + `<div class="info"><h2 id="name">${esc(nameOf(t))}</h2><p>${esc(t.clay ? `on ${t.clay}` : "No clay recorded")}</p>
    <dl>${COLUMNS.map(([label, get]) => {
      const v = get(t);
      return `<div><dt>${esc(label)}</dt><dd${v == null ? ' class="none"' : ""}>${v == null ? "Not recorded" : esc(v)}${label === "Runs/Movement" ? meter : ""}</dd></div>`;
    }).join("")}</dl>
    <button class="edit" type="button">${hasPhoto(t) ? "Edit tile" : "Add photo and details"}</button>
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
  if (after && hasPhoto(after)) new Image().src = full(after);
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
$("runs").innerHTML = `<option value="">Any</option>${LEVELS.map(l => `<option>${l}</option>`).join("")}<option value="none">Not recorded</option>`;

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

/* Put the spreadsheet and the saved tiles together */
function colourKey(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, light = (max + min) / 2;
  if (d < .11) return [1, 0, -light];
  const hue = (max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6 % 1;
  return [0, Math.round((hue + .04) % 1 * 14), light];
}

function rebuild() {
  const before = JSON.stringify(current() || null);
  byTile = new Map(BASE);
  for (const t of saved) byTile.set(t.tile, t);
  tiles = [...byTile.values()].sort((a, b) => a.tile - b.tile);
  spectrum = tiles.filter(t => hasPhoto(t) && t.color).map(t => [t, colourKey(t.color)])
    .sort(([, a], [, b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(p => p[0]);
  colourRank = new Map(spectrum.map((t, i) => [t.tile, i]));
  CLAYS = [...new Set(tiles.map(t => t.clay).filter(Boolean))];
  if (state.clay && !CLAYS.includes(state.clay)) state.clay = "";
  const glazes = new Map();
  for (const t of tiles) for (const g of [t.bottom, t.top]) if (g && !glazes.has(key(g))) glazes.set(key(g), g);
  const base = new Set(tiles.filter(t => t.bottom).map(t => key(t.bottom)));
  $("clays").innerHTML = ["", ...CLAYS].map(c => `<button type="button" value="${esc(c)}">${esc(c || "All clay")}</button>`).join("");
  $("clay-names").innerHTML = CLAYS.map(c => `<option value="${esc(c)}"></option>`).join("");
  $("glaze-names").innerHTML = [...glazes.values()].sort((a, b) => a.localeCompare(b)).map(g => `<option value="${esc(g)}"></option>`).join("");
  $("totals").textContent = `${tiles.length} test tiles, ${base.size} base glazes, ${CLAYS.length} clay bodies.`;
  $("spectrum").setAttribute("aria-valuemax", spectrum.length);
  at = -1;
  $("lens").hidden = true;
  $("picked").textContent = "Slide across the colours to find a glaze";
  drawStrip();
  render();
  if ($("sheet").open && JSON.stringify(current() || null) !== before) current() ? drawTile(current()) : closeTile();
}

/* The ready-made strip is one image. Once a new photo joins, it is redrawn with a sliver from each. */
let stripRun = 0;
const picture = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
async function drawStrip() {
  const run = ++stripRun, canvas = $("strip"), list = spectrum;
  if (!list.some(t => t.thumbUrl)) { canvas.hidden = true; return; }
  const ready = await picture("photos/spectrum.webp").catch(() => null);
  const fresh = await Promise.all(list.map(t => t.thumbUrl ? picture(t.thumbUrl).catch(() => null) : null));
  if (run !== stripRun) return;
  canvas.width = list.length * 12;
  canvas.height = 260;
  const g = canvas.getContext("2d");
  list.forEach((t, i) => {
    const im = fresh[i], n = window.SPECTRUM.indexOf(t.tile);
    g.fillStyle = t.color;
    g.fillRect(i * 12, 0, 12, 260);
    if (im) g.drawImage(im, im.width * .35, im.height * .25, im.width * .04, im.height * .13, i * 12, 0, 12, 260);
    else if (ready && !t.thumbUrl && n >= 0) g.drawImage(ready, n * 24, 0, 24, 260, i * 12, 0, 12, 260);
  });
  canvas.hidden = false;
}

/* Add and edit */
const FORM = ["tile", "clay", "bottom", "bottomCoats", "top", "topCoats", "cone", "runs", "notes"];
let editing = null, photo = null, previewUrl = null, touched = false, busy = false;
const field = f => $(`f-${f}`);

function note(text) { $("formnote").textContent = text; $("formnote").hidden = !text; if (text) $("editor").scrollTop = 0; }
function preview(src) {
  const box = $("preview");
  box.classList.toggle("empty", !src);
  if (!src) return void (box.textContent = "No photo yet");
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
  field("tile").readOnly = Boolean(t);
  $("formtitle").textContent = t ? `Edit tile ${t.tile}` : "Add tile";
  $("remove").hidden = !t || !saved.some(s => s.tile === t.tile);
  preview(t && hasPhoto(t) ? thumb(t) : null);
  note("");
  settle();
  $("editor").showModal();
  $("editor").focus();
  $("editor").scrollTop = 0;
}
function closeForm() {
  if (busy) return;
  if (touched && $("cancel").textContent === "Cancel") { $("cancel").textContent = "Discard changes?"; return; }
  $("editor").close();
}

/* Shrinks a photo to a large and a small JPEG and reads the glaze colour, as the spreadsheet import does. */
async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = await picture(url);
    const scaled = s => {
      const c = document.createElement("canvas");
      c.width = Math.round(im.naturalWidth * s);
      c.height = Math.round(im.naturalHeight * s);
      const g = c.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      return c;
    };
    const jpeg = (c, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("no image")), "image/jpeg", q));
    const w = im.naturalWidth, h = im.naturalHeight;
    const small = scaled(Math.min(1, Math.max(560 / w, 747 / h)));
    const fullSize = await jpeg(scaled(Math.min(1, 2048 / Math.max(w, h))), .86);
    const px = small.getContext("2d").getImageData(small.width * .32, small.height * .24, small.width * .36, small.height * .14).data;
    const middle = c => { const v = []; for (let i = c; i < px.length; i += 4) v.push(px[i]); return v.sort((a, b) => a - b)[v.length >> 1]; };
    const color = "#" + [0, 1, 2].map(c => middle(c).toString(16).padStart(2, "0")).join("");
    return { full: fullSize, thumb: await jpeg(small, .82), color };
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
    preview(previewUrl = URL.createObjectURL(photo.thumb));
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
  rec.color = photo ? photo.color : old?.color ?? null;
  const isNew = !editing;
  if (!await work("Saving", () => Store.save(rec, photo, saved.find(s => s.tile === rec.tile)))) return;
  $("editor").close();
  if (isNew) { openedHere = true; location.hash = `tile-${rec.tile}`; }
}

async function removeTile() {
  const b = $("remove");
  if (!b.textContent.endsWith("?")) { b.textContent = BASE.has(editing.tile) ? "Go back to the spreadsheet version?" : `Delete tile ${editing.tile} for good?`; return; }
  const rec = saved.find(s => s.tile === editing.tile);
  if (await work("Saving", () => Store.remove(rec))) $("editor").close();
}

$("add").addEventListener("click", () => openForm());
$("detail").addEventListener("click", e => { if (e.target.closest(".edit")) openForm(current()); });
$("form").addEventListener("submit", submitForm);
$("form").addEventListener("input", e => { if (e.target.type !== "file") { touched = true; settle(); } });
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
  if (current() && !$("sheet").open) route();
}, () => { $("saved").textContent = "Tiles you added can't be reached right now, so only the spreadsheet tiles may be showing."; });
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
