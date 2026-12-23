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
const VIEWS = ["tiles", "glazes", "layering", "dip"];
const WHOLE = ["layering", "dip"]; // screens that ignore search and filters
const LEVELS = ["Low", "Medium", "High"];

const CLAY_COLOURS = { "Little Loafers (White)": "#e9dfc6", "Hazelnut Brown #211": "#bb9465", "Umbria Brown #266": "#75695d", "Scot's Red Clay": "#a84c31" };
const FAMILIES = Object.keys(window.COLOURS);

const EASE = "cubic-bezier(.32, .72, 0, 1)";

/* iPhone fills the clock area with the page color. While the header is in view that is the header's own color, so the two are one. */
let crown = "", crowned = "";
const stick = () => {
  const top = document.querySelector(".top"), covered = document.querySelector("dialog[open]:not(#menu, .going)");
  const now = covered || top.getBoundingClientRect().bottom <= parseFloat(getComputedStyle(top.firstElementChild).paddingTop) ? "" : crown;
  if (now === crowned) return;
  document.documentElement.style.backgroundColor = crowned = now;
  document.querySelectorAll("meta[name=theme-color]").forEach(m => { m.dataset.plain ??= m.content; m.content = now || m.dataset.plain; });
};
addEventListener("scroll", stick, { passive: true });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => drawTop());

/* Motion. Things arrive by rising and settling, one just after another; things that stay glide to their new place. */
const onScreen = el => { const r = el.getBoundingClientRect(); return r.width && r.bottom > -40 && r.top < innerHeight + 40; };
function arrive(els, from = 0) {
  if (calm.matches) return;
  els.filter(onScreen).slice(0, 24).forEach((el, i) => el.animate(
    [{ opacity: 0, transform: "translateY(18px) scale(.975)" }, { opacity: 1, transform: "none" }],
    { duration: 460, delay: from + Math.min(i, 9) * 32, easing: EASE, fill: "backwards" }));
}
const pieces = view => [...$(`view-${view}`).querySelectorAll({ tiles: ".cell", glazes: ".glaze", layering: "#result > *, .mix > *, #layered, #pairname, #pairmode, #paircolours, #pairs button", dip: "#dipstage, .mix > *" }[view])];
function rearrange(change) {
  const view = state.view;
  if (calm.matches || view !== "tiles") { change(); if (view === "glazes") arrive(pieces(view)); return; }
  const was = new Map(pieces(view).filter(onScreen).map(el => [el, el.getBoundingClientRect()]));
  change();
  const fresh = [];
  for (const el of pieces(view).filter(onScreen)) {
    const a = was.get(el), b = el.getBoundingClientRect();
    if (!a) fresh.push(el);
    else if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) > 1) el.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }], { duration: 420, easing: EASE });
  }
  arrive(fresh, 60);
}
/* A highlight that slides to the chosen button instead of jumping. */
function glide(group) {
  const on = group.querySelector("[aria-current], [aria-pressed=true]");
  let mark = group.querySelector(".glide");
  if (!on || !on.offsetWidth) return;
  const first = !mark;
  if (first) { mark = document.createElement("i"); mark.className = "glide"; group.prepend(mark); }
  if (first) mark.style.transition = "none";
  mark.style.width = `${on.offsetWidth}px`; mark.style.height = `${on.offsetHeight}px`;
  mark.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
  if (first) { mark.offsetWidth; mark.style.transition = ""; }
}
/* New words or a new picture fade in; the old picture fades out beneath it. */
function say(el, html) {
  if (el.said === html) return;
  const first = el.said === undefined;
  el.said = html; el.innerHTML = html;
  if (!first && !calm.matches) [...el.children].forEach((c, i) => c.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 340, delay: i * 40, easing: EASE, fill: "backwards" }));
}
function crossfade(box, ...fresh) {
  const old = box.querySelector(":scope > :is(a, canvas):not(.leaving)");
  if (!old || calm.matches) return box.replaceChildren(...fresh);
  old.classList.add("leaving");
  box.replaceChildren(old, ...fresh);
  old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: "ease", fill: "forwards" }).finished.then(() => old.remove(), () => old.remove());
  fresh[0].animate([{ opacity: 0, transform: "scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 460, easing: EASE });
}
const state = { view: "tiles", q: "", colour: "", clay: "", runs: "", layers: "", sort: "tile", fav: false, mix: null, dip: null };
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
/* On Dip and Layering the header takes the color of the picture below it. On Tiles it takes a chosen color. Otherwise it is part of the page. */
function drawTop() {
  const top = document.querySelector(".top"), v = state.view;
  top.style.cssText = v === "dip" ? $("dipper").style.cssText : v === "layering" ? $("mixer").style.cssText : v === "tiles" && state.colour ? fieldOf(PAINT[state.colour]) : "";
  top.dataset.tint = !top.style.cssText ? "" : WHOLE.includes(v) ? v : "color";
  crown = "";
  if (top.dataset.tint) { // read the color it is heading for, not one half way through its change
    const probe = top.cloneNode();
    probe.style.cssText += ";position:fixed;visibility:hidden;transition:none";
    document.body.append(probe);
    crown = getComputedStyle(probe).backgroundColor;
    probe.remove();
  }
  stick();
}
function drawWall() {
  if (walled === state.colour) return;
  const first = walled === null;
  walled = state.colour;
  const pick = walled ? tiles.filter(t => hasPhoto(t) && isCut(t) && coloursOf(t).includes(walled)) : [102, 34, 3, 40, 45, 28, 109].map(n => byTile.get(n)).filter(t => t && hasPhoto(t) && isCut(t));
  $("wall").innerHTML = pick.slice(0, 7).map(t => `<a href="#tile-${esc(t.tile)}"><img src="${esc(thumb(t))}" alt="${esc(nameOf(t))}, tile ${esc(t.tile)}" width="560" height="700"></a>`).join("");
  if (!calm.matches) [...$("wall").children].forEach((a, i) => a.firstChild.animate([{ transform: "translateY(22%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 620, delay: (first ? 80 : 0) + i * 45, easing: EASE, fill: "backwards" }));
}

const card = t => `<div class="cell"><a class="card" href="#tile-${esc(t.tile)}">${plate(t)}
  <span class="text"><b>${esc(nameOf(t))}</b>
  ${t.top ? `<span>Top: ${esc(t.top)}</span>` : ""}
  ${clayLine(t)}
  <span class="foot">Tile ${esc(t.tile)}${t.runs ? `, ${key(t.runs)} movement` : ""}</span></span></a><button class="heart" type="button" data-heart="${esc(t.tile)}">${HEART}</button></div>`;
const HEART = document.querySelector("#heart").innerHTML;

const wordsOf = q => key(q).split(/\s+/).filter(Boolean);
function matches(t, words) {
  const text = key([t.clay, t.bottom, t.top, t.runs, t.notes, t.cone].filter(Boolean).join(" "));
  return words.every(w => /^#?\d+$/.test(w) && w.replace("#", "") === String(t.tile) || text.includes(w));
}

function filtered() {
  const words = wordsOf(state.q);
  const out = tiles.filter(t => {
    if (state.fav && !favourites.has(t.tile)) return false;
    if (state.colour && !coloursOf(t).includes(state.colour)) return false;
    if (state.clay && t.clay !== state.clay) return false;
    if (state.runs && (state.runs === "none" ? t.runs : t.runs !== state.runs)) return false;
    if (state.layers && (state.layers === "layered") !== Boolean(t.top)) return false;
    return matches(t, words);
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

/* Each view keeps its own elements and scroll position. */
const drawn = {}, places = {};
function drawView(list, sets) {
  if (drawn[state.view]) return;
  drawn[state.view] = true;
  if (state.view === "tiles") $("view-tiles").replaceChildren(...list.map(t => keep("card", t, card(t))));
  if (state.view === "glazes") $("view-glazes").replaceChildren(...sets.map(drawGroup));
  if (state.view === "layering") drawLayering();
  if (state.view === "dip") drawDip();
  drawHearts();
}
const refresh = () => rearrange(() => { for (const v of VIEWS) drawn[v] = false; render(); });

function showView(view) {
  places[state.view] = scrollY;
  const fresh = !drawn[view];
  state.view = view;
  render();
  scrollTo({ top: fresh ? 0 : places[view] || 0, behavior: "instant" });
  stick();
  arrive(pieces(view));
  if (view === "dip" && dipScene && !dipScene.done) startDip(); // it was left part way
}

function render() {
  document.body.dataset.view = state.view;
  drawWall();
  const list = filtered();
  const sets = state.view === "glazes" ? groups(list) : null;
  shown = WHOLE.includes(state.view) ? tiles : sets ? sets.flat() : list;
  for (const v of VIEWS) $(`view-${v}`).hidden = v !== state.view || (!list.length && !WHOLE.includes(v));
  drawView(list, sets);
  drawTop();
  const narrowed = state.q.trim() || state.colour || state.clay || state.runs || state.layers || state.fav;
  const n = list.length;
  const named = sets ? sets.filter(g => g[0].bottom).length : 0;
  const none = !n && !WHOLE.includes(state.view), hearts = state.fav && !favourites.size;
  $("count").innerHTML = none ? "" : (named ? `${named} ${named === 1 ? "glaze" : "glazes"}` : `${n} ${n === 1 ? "tile" : "tiles"}`)
    + (narrowed ? `<button type="button" id="clear">Clear</button>` : "");
  $("empty").hidden = !none;
  document.querySelector(".summary").hidden = none;
  $("empty").querySelector("path").setAttribute("d", state.fav ? document.querySelector("#fav path").getAttribute("d") : document.querySelector(".search path").getAttribute("d"));
  $("empty").querySelector("h2").textContent = hearts ? "No favorites yet" : "Nothing matches";
  $("empty").querySelector("p").textContent = hearts ? "Tap the heart on any tile to keep it here." : "Try a different word, or fewer filters.";
  document.querySelectorAll("nav a").forEach(a => a.hash.slice(1) === state.view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  glide(document.querySelector("nav"));
  document.querySelectorAll("#colours button").forEach(b => b.setAttribute("aria-pressed", b.value === state.colour));
  drawFilters();
  $("fav").setAttribute("aria-pressed", state.fav);
  $("fav").classList.toggle("on", state.fav);
}

const syncFields = () => { $("q").value = state.q; };

/* The filter panel. Each choice has a small picture: the clay's color, or how far the glaze moves. */
const clayDot = c => `<i class="dot" style="background:${CLAY_COLOURS[c] || "transparent"}"></i>`;
const moveDots = n => `<span class="meter" aria-hidden="true">${LEVELS.map((_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>`;
const FILTERS = {
  clay: { title: "Clay", choices: () => CLAYS.map(c => [c, c.replace(/ ([(#]|Brown|Clay).*/, ""), clayDot(c)]) },
  runs: { title: "Movement", choices: () => [...LEVELS.map(l => [l, l, ""]), ["none", "Unknown", ""]] },
  layers: { title: "Layers", choices: () => [["single", "Single glaze", ""], ["layered", "With a top glaze", ""]] },
  sort: { title: "Sort by", choices: () => [["tile", "Number", ""], ["name", "Name", ""], ["colour", "Color", ""]] },
};
const chevron = '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';
const NARROWING = ["clay", "runs", "layers"];
function drawFilters() {
  const on = NARROWING.filter(id => state[id]).length;
  $("filtered").textContent = on || "";
  $("filter").classList.toggle("on", on > 0);
  $("filter").setAttribute("aria-label", on ? `Filter and sort, ${on} on` : "Filter and sort");
  if ($("menu").open) drawMenu();
}

const roomy = matchMedia("(min-width: 700px)");
let menuHtml = "";
function drawMenu() {
  const html = Object.entries(FILTERS).map(([id, f]) => `<h3 id="by-${id}">${f.title}</h3><div class="choices" role="group" aria-labelledby="by-${id}">${f.choices().map(([v, name, mark]) => `<button type="button" data-by="${id}" value="${esc(v)}">${mark}${esc(name)}</button>`).join("")}</div>`).join("");
  if (html !== menuHtml) $("options").innerHTML = menuHtml = html;
  for (const b of $("options").querySelectorAll("button")) {
    const id = b.dataset.by, was = state[id], on = b.value === was;
    state[id] = b.value;
    b.disabled = id !== "sort" && !on && !filtered().length; // it would leave nothing to show
    state[id] = was;
    b.setAttribute("aria-pressed", on);
  }
  const n = filtered().length;
  $("apply").textContent = n ? `Show ${n} ${n === 1 ? "tile" : "tiles"}` : "No tiles match";
  $("reset").hidden = !NARROWING.some(id => state[id]) && state.sort === "tile";
}
function openMenu() {
  const menu = $("menu"), at = $("filter").getBoundingClientRect();
  drawMenu();
  menu.style.cssText = roomy.matches ? `top:${at.bottom + 8}px;max-height:${Math.max(260, innerHeight - at.bottom - 20)}px;left:${Math.max(12, at.right - 380)}px` : "";
  slideIn(menu);
}
function closeMenu() { if ($("menu").open) slideOut($("menu")); }

/* Tile pages: a row of full-width pages that scrolls sideways natively, so it follows the finger. */
const deck = $("detail");
let pages = [], now = -1, sheetOpen = false, deckWidth = 0, settle1;
const nowTile = () => pages[now];

function tileHTML(t) {
  const same = t.bottom ? tiles.filter(o => o !== t && key(o.bottom) === key(t.bottom) && key(o.top) === key(t.top)) : [];
  const guesses = t.bottom && !t.top ? PRE.clays.filter(c => c !== t.clay && !same.some(o => o.clay === c) && madeFor(key(t.bottom), c)) : [];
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
    ${same.length || guesses.length ? `<h3>Same glaze on other clays</h3><div class="set">${same.map(o => `<a href="#tile-${esc(o.tile)}" data-swap>${plate(o)}<p>${esc(o.clay)}</p></a>`).join("")}${guesses.map(c => `<button type="button" data-guess="${esc(key(t.bottom))}" value="${esc(c)}"><span class="plate" style="${fieldOf(t.color)}"><img src="${madeFor(key(t.bottom), c).src}" alt="AI-made preview on ${esc(c)}" decoding="async"></span><p>${esc(c)}<small>AI-made preview</small></p></button>`).join("")}</div>` : ""}</div></div>`;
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
  drawHearts();
  $("versus").hidden = !hasPhoto(pages[i]);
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
  // A tile opened from Layering or Dip stands alone, so swiping goes back there and not to another tile.
  pages = WHOLE.includes(state.view) ? [t] : shown.includes(t) ? shown : tiles;
  document.querySelector(".pager").hidden = pages.length < 2;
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
    if (!sheetOpen || duel || location.hash !== routed) return;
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
const MOVES = { sheet: "translateX(100%)", editor: "translateY(100%)", menu: "translateY(100%)", duel: "translateY(100%)", picker: "translateY(100%)" };
const away = el => el.id === "menu" && roomy.matches ? { opacity: 0, transform: "translateY(-8px) scale(.97)" } : { opacity: 1, transform: MOVES[el.id] };
const HOME = { opacity: 1, transform: "none" };
function slideIn(el) {
  el.getAnimations().forEach(a => a.cancel());
  el.style.transform = "";
  if (!el.open) el.showModal();
  stick();
  el.focus();
  el.classList.remove("going");
  if (!calm.matches) el.animate([away(el), HOME], { duration: el.id === "menu" ? 340 : 440, easing: EASE });
}
function slideOut(el) {
  const from = el.style.transform ? { opacity: 1, transform: el.style.transform } : HOME; // a swipe may have moved it already
  el.style.transform = "";
  if (calm.matches) { el.close(); return stick(); }
  el.classList.add("going");
  stick();
  const a = el.animate([from, away(el)], { duration: el.id === "menu" ? 240 : 320, easing: EASE, fill: "forwards" });
  a.finished.then(() => { el.close(); a.cancel(); }, () => {});
}

function closeTile() {
  if (openedHere) return history.back();
  location.replace(`#${state.view}`);
}

/* Swipe right to go back: from the left edge on any tile, or from anywhere when there is no tile before this one. */
{
  const sheet = $("sheet");
  let drag = null;
  sheet.addEventListener("touchstart", e => {
    const p = e.touches[0], row = e.target.closest(".set");
    drag = null;
    if (e.touches.length > 1 || !sheetOpen || deck.classList.contains("locked") || e.target.closest(".pager")) return;
    if (p.clientX > 30 && (now > 0 || row?.scrollLeft > 0)) return;
    drag = { x: p.clientX, y: p.clientY, on: false, last: p.clientX, at: e.timeStamp, speed: 0 };
  }, { passive: true });
  sheet.addEventListener("touchmove", e => {
    if (!drag) return;
    const p = e.touches[0], dx = p.clientX - drag.x, dy = p.clientY - drag.y;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 4) return;
      if (e.touches.length > 1 || dx <= Math.abs(dy) || !e.cancelable) { drag = null; return; }
      drag.on = true;
    }
    e.preventDefault();
    if (e.timeStamp > drag.at) drag.speed = (p.clientX - drag.last) / (e.timeStamp - drag.at);
    drag.last = p.clientX; drag.at = e.timeStamp;
    sheet.style.transform = `translateX(${Math.max(0, dx)}px)`;
  }, { passive: false });
  const drop = e => {
    if (!drag?.on) { drag = null; return; }
    const dx = Math.max(0, drag.last - drag.x), quick = e.timeStamp - drag.at < 80 && drag.speed > .4;
    drag = null;
    if (e.type === "touchend" && (dx > innerWidth * .3 || quick)) return closeTile();
    const from = sheet.style.transform;
    sheet.style.transform = "";
    if (!calm.matches) sheet.animate([{ transform: from }, { transform: "none" }], { duration: 260, easing: EASE });
  };
  sheet.addEventListener("touchend", drop);
  sheet.addEventListener("touchcancel", drop);
}

let routed = location.hash; // the address last acted on; if it differs, a tap is still on its way and must not be overwritten
function route() {
  routed = location.hash;
  const pair = location.hash.match(/^#compare-(\d+)-(\d+)$/)?.slice(1).map(n => byTile.get(Number(n)));
  if (pair?.every(t => t && hasPhoto(t))) return openDuel(pair);
  if (duel) { duel = null; slideOut($("duel")); }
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

/* Left and right: two rows of pieces that swipe on their own, with the details lined up below. */
let duel = null, able = [], duelHere = false, picking = null, settle2;
const sides = [$("side-0"), $("side-1")];
const hashOf = pair => `#compare-${pair[0].tile}-${pair[1].tile}`;
function startDuel(t) {
  const list = tiles.filter(hasPhoto), after = [...list.slice(list.indexOf(t) + 1), ...list];
  // Start with a different glaze, on the same clay if there is one, so only the glaze changes.
  const others = after.filter(o => o !== t && key(o.bottom) !== key(t.bottom));
  duelHere = true;
  location.hash = hashOf([t, others.find(o => o.clay === t.clay) || others[0] || t]);
}

function fillSide(n) {
  const at = able.indexOf(duel[n]);
  [...sides[n].children].forEach((el, i) => {
    const near = Math.abs(i - at) <= 2;
    if (near && !el.firstChild) {
      const t = able[i];
      el.classList.toggle("whole", !isCut(t));
      el.innerHTML = `<img class="low" src="${esc(thumb(t))}" alt="Tile ${esc(t.tile)}, ${esc(nameOf(t))} on ${esc(t.clay)}">`;
    } else if (!near && el.firstChild) el.replaceChildren();
    if (i === at && !el.querySelector(".high")) {
      const high = Object.assign(new Image(), { className: "high", alt: "", src: full(able[i]) });
      el.append(high);
      high.decode().then(() => high.classList.add("ready"), () => high.remove());
    }
  });
}

function drawDuel() {
  duel.forEach((t, n) => {
    fillSide(n);
    $(`half-${n}`).style.cssText = fieldOf(t.color);
    $(`who-${n}`).innerHTML = `<b>${esc(nameOf(t))}</b>${chevron}`;
    $(`who-${n}`).setAttribute("aria-label", `${nameOf(t)}, tile ${t.tile}. Change the ${n ? "right" : "left"} tile`);
  });
  const show = (v, label) => v == null ? "Not recorded" : (label === "Clay Body" ? clayDot(v) : "") + `<span>${esc(v)}</span>` + (label === "Runs/Movement" && LEVELS.includes(v) ? moveDots(LEVELS.indexOf(v) + 1) : "");
  $("facts").innerHTML = COLUMNS.map(([label, get]) => {
    const [a, b] = duel.map(get), none = v => v == null ? " none" : "";
    return `<div class="${a === b ? "same" : ""}"><dd class="a${none(a)}">${show(a, label)}</dd><dt>${esc(label)}</dt><dd class="b${none(b)}">${show(b, label)}</dd></div>`;
  }).join("");
}

// Half of an odd screen width is not a whole number, so measure it exactly.
const wide = s => s.getBoundingClientRect().width;
function placeSides() {
  sides.forEach((s, n) => s.scrollTo({ left: able.indexOf(duel[n]) * wide(s), behavior: "instant" }));
}
function buildDuel(pair) {
  able = tiles.filter(hasPhoto);
  duel = pair;
  $("duel").classList.remove("close-up");
  for (const s of sides) s.replaceChildren(...able.map(() => Object.assign(document.createElement("div"), { className: "slide" })));
  drawDuel();
  placeSides();
}
function openDuel(pair) {
  if (duel && duel.every((t, n) => t === pair[n])) return;
  if (!duel) slideIn($("duel"));
  else if (!calm.matches) sides.forEach(s => s.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" }));
  buildDuel(pair);
}
sides.forEach((s, n) => {
  let width = 0;
  s.addEventListener("scroll", () => {
    if (!duel || wide(s) !== width) return;
    const t = able[Math.max(0, Math.min(able.length - 1, Math.round(s.scrollLeft / width)))];
    if (t === duel[n]) return;
    duel[n] = t;
    drawDuel();
    clearTimeout(settle2);
    settle2 = setTimeout(() => { if (duel && location.hash === routed) location.replace(hashOf(duel)); }, 220);
  }, { passive: true });
  new ResizeObserver(() => { width = wide(s); if (duel && width) placeSides(); }).observe(s);
  s.addEventListener("click", e => {
    const r = s.getBoundingClientRect(), on = $("duel").classList.toggle("close-up");
    if (on) $("duel").style.setProperty("--at", `${(e.clientX - r.left) / r.width * 100}% ${(e.clientY - r.top) / r.height * 100}%`);
  });
  $(`who-${n}`).addEventListener("click", () => openPicker({
    title: n ? "Right tile" : "Left tile", list: able, chosen: duel[n], line: clayLine,
    choose: t => {
      const pair = [...duel];
      pair[n] = t;
      clearTimeout(settle2);
      location.replace(hashOf(pair));
    },
  }));
});
$("versus").addEventListener("click", () => startDuel(nowTile()));
$("sidebyside").addEventListener("click", () => startDuel(shown.find(hasPhoto) || tiles.find(hasPhoto)));
$("swap").addEventListener("click", () => { clearTimeout(settle2); location.replace(hashOf([duel[1], duel[0]])); });
const leaveDuel = () => { clearTimeout(settle2); duelHere ? history.back() : location.replace("#glazes"); duelHere = false; };
$("unduel").addEventListener("click", leaveDuel);
$("duel").addEventListener("cancel", e => { if (e.target === $("duel")) { e.preventDefault(); leaveDuel(); } });

function openPicker(how) {
  picking = how;
  $("pickname").textContent = how.title;
  $("pickq").value = "";
  drawPicks();
  slideIn($("picker"));
  $("picks").scrollTop = 0;
}
function drawPicks() {
  const words = wordsOf($("pickq").value), found = picking.list.filter(t => matches(t, words));
  $("picks").innerHTML = found.length ? `<div class="set">${found.map(t => `<button type="button" value="${picking.list.indexOf(t)}" aria-pressed="${t === picking.chosen || Boolean(t.none && !picking.chosen)}">${t.none ? `<span class="plate empty">None</span>` : plate(t)}<b>${esc(nameOf(t))}</b><small>${picking.line(t)}</small></button>`).join("")}</div>` : "<p>No tiles match that search.</p>";
}
$("pickq").addEventListener("input", drawPicks);
$("unpick").addEventListener("click", () => slideOut($("picker")));
$("picker").addEventListener("cancel", e => { if (e.target === $("picker")) { e.preventDefault(); slideOut($("picker")); } });
$("picks").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  picking.choose(picking.list[Number(b.value)]);
  slideOut($("picker"));
});

/* Favourites */
const favourites = new Set();
function drawHearts() {
  const set = (b, tile) => { b.setAttribute("aria-pressed", favourites.has(tile)); b.setAttribute("aria-label", `Favorite tile ${tile}`); };
  for (const { el } of kept.values()) { const b = el.querySelector("[data-heart]"); if (b) set(b, Number(b.dataset.heart)); }
  if (nowTile()) set($("heart"), nowTile().tile);
}
let toastEnd;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidePopover?.(); $("toast").showPopover?.();
  clearTimeout(toastEnd);
  toastEnd = setTimeout(() => $("toast").hidePopover?.(), 3500);
}
const waiting = new Map();
async function toggleHeart(tile, b) {
  const on = !favourites.has(tile);
  on ? favourites.add(tile) : favourites.delete(tile);
  drawHearts();
  if (state.fav) refresh();
  if (on && !calm.matches) b.firstElementChild.animate([{ transform: "scale(.6)" }, { transform: "scale(1.25)" }, { transform: "none" }], { duration: 320, easing: "ease-out" });
  // One save at a time for each tile, so quick taps end in the right state.
  const job = (waiting.get(tile) || Promise.resolve()).then(() => Store.favourite(tile, on));
  waiting.set(tile, job.catch(() => {}));
  try { await job; } catch (err) {
    on ? favourites.delete(tile) : favourites.add(tile);
    refresh(); drawHearts();
    toast(err.friendly ? err.message : "That favorite didn't save. Check your connection and try again.");
  }
}
$("list").addEventListener("click", e => { const b = e.target.closest("[data-heart]"); if (b) toggleHeart(Number(b.dataset.heart), b); });
$("heart").addEventListener("click", e => toggleHeart(nowTile().tile, e.currentTarget));
$("fav").addEventListener("click", () => { state.fav = !state.fav; refresh(); });

/* Layering: a top glaze, a glaze underneath and a clay. Shows the real tile, or a marked preview. */
const PRE = window.PREVIEWS;
let glazes = new Map(), layered = [];
function readLayers() {
  const alone = tiles.filter(t => t.bottom && !t.top), plain = s => key(s).replace(/[^a-z0-9]+/g, " ").trim();
  glazes = new Map();
  for (const t of [...alone.filter(hasPhoto), ...alone]) if (!glazes.has(key(t.bottom))) glazes.set(key(t.bottom), t);
  // The spreadsheet shortens some names, such as "Pink Gloss" for "Mayco Pink Gloss".
  const find = name => {
    if (glazes.has(key(name))) return key(name);
    const p = plain(name), near = [...glazes.keys()].filter(g => plain(g).endsWith(` ${p}`) || p.startsWith(`${plain(g)} `));
    if (near.length === 1) return near[0];
    glazes.set(key(name), { bottom: name });
    return key(name);
  };
  layered = tiles.filter(t => t.bottom && t.top).flatMap(t => {
    const [under, over] = window.LAYERED[key(t.bottom)] || [t.bottom, [t.top]];
    return over.map(o => ({ t, under: find(under), over: find(o) }));
  });
  const rank = g => colourRank.get(glazes.get(g).tile) ?? 9999;
  glazes = new Map([...glazes].sort(([a], [b]) => rank(a) - rank(b)));
}
const glazeName = g => glazes.get(g)?.bottom || "";
const single = (g, clay) => tiles.find(t => !t.top && key(t.bottom) === g && t.clay === clay && hasPhoto(t));
const madeFor = (g, clay) => {
  const id = `${tiles.find(t => !t.top && key(t.bottom) === g && t.clay === PRE.clays[0])?.tile}-${PRE.clays.indexOf(clay)}`;
  return PRE.made.includes(id) ? { src: `photos/sim/ai-${id}.webp`, edge: PRE.edges[PRE.shapes[PRE.clays.indexOf(clay)]] } : null;
};
const EDGE = { x: [.15, .85], y: [.52, .52], box: [.12, .08, .88, .92] };
const edgeOf = t => BASE.get(t.tile)?.photo === t.photo && !t.thumbUrl && PRE.edges[t.tile] || EDGE;

function setMix(change, show) {
  Object.assign(state.mix, change);
  drawMix();
  if (show) $("mixer").scrollIntoView({ block: "start", behavior: calm.matches ? "instant" : "smooth" });
}
const stamp = (text, real) => Object.assign(document.createElement("span"), { className: `stamp${real ? " real" : ""}`, textContent: text });

/* Paints the top glaze, taken from its own tile, over the upper part of the lower glaze. */
function paintLayer(canvas, base, be, top, te, share = .6, scale = 1) {
  const w = 640, h = 800, sheet = c => { c.width = Math.round(w * scale); c.height = Math.round(h * scale); const x = c.getContext("2d"); x.scale(scale, scale); return x; };
  const L = document.createElement("canvas"), M = document.createElement("canvas"), g = sheet(canvas), l = sheet(L), m = sheet(M);
  const [x0, y0, x1, y1] = be.box.map((v, i) => v * (i % 2 ? h : w)), low = Math.min(...be.y) * h, cut = y0 + (low - y0) * share;
  const W = top.naturalWidth, H = top.naturalHeight, inset = (te.box[2] - te.box[0]) * .14;
  const sx = (te.box[0] + inset) * W, sy = (te.box[1] + .045) * H, sw = (te.box[2] - te.box[0] - inset * 2) * W, sh = (Math.min(...te.y) - .02) * H - sy;
  g.drawImage(base, 0, 0, w, h);
  const wide = x1 - x0 + 12, tall = cut - y0 + 50;
  if (te.hole) {
    // Tiles with a hanging hole: use the clean part beside it, mirrored to fill the width.
    const bw = (te.box[2] - te.box[0]) * W, px = te.box[0] * W + bw * .68, pw = bw * .22;
    l.drawImage(top, px, sy, pw, sh, x0 - 6 + wide / 2, y0 - 6, wide / 2, tall);
    l.save(); l.translate(x0 - 6 + wide / 2 + 1, 0); l.scale(-1, 1);
    l.drawImage(top, px, sy, pw, sh, 0, y0 - 6, wide / 2 + 1, tall); l.restore();
  } else l.drawImage(top, sx, sy, sw, sh, x0 - 6, y0 - 6, wide, tall);
  l.globalCompositeOperation = "soft-light"; l.globalAlpha = .6; l.drawImage(base, 0, 0, w, h);
  l.globalCompositeOperation = "source-over"; l.globalAlpha = .2; l.drawImage(base, 0, 0, w, h);
  l.globalAlpha = 1;
  // A soft, uneven lower edge, as if the top glaze had run a little.
  m.shadowColor = "#000"; m.shadowBlur = 16 * scale; m.shadowOffsetY = h * 2 * scale;
  m.beginPath(); m.moveTo(-40, -h * 2 - 40); m.lineTo(w + 40, -h * 2 - 40);
  for (let x = w + 40; x >= -40; x -= 8) m.lineTo(x, cut - h * 2 + Math.sin(x / 47 + W) * 7 + Math.sin(x / 19 + 2) * 4 + Math.sin(x / 101) * 9);
  m.fill();
  l.globalCompositeOperation = "destination-in"; l.drawImage(M, 0, 0, w, h);
  for (let i = 0; i < 3; i++) l.drawImage(base, 0, 0, w, h);
  g.drawImage(L, 0, 0, w, h);
}

// Clay changes a glaze's colour, so both glazes come from this clay: a real tile, or a preview made for it.
const look = (g, clay) => {
  const t = single(g, clay);
  return t && isCut(t) ? { src: full(t), small: thumb(t), edge: edgeOf(t) } : madeFor(g, clay);
};
const clayButtons = (clay, brief) => PRE.clays.map(c => `<button type="button" value="${esc(c)}" aria-pressed="${c === clay}" aria-label="${esc(c)}">${clayDot(c)}<span>${esc(c.replace(brief ? / ([(#]|Brown|Clay).*/ : / [(#].*/, ""))}</span></button>`).join("");
const drawClays = (box, clay, brief) => {
  if (!box.children.length) box.innerHTML = clayButtons(clay, brief);
  else for (const b of box.children) b.setAttribute("aria-pressed", b.value === clay);
};
let mixing = 0;
async function drawMix() {
  const { under, over, clay } = state.mix, turn = ++mixing, lower = glazes.get(under), upper = glazes.get(over);
  $("mixer").style.cssText = fieldOf((upper || lower).color);
  drawTop();
  const small = g => { const l = g && look(g, clay); return l && `<span class="plate"><img class="in" src="${esc(l.small || l.src)}" alt=""></span>`; };
  const layer = (label, t, none) => `${t && hasPhoto(t) ? small(key(t.bottom)) || plate(t) : `<span class="plate empty"></span>`}<span><small>${label}</small><b>${esc(t?.bottom || none)}</b></span>${chevron}`;
  $("mix-over").innerHTML = layer("On top", upper, "No top glaze");
  $("mix-under").innerHTML = layer("Underneath", lower, "");
  drawClays($("mix-clay"), clay);
  drawPairs();

  const real = over ? layered.find(p => p.under === under && p.over === over && p.t.clay === clay)?.t : single(under, clay);
  const name = `${over ? `${glazeName(over)} over ` : ""}${glazeName(under)} on ${clay}`, box = $("result");
  const extra = over ? `<button type="button" data-act="flip">Swap layers</button>` : "";
  if (real) {
    say($("verdict"), `<p>You have tested this. It is tile ${esc(real.tile)}.</p><a class="main" href="#tile-${esc(real.tile)}">Open tile ${esc(real.tile)}</a>${extra}`);
    if (!hasPhoto(real)) return void (box.innerHTML = "<p>No photo yet</p>");
    const link = document.createElement("a"), img = await picture(full(real)).catch(() => null);
    if (turn !== mixing) return;
    if (!img) return void (box.innerHTML = "<p>That photo couldn't load. Check your connection.</p>");
    link.href = `#tile-${real.tile}`;
    link.className = isCut(real) ? "" : "whole";
    img.alt = name;
    link.append(img);
    return crossfade(box, link, stamp("Your real tile", true));
  }
  const usable = t => t && hasPhoto(t);
  const cover = over && (look(over, clay) || usable(upper) && { src: full(upper), edge: edgeOf(upper), rough: true });
  const base = look(under, clay) || usable(lower), can = base && (!over || cover);
  say($("verdict"), `<p>${can ? `Not tested yet. This is an AI estimate from your photos${look(under, clay) && !cover?.rough ? `, with the colors adjusted for ${esc(clay)}` : ". One of these glazes hasn't been measured on this clay, so its color may shift"}. Real firings can look very different.` : "You haven't tested this yet, and there isn't enough to go on for a preview."}</p><button class="main" type="button" data-act="add">Add this test</button>${extra}`);
  if (!can) return void (box.innerHTML = "<p>No preview for this one</p>");
  try {
    const [b, t] = await Promise.all([dipLook(under, clay), cover && picture(cover.src)]);
    if (turn !== mixing) return;
    const c = document.createElement("canvas");
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", `AI-made preview of ${name}`);
    if (cover) paintLayer(c, b.after, b.edge, t, cover.edge);
    else { c.width = 640; c.height = 800; c.getContext("2d").drawImage(b.after, 0, 0, 640, 800); }
    crossfade(box, c, stamp("AI-made preview"));
  } catch { if (turn === mixing) box.innerHTML = "<p>That preview couldn't load. Check your connection.</p>"; }
}

const order = () => [...glazes.keys()];

/* Every pairing for the chosen glaze, as pictures. Each is painted when it scrolls into view. */
let pairing = { mode: "over", colour: "", drawn: "" };
const small = new Map();
const smallPicture = src => small.get(src) || small.set(src, picture(src)).get(src);
const pairOf = g => pairing.mode === "over" ? { under: state.mix.under, over: g } : { under: g, over: state.mix.over || state.mix.under };
async function paintPair(spot) {
  const { under, over } = pairOf(spot.closest("button").value), clay = state.mix.clay;
  const top = look(over, clay) || { src: thumb(glazes.get(over)), edge: edgeOf(glazes.get(over)) };
  try {
    const [b, t] = await Promise.all([dipLook(under, clay, true), smallPicture(top.small || top.src)]);
    const c = document.createElement("canvas");
    paintLayer(c, b.after, b.edge, t, top.edge, .6, .42);
    if (spot.isConnected) spot.replaceChildren(c);
  } catch { /* the name still shows */ }
}
const painter = new IntersectionObserver(seen => {
  for (const s of seen) if (s.isIntersecting) { painter.unobserve(s.target); paintPair(s.target); }
}, { rootMargin: "300px" });
function drawPairs() {
  const { under, over, clay } = state.mix, base = pairing.mode === "over" ? under : over || under;
  document.querySelectorAll("#pairs button").forEach(b => b.setAttribute("aria-pressed", b.value === (pairing.mode === "over" ? over : under)));
  const now = [pairing.mode, pairing.colour, base, clay].join("|");
  if (pairing.drawn === now) return;
  pairing.drawn = now;
  painter.disconnect();
  $("pairname").textContent = `Try ${glazeName(base)} with other glazes`;
  document.querySelectorAll("#pairmode button").forEach(b => b.setAttribute("aria-pressed", b.value === pairing.mode));
  requestAnimationFrame(() => glide($("pairmode")));
  $("paircolours").innerHTML = ["", ...FAMILIES].map(f => `<button type="button" value="${f}" aria-pressed="${f === pairing.colour}">${f ? `<i class="dot" style="background:${PAINT[f]}"></i>` : ""}${f || "All"}</button>`).join("");
  const hit = g => layered.find(p => { const q = pairOf(g); return p.under === q.under && p.over === q.over && hasPhoto(p.t); })?.t;
  const list = order().filter(g => g !== base && hasPhoto(glazes.get(g)) && (!pairing.colour || coloursOf(glazes.get(g)).includes(pairing.colour)))
    .sort((a, b) => Boolean(hit(b)) - Boolean(hit(a)));
  $("pairs").innerHTML = list.map(g => {
    const t = hit(g);
    return `<button type="button" value="${esc(g)}" aria-pressed="${g === (pairing.mode === "over" ? over : under)}">${t ? plate(t) : `<span class="plate" data-paint style="${fieldOf(glazes.get(pairOf(g).over).color)}"></span>`}<b>${esc(glazeName(g))}</b><small>${t ? "Your real tile" : "AI-made preview"}</small></button>`;
  }).join("") || "<p>No glazes in this color.</p>";
  document.querySelectorAll("#pairs [data-paint]").forEach(s => painter.observe(s));
  arrive([...$("pairs").children]);
}
function drawLayering() {
  readLayers();
  const all = order(), mix = state.mix;
  if (!mix || !glazes.has(mix.under) || (mix.over && !glazes.has(mix.over))) {
    const first = layered.find(p => hasPhoto(p.t) && p.under !== p.over);
    state.mix = first ? { under: first.under, over: first.over, clay: first.t.clay } : { under: all[0], over: "", clay: PRE.clays[0] };
  }
  const tested = [...new Set(layered.map(p => p.t))];
  $("layered").innerHTML = tested.length ? `<h2>Layers you have tested</h2><div class="set">${tested.map(t => `<a href="#tile-${esc(t.tile)}">${plate(t)}<b>${esc(t.top)}</b><p>over ${esc(t.bottom)}</p></a>`).join("")}</div>` : "";
  pairing.drawn = "";
  drawMix();
}
$("pairs").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  const pair = pairOf(b.value), hit = layered.find(p => p.under === pair.under && p.over === pair.over && hasPhoto(p.t));
  setMix({ ...pair, ...(hit ? { clay: hit.t.clay } : {}) }, true);
});
$("pairmode").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { pairing.mode = b.value; drawPairs(); } });
$("paircolours").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { pairing.colour = b.value; drawPairs(); } });
$("mix-clay").addEventListener("click", e => { const b = e.target.closest("button"); if (b) setMix({ clay: b.value }); });
const pickGlaze = over => {
  const list = order().map(g => glazes.get(g)).filter(t => !over || key(t.bottom) !== state.mix.under);
  openPicker({
    title: over ? "Glaze on top" : "Glaze underneath", list: over ? [{ none: true, bottom: "No top glaze" }, ...list] : list,
    chosen: over ? glazes.get(state.mix.over) : glazes.get(state.mix.under), line: () => "",
    choose: t => setMix(over ? { over: t.none ? "" : key(t.bottom) } : { under: key(t.bottom), over: state.mix.over === key(t.bottom) ? "" : state.mix.over }),
  });
};
$("mix-over").addEventListener("click", () => pickGlaze(true));
$("mix-under").addEventListener("click", () => pickGlaze(false));
$("verdict").addEventListener("click", e => {
  const act = e.target.closest("[data-act]")?.dataset.act, { under, over, clay } = state.mix;
  if (act === "flip") setMix({ under: over, over: under });
  if (act === "add") openForm(null, { bottom: glazeName(under), top: glazeName(over), clay });
});
document.addEventListener("click", e => {
  const b = e.target.closest("[data-guess]");
  if (!b) return;
  readLayers();
  state.mix = { under: b.dataset.guess, over: "", clay: b.value };
  drawn.layering = false;
  if (state.view === "layering") refresh();
  location.hash = "layering";
  scrollTo(0, 0);
});

/* Dip: a bare tile is lowered into a bucket of the glaze and lifted out coated.
   The studio, bucket and ripples are 3D renders made by scripts/dip_scene.py; the tile is the real photo. */
const dipCanvas = $("dipcanvas"), SHAPE = { ...PRE.shapes, 0: 4 };
let dipping = 0, dipScene = null;

function drawDip() {
  readLayers();
  if (!state.dip || !hasPhoto(glazes.get(state.dip.glaze) || {})) state.dip = { glaze: key((byTile.get(3) || tiles.find(hasPhoto)).bottom), clay: PRE.clays[0] };
  startDip();
}

// Every glaze in one row to swipe through, with the chosen one kept in the middle.
const dippable = () => order().map(g => glazes.get(g)).filter(t => t.tile && hasPhoto(t));
let strip = "";
function drawStrip(glaze) {
  const box = $("dip-strip"), html = dippable().map(t => `<button type="button" value="${esc(key(t.bottom))}">${plate(t)}<span>${esc(t.bottom)}</span></button>`).join(""), first = html !== strip;
  if (first) box.innerHTML = strip = html;
  for (const b of box.children) b.setAttribute("aria-pressed", b.value === glaze);
  const b = box.querySelector("[aria-pressed=true]");
  if (b) box.scrollTo({ left: b.offsetLeft - box.offsetLeft - (box.clientWidth - b.offsetWidth) / 2, behavior: first || calm.matches ? "instant" : "smooth" });
}

/* What the dipped tile looks like: a real tile, a preview for this clay, or the glaze painted on a tile of this clay. */
async function dipLook(g, clay, tiny = false) {
  const get = tiny ? smallPicture : picture, best = tiny ? thumb : full;
  const t = single(g, clay), bareOf = n => `photos/bare/bare-${n}.webp`, n = PRE.clays.indexOf(clay);
  if (t && isCut(t) && edgeOf(t) !== EDGE) {
    const [after, before] = await Promise.all([get(best(t)), tiny ? null : get(bareOf(t.tile))]);
    return { after, before, edge: edgeOf(t), real: t };
  }
  const made = !t && madeFor(g, clay);
  if (made) {
    const [after, before] = await Promise.all([get(made.src), tiny ? null : get(bareOf(SHAPE[n]))]);
    return { after, before, edge: made.edge };
  }
  const own = t || glazes.get(g), edge = PRE.edges[SHAPE[n]];
  const [before, top] = await Promise.all([get(bareOf(SHAPE[n])), get(best(own))]);
  const after = document.createElement("canvas");
  paintLayer(after, before, edge, top, edgeOf(own), 1);
  return { after, before, edge, own: t, rough: true };
}

async function startDip() {
  const { glaze, clay } = state.dip, turn = ++dipping, t = glazes.get(glaze);
  drawStrip(glaze);
  $("dipper").style.cssText = fieldOf(t.color);
  drawTop();
  drawClays($("dip-clay"), clay, true);
  $("dipstamp").classList.remove("on");
  let look;
  try { [look] = await Promise.all([dipLook(glaze, clay), loadSet()]); } catch {
    if (turn === dipping) $("dip-note").innerHTML = `<p>That tile couldn't load. Check your connection.</p><button class="main" type="button" data-act="dip">Try again</button>`;
    return;
  }
  if (turn !== dipping) return;
  dipCanvas.setAttribute("aria-label", `${t.bottom} on ${clay}`);
  const { real, own } = look;
  // The label fades in on the picture as the tile lands. On a real tile it opens that tile.
  const mark = $("dipstamp");
  mark.innerHTML = real ? 'Your real tile<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>' : "AI-made preview";
  if (real) { mark.href = `#tile-${real.tile}`; mark.setAttribute("aria-label", `Your real tile, open tile ${real.tile}`); } else { mark.removeAttribute("href"); mark.removeAttribute("aria-label"); }
  say($("dip-note"), real ? "" : `<p>The finished tile is an estimate made by AI from your own photos${look.rough ? ". This glaze hasn't been measured on this clay, so its color may shift" : `, with the color adjusted for ${esc(clay)}`}. Real glazes react in the kiln and can look very different.</p>
    ${own ? `<a class="other" href="#tile-${esc(own.tile)}">Open tile ${esc(own.tile)}</a>` : ""}`);
  if (!real && own) $("dip-note").firstChild.textContent = "The finished tile is made by AI, by painting the glaze from your photo onto a bare tile. Open the tile to see your real one.";
  let wait = 0;
  if (dipScene && !calm.matches) {
    const last = Object.assign(document.createElement("canvas"), { width: dipCanvas.width, height: dipCanvas.height, className: "last" });
    last.getContext("2d").drawImage(dipCanvas, 0, 0);
    $("dipstage").querySelector(".last")?.remove();
    $("dipstage").append(last);
    const swap = { duration: 480, easing: "cubic-bezier(.6, 0, .15, 1)", fill: "forwards" };
    last.animate([{ transform: "none" }, { transform: "translateY(-101%)" }], swap).finished.then(() => last.remove(), () => last.remove());
    dipCanvas.animate([{ transform: "translateY(100%)" }, { transform: "none" }], { ...swap, fill: "none" });
    wait = 300;
  }
  const pics = await set;
  if (turn !== dipping) return;
  dipScene?.free();
  dipScene = scene(look, pics);
  $("dipper").style.cssText = fieldOf((real || own || t).color);
  drawTop();
  dipScene(calm.matches ? DIP.end : 0);
  const began = performance.now() + wait, length = calm.matches ? 0 : DIP.end;
  const tick = now => {
    if (turn !== dipping || state.view !== "dip") return;
    const at = Math.max(0, Math.min(now - began, length));
    dipScene(calm.matches ? DIP.end : at);
    if (calm.matches || at > DIP.go + 500) mark.classList.add("on");
    if (at < length) return void requestAnimationFrame(tick);
    dipScene.done = true;
  };
  requestAnimationFrame(tick);
}

// One move, no pauses: drop, hit, launch, land. Times in milliseconds.
const DIP = { hit: 440, deep: 800, go: 980, end: 2400 };
// Where things are in the rendered pictures, as fractions of their size, and the frames of moving glaze.
const SET = { ratio: 1.2, water: .6443, unit: .0886, box: [.285, .48, .43, .285], cols: 6, first: 850, step: 125, frames: 46, size: 5.2, zoom: 1.45, at: .72 };
let set = null;
const loadSet = () => set ||= Promise.all(["plate", "mask", "calm", "shine", "body"].map(n => picture(`photos/dip/${n}.webp`)))
  .then(([plate, mask, calm, shine, body]) => ({ plate, mask, calm, shine, body }))
  .catch(err => { set = null; throw err; });

function scene({ after, before, edge }, pics) {
  const g = dipCanvas.getContext("2d"), used = [];
  const fresh = (w, h) => { const c = Object.assign(document.createElement("canvas"), { width: w, height: h }); used.push(c); return c; };
  const TW = 512, TH = 640, tile = fresh(TW, TH), k = tile.getContext("2d"), film = fresh(TW, TH), f = film.getContext("2d");
  const part = (a, b, t) => Math.min(1, Math.max(0, (t - a) / (b - a))), ease = x => x * x * (3 - 2 * x);
  const [x0, y0, x1, y1] = edge.box, low = Math.min(...edge.y), line = edge.y.reduce((a, b) => a + b) / edge.y.length;

  // The liquid takes its colour from the glaze itself: a patch of the photo averaged down to one dot.
  const sw = after.naturalWidth || after.width, sh = after.naturalHeight || after.height, dot = fresh(1, 1);
  let from = after, [sx, sy, w, h] = [(x0 + (x1 - x0) * .18) * sw, (y0 + (low - y0) * .3) * sh, (x1 - x0) * .64 * sw, (low - y0) * .6 * sh];
  for (const n of [32, 8, 2]) { const c = fresh(n, n); c.getContext("2d").drawImage(from, sx, sy, w, h, 0, 0, n, n); from = c; [sx, sy, w, h] = [0, 0, n, n]; }
  dot.getContext("2d").drawImage(from, 0, 0, 2, 2, 0, 0, 1, 1);

  // The light falling on the glaze, multiplied by that colour, then added to the picture.
  const tint = (pic, sx, sy, w, h) => {
    const c = fresh(w, h), x = c.getContext("2d");
    x.drawImage(dot, 0, 0, w, h);
    x.globalCompositeOperation = "multiply";
    x.drawImage(pic, sx, sy, w, h, 0, 0, w, h);
    return c;
  };
  const fw = pics.shine.naturalWidth / SET.cols, fh = pics.shine.naturalHeight / Math.ceil(SET.frames / SET.cols);
  const calm = tint(pics.calm, 0, 0, pics.calm.naturalWidth, pics.calm.naturalHeight), made = new Map();
  const frame = n => {
    if (!made.has(n)) {
      const x = n % SET.cols * fw, y = Math.floor(n / SET.cols) * fh, c = tint(pics.body, x, y, fw, fh), q = c.getContext("2d");
      q.globalCompositeOperation = "lighter";
      q.drawImage(pics.shine, x, y, fw, fh, 0, 0, fw, fh);
      // Only the inside of the bucket moves, so fade out before the rim.
      const m = fresh(fw, fh), e = m.getContext("2d");
      e.setTransform(fw * .5, 0, 0, fh * .5, fw * .5, fh * .5);
      const r = e.createRadialGradient(0, 0, 0, 0, 0, 1);
      r.addColorStop(.93, "#000"); r.addColorStop(1, "transparent");
      e.fillStyle = r; e.fillRect(-1, -1, 2, 2);
      q.globalCompositeOperation = "destination-in"; q.drawImage(m, 0, 0);
      const [bx, by, bw, bh] = SET.box, mw = pics.mask.naturalWidth, mh = pics.mask.naturalHeight;
      q.drawImage(pics.mask, bx * mw, by * mh, bw * mw, bh * mh, 0, 0, fw, fh);
      made.set(n, c);
      if (made.size > 4) made.delete(made.keys().next().value);
    }
    return made.get(n);
  };

  // The parts of the wet coat that never change, drawn once.
  const coatBase = fresh(TW, TH), coatShape = fresh(TW, TH);
  {
    const c = coatBase.getContext("2d");
    c.drawImage(dot, 0, 0, TW, TH);
    c.globalCompositeOperation = "soft-light"; c.globalAlpha = .75; c.drawImage(before, 0, 0, TW, TH);
    c.globalAlpha = .55; c.drawImage(after, 0, 0, TW, TH);
    c.globalCompositeOperation = "source-over"; c.globalAlpha = .3; c.drawImage(after, 0, 0, TW, TH);
    c.globalAlpha = 1;
    const glow = c.createLinearGradient(x0 * TW, 0, x1 * TW, 0);
    for (const [p, a] of [[0, 0], [.66, .02], [.8, .2], [.88, .3], [.95, .1], [1, 0]]) glow.addColorStop(p, `rgba(255,252,245,${a})`);
    c.globalCompositeOperation = "soft-light"; c.fillStyle = glow; c.fillRect(0, 0, TW, TH); c.fillRect(0, 0, TW, TH);
    // Keep the coat on the glazed part of the tile, ending where the glaze really ends.
    const s = coatShape.getContext("2d");
    s.drawImage(after, 0, 0, TW, TH);
    s.globalCompositeOperation = "destination-out"; s.fillStyle = "#000"; s.beginPath();
    s.moveTo(-90, TH);
    for (let i = 0; i <= 12; i++) s.lineTo((edge.x[0] + (edge.x[1] - edge.x[0]) * i / 12) * TW + (i === 12 ? 90 : i ? 0 : -90), (edge.y[i] - .006) * TH);
    s.lineTo(TW + 90, TH); s.closePath(); s.fill();
  }
  const room = fresh(pics.plate.naturalWidth, pics.plate.naturalHeight), rc = room.getContext("2d");
  rc.drawImage(pics.plate, 0, 0); rc.globalCompositeOperation = "lighter"; rc.drawImage(calm, 0, 0, room.width, room.height);
  // Only the bucket is kept: it stands on the glaze's own colour, so nothing pale sweeps through.
  rc.globalCompositeOperation = "destination-in"; rc.drawImage(pics.mask, 0, 0, room.width, room.height);

  // The wet coat: the glaze colour laid evenly over the clay, with the ridges still showing through.
  const wetCoat = (thick, t) => {
    f.globalCompositeOperation = "source-over"; f.globalAlpha = 1;
    f.clearRect(0, 0, TW, TH); f.drawImage(coatBase, 0, 0);
    // Runs of glaze draining towards the tip, and light from the window on the left.
    for (let i = 0; i < 26; i++) {
      const px = (x0 + (x1 - x0) * ((i * .618) % 1)) * TW, wide = 8 + (i * 5) % 14, y = (line - ((t / 2600 + i * .37) % 1) * (line - y0) * 1.3) * TH;
      const s = f.createLinearGradient(px - wide, 0, px + wide, 0), a = .075 * thick;
      s.addColorStop(0, "rgba(255,255,255,0)"); s.addColorStop(.35, `rgba(255,255,255,${a})`); s.addColorStop(.7, `rgba(0,0,0,${a * .8})`); s.addColorStop(1, "rgba(0,0,0,0)");
      f.globalAlpha = 1; f.fillStyle = s; f.beginPath(); f.ellipse(px, y, wide, 84, 0, 0, Math.PI * 2); f.fill();
    }
    // Glaze gathers along the lowest edge.
    f.globalCompositeOperation = "source-over";
    const bead = f.createLinearGradient(0, y0 * TH, 0, (y0 + .05) * TH);
    bead.addColorStop(0, "rgba(0,0,0,.28)"); bead.addColorStop(.35, "rgba(255,255,255,.2)"); bead.addColorStop(1, "rgba(255,255,255,0)");
    f.fillStyle = bead; f.fillRect(0, 0, TW, (y0 + .05) * TH);
    f.globalCompositeOperation = "destination-in"; f.drawImage(coatShape, 0, 0);
  };

  const blur = fresh(1, 1), bc = blur.getContext("2d");
  const launch = p => 1 - (1 - p) ** 4;

  const draw = t => {
    const r = dipCanvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2), W = r.width, H = r.height;
    if (!W) return;
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    for (const c of [dipCanvas, blur]) if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1; g.clearRect(0, 0, W, H);

    // The camera sits close, kicks on the hit, then follows the tile up until the bucket is gone.
    const kick = t > DIP.hit ? .045 * Math.exp((DIP.hit - t) / 130) : 0;
    const PH = Math.max(H, W / SET.ratio / 1.2) * SET.zoom * (1 + kick), PW = PH * SET.ratio, unit = SET.unit * PH, cx = W / 2;
    const cam = launch(part(DIP.go, DIP.end, t)) * H * 1.35, still = H * SET.at, top = still - SET.water * PH + cam, water = still + cam;
    if (top < H) {
      const left = cx - PW / 2;
      g.drawImage(room, left, top, PW, PH);
      // The rendered ripples, played at the speed of this move.
      const reel = t < DIP.hit ? 0 : t < DIP.go ? 950 + (t - DIP.hit) * 4 : 3150 + (t - DIP.go) * 2.2, at = (reel - SET.first) / SET.step;
      if (at > 0 && at < SET.frames - 1) {
        const n = Math.floor(at), [bx, by, bw, bh] = SET.box, inn = Math.min(1, at * 2);
        for (const [m, o] of [[n, inn], [n + 1, inn * (at - n)]]) { g.globalAlpha = o; g.drawImage(frame(m), left + bx * PW, top + by * PH, bw * PW, bh * PH); }
        g.globalAlpha = 1;
      }
    }

    // The tile: clay going in, wet coming out, fired by the time it lands.
    const coat = part(DIP.deep - 60, DIP.go, t), dry = ease(part(DIP.go + 200, DIP.go + 800, t));
    k.globalCompositeOperation = "source-over"; k.globalAlpha = 1;
    k.clearRect(0, 0, TW, TH); k.drawImage(before, 0, 0, TW, TH);
    if (coat && dry < 1) { wetCoat(1, t * 2); k.globalAlpha = coat; k.drawImage(film, 0, 0); }
    if (dry) { k.globalAlpha = dry; k.drawImage(after, 0, 0, TW, TH); }
    k.globalAlpha = 1;

    const small = SET.size * unit, spare = 84, large = Math.min((H - spare) / (y1 - y0), W * .72 / (x1 - x0) / .8), deep = (line - y0) * small + unit * .03;
    const pose = time => {
      const p = part(DIP.go, DIP.end, time), e = launch(p), fall = part(0, DIP.hit, time), sink = part(DIP.hit, DIP.deep, time);
      const tip = time < DIP.hit ? still - (1 - fall ** 1.7) * (still + unit) : still + deep * (1 - (1 - sink) ** 3);
      const size = small + (large - small) * e, from = tip - (.5 - y0) * small;
      return { y: from + ((H - spare + 24) / 2 + (.5 - (y0 + y1) / 2) * large - from) * e, size, turn: Math.PI * (1 - ease(part(.06, .52, p))), lean: (.5 - (x0 + x1) / 2) * size * .8 };
    };
    // Real motion blur: the average of where the tile was while the shutter was open.
    const a = pose(t - 12), z = pose(t), far = Math.abs(a.y - z.y) + Math.abs(a.turn - z.turn) * z.size * .4, count = Math.min(9, 1 + Math.floor(far / 5));
    const put = (c, o) => { c.save(); c.translate(cx, o.y); c.rotate(o.turn); c.drawImage(tile, o.lean - o.size * .4, -o.size / 2, o.size * .8, o.size); c.restore(); };
    g.save();
    if (t < DIP.go + 420) { g.beginPath(); g.rect(0, -H, W, H + water - unit * .02); g.clip(); }
    if (t >= DIP.end) g.drawImage(after, cx + z.lean - z.size * .4, z.y - z.size / 2, z.size * .8, z.size);
    else if (count === 1) put(g, z);
    else {
      bc.setTransform(dpr, 0, 0, dpr, 0, 0); bc.globalAlpha = 1; bc.clearRect(0, 0, W, H);
      bc.globalCompositeOperation = "lighter"; bc.globalAlpha = 1 / count;
      for (let i = 0; i < count; i++) put(bc, pose(t - 12 * i / count));
      g.drawImage(blur, 0, 0, W, H);
    }
    g.restore();
  };
  // Phones run short of picture memory, so hand it back as soon as this dip is replaced.
  draw.free = () => { for (const c of used) c.width = c.height = 0; made.clear(); };
  return draw;
}
addEventListener("resize", () => { for (const g of [document.querySelector("nav"), $("pairmode")]) if (g.querySelector(".glide")) glide(g); });
new ResizeObserver(() => { if (dipScene?.done && state.view === "dip") dipScene(DIP.end); }).observe(dipCanvas);
$("dip-glaze").addEventListener("click", () => openPicker({
  title: "Glaze", list: dippable(), chosen: glazes.get(state.dip.glaze), line: () => "",
  choose: t => { state.dip.glaze = key(t.bottom); startDip(); },
}));
$("dip-clay").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.dip.clay = b.value; startDip(); } });
$("dip-strip").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.dip.glaze = b.value; startDip(); } });
$("dipstage").addEventListener("click", e => { if (!e.target.closest("a[href]")) startDip(); });
$("dip-note").addEventListener("click", e => { if (e.target.closest("[data-act=dip]")) startDip(); });

/* Fields */
$("colours").innerHTML = FAMILIES.map(f => `<button type="button" value="${f}"><i style="background:${PAINT[f]}"></i>${f}</button>`).join("");
$("f-colour").innerHTML = `<option value="">Not set</option>${FAMILIES.map(f => `<option>${f}</option>`).join("")}`;

document.querySelector(".tools").addEventListener("submit", e => { e.preventDefault(); $("q").blur(); });
$("q").addEventListener("input", e => { state.q = e.target.value; refresh(); });
$("filter").addEventListener("click", openMenu);
$("reset").addEventListener("click", () => { Object.assign(state, { clay: "", runs: "", layers: "", sort: "tile" }); refresh(); });
$("apply").addEventListener("click", closeMenu);
$("menu").addEventListener("click", e => {
  const b = e.target.closest("button"), box = $("menu").getBoundingClientRect();
  if (b?.dataset.by) { const id = b.dataset.by; state[id] = id !== "sort" && state[id] === b.value ? "" : b.value; refresh(); } // tapping a choice again lets it go
  else if (!b && (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right)) closeMenu();
});
$("menu").addEventListener("cancel", e => { e.preventDefault(); closeMenu(); });
/* Focus rings are for keyboards only, so a tap never leaves an outline behind. */
addEventListener("keydown", e => { if (/^(Tab|Arrow)/.test(e.key)) document.documentElement.classList.add("keys"); }, true);
addEventListener("pointerdown", () => document.documentElement.classList.remove("keys"), true);
$("colours").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.colour = state.colour === b.value ? "" : b.value; refresh(); } });
document.addEventListener("click", e => {
  if (e.target.id !== "clear" && e.target.id !== "showall") return;
  Object.assign(state, { q: "", colour: "", clay: "", runs: "", layers: "", fav: false });
  syncFields(); refresh();
});
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="#tile-"]');
  if (a?.dataset.swap !== undefined) { e.preventDefault(); return location.replace(a.hash); }
  if (a) openedHere = true;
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
document.addEventListener("load", e => { if (e.target.matches?.(".plate img")) e.target.classList.add("in"); }, true);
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
  $("clay-names").innerHTML = CLAYS.map(c => `<option value="${esc(c)}"></option>`).join("");
  $("glaze-names").innerHTML = [...glazes.values()].sort((a, b) => a.localeCompare(b)).map(g => `<option value="${esc(g)}"></option>`).join("");
  $("totals").textContent = `${tiles.length} test tiles, ${base.size} base glazes, ${CLAYS.length} clay bodies.`;
  refresh();
  if (duel) {
    const pair = duel.map(t => byTile.get(t.tile));
    if (pair.every(t => t && hasPhoto(t))) buildDuel(pair); else leaveDuel();
  }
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

function openForm(t, start) {
  editing = t || null;
  photo = null;
  touched = false;
  const n = t ? t.tile : tiles.find(isBlank)?.tile ?? Math.max(0, ...tiles.map(x => x.tile)) + 1;
  for (const f of FORM) field(f).value = (t || { tile: n, ...start })[f] ?? "";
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
Store.watchFavourites(list => {
  favourites.clear();
  for (const t of list) if (Number.isInteger(t)) favourites.add(t);
  state.fav ? refresh() : drawHearts();
}).catch(() => {});
let last = "[]";
Store.watch((list, sure) => {
  if (sure) $("saved").textContent = where;
  const text = JSON.stringify(list);
  if (text === last) return;
  last = text;
  saved = list.filter(t => Number.isInteger(t.tile));
  rebuild();
  if ((current() && !sheetOpen) || (!duel && location.hash.startsWith("#compare-"))) route();
}, () => { $("saved").textContent = "Tiles you added can't be reached right now, so only the spreadsheet tiles may be showing."; });
const boot = saved => { if (VIEWS.includes(saved?.view)) Object.assign(state, saved); syncFields(); refresh(); route(); };
window.claude?.hot?.snapshot?.(() => ({ ...state }));
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot();
addEventListener("hashchange", route);

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  // A new version is looked for on opening and on coming back, and shown at once unless something is open or being typed.
  let waiting = false;
  const renew = () => { if (waiting && (document.hidden || (!document.querySelector("dialog[open]") && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)))) { waiting = false; location.reload(); } };
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => { waiting = true; renew(); });
  Promise.resolve().then(() => navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })).then(reg => {
    document.addEventListener("visibilitychange", () => { if (document.hidden) return; renew(); reg.update().catch(() => {}); });
    const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    $("install").hidden = Boolean(installed);
  }).catch(() => {});
}
}
