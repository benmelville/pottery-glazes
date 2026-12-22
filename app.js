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
function drawWall() {
  if (walled === state.colour) return;
  const first = walled === null;
  walled = state.colour;
  const pick = walled ? tiles.filter(t => hasPhoto(t) && isCut(t) && coloursOf(t).includes(walled)) : [40, 3, 102, 34, 45, 28, 109].map(n => byTile.get(n)).filter(t => t && hasPhoto(t) && isCut(t));
  document.querySelector(".top").style.cssText = walled ? fieldOf(PAINT[walled]) : "";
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
  shown = WHOLE.includes(state.view) ? tiles : sets ? sets.flat() : list;
  for (const v of VIEWS) $(`view-${v}`).hidden = v !== state.view || (!list.length && !WHOLE.includes(v));
  drawView(list, sets);
  const narrowed = state.q.trim() || state.colour || state.clay || state.runs || state.layers || state.fav;
  const n = list.length;
  const named = sets ? sets.filter(g => g[0].bottom).length : 0;
  $("count").innerHTML = (n ? `${n} ${n === 1 ? "tile" : "tiles"}${named ? ` in ${named} ${named === 1 ? "glaze" : "glazes"}` : ""}` : state.fav && !favourites.size ? "No favourites yet. Tap the heart on any tile to keep it here." : "No tiles match these filters.")
    + (narrowed ? `<button type="button" id="clear">Clear filters</button>` : "");
  document.querySelectorAll("nav a").forEach(a => a.hash.slice(1) === state.view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.querySelectorAll("#colours button").forEach(b => b.setAttribute("aria-pressed", b.value === state.colour));
  drawFilters();
  $("fav").setAttribute("aria-pressed", state.fav);
  $("fav").classList.toggle("on", state.fav);
}

const syncFields = () => { $("q").value = state.q; };

/* Filter buttons. Each choice has a small picture: the clay's colour, or how far the glaze moves. */
const clayDot = c => `<i class="dot" style="background:${CLAY_COLOURS[c] || "transparent"}"></i>`;
const moveDots = n => `<span class="meter" aria-hidden="true">${LEVELS.map((_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>`;
const coat = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${n > 1 ? '<path d="M4 9h11v11H4z"/><path d="M9 9V4h11v11h-5"/>' : '<path d="M5.500 5.500h13v13h-13z"/>'}</svg>`;
const paintDot = f => `<i class="dot" style="background:${PAINT[f]}"></i>`;
const FILTERS = {
  colour: { title: "Glaze colour", all: "All colours", mark: () => `<span class="dots">${["Red", "Tan", "Green", "Blue"].map(paintDot).join("")}</span>`, choices: () => FAMILIES.map(f => [f, f, paintDot(f)]) },
  clay: { title: "Clay body", all: "All clays", mark: () => `<span class="dots">${CLAYS.slice(0, 4).map(clayDot).join("")}</span>`, choices: () => CLAYS.map(c => [c, c, clayDot(c)]) },
  runs: { title: "Movement", all: "All movement", mark: () => moveDots(0), choices: () => [...LEVELS.map((l, i) => [l, `${l} movement`, moveDots(i + 1)]), ["none", "Movement not recorded", moveDots(0)]] },
  layers: { title: "Layers", all: "All layers", mark: () => coat(2), choices: () => [["single", "Single glaze", coat(1)], ["layered", "With a top glaze", coat(2)]] },
  sort: { title: "Sort", mark: () => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M4.500 15.500L8 19l3.500-3.500M16 19V5M12.500 8.500L16 5l3.500 3.500"/></svg>', choices: () => [["tile", "Sort by number"], ["name", "Sort by name"], ["colour", "Sort by colour"]] },
};
const chevron = '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';
function drawFilters() {
  for (const [id, f] of Object.entries(FILTERS)) {
    const chosen = f.choices().find(c => c[0] === state[id]);
    $(id).innerHTML = `${chosen?.[2] || f.mark()}<span>${esc(chosen ? chosen[1] : f.all)}</span>${chevron}`;
    $(id).classList.toggle("on", id !== "sort" && Boolean(chosen));
  }
}

let menuFor = null;
const roomy = matchMedia("(min-width: 700px)");
function openMenu(id) {
  const f = FILTERS[id], was = state[id], menu = $("menu");
  menuFor = id;
  const count = v => { state[id] = v; const n = filtered().length; state[id] = was; return n; };
  $("menutitle").textContent = f.title;
  $("options").innerHTML = [...(f.all ? [["", f.all, f.mark()]] : []), ...f.choices()].map(([v, name, mark]) =>
    `<button type="button" value="${esc(v)}" aria-pressed="${v === was}">${mark ? `<span class="mark">${mark}</span>` : ""}<b>${esc(name)}</b>${id === "sort" ? "" : `<small>${count(v)}</small>`}<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg></button>`).join("");
  const at = $(id).getBoundingClientRect();
  menu.style.cssText = roomy.matches ? `top:${at.bottom + 8}px;max-height:${Math.max(260, innerHeight - at.bottom - 20)}px;left:${Math.max(12, Math.min(at.left, innerWidth - 352))}px` : "";
  slideIn(menu);
}
function closeMenu() { if (menuFor) { menuFor = null; slideOut($("menu")); } }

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
    if (!sheetOpen || duel) return;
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
const away = el => el.id === "menu" && roomy.matches ? { opacity: 0, transform: "translateY(-6px)" } : { opacity: 1, transform: MOVES[el.id] };
const HOME = { opacity: 1, transform: "none" };
function slideIn(el) {
  el.getAnimations().forEach(a => a.cancel());
  if (!el.open) el.showModal();
  el.focus();
  if (!calm.matches) el.animate([away(el), HOME], { duration: el.id === "menu" ? 260 : 340, easing: EASE });
}
function slideOut(el) {
  if (calm.matches) return el.close();
  const a = el.animate([HOME, away(el)], { duration: el.id === "menu" ? 180 : 260, easing: EASE, fill: "forwards" });
  a.finished.then(() => { el.close(); a.cancel(); }, () => {});
}

function closeTile() {
  if (openedHere) return history.back();
  location.replace(`#${state.view}`);
}

function route() {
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
    settle2 = setTimeout(() => { if (duel) location.replace(hashOf(duel)); }, 220);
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
  const set = (b, tile) => { b.setAttribute("aria-pressed", favourites.has(tile)); b.setAttribute("aria-label", `Favourite tile ${tile}`); };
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
    toast(err.friendly ? err.message : "That favourite didn't save. Check your connection and try again.");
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
const MARK = `<span class="stamp">AI-made preview</span>`;

/* Paints the top glaze, taken from its own tile, over the upper part of the lower glaze. */
function paintLayer(canvas, base, be, top, te, share = .6) {
  const w = canvas.width = 640, h = canvas.height = 800, g = canvas.getContext("2d");
  const L = Object.assign(document.createElement("canvas"), { width: w, height: h }), l = L.getContext("2d");
  const M = Object.assign(document.createElement("canvas"), { width: w, height: h }), m = M.getContext("2d");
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
  m.shadowColor = "#000"; m.shadowBlur = 16; m.shadowOffsetY = h * 2;
  m.beginPath(); m.moveTo(-40, -h * 2 - 40); m.lineTo(w + 40, -h * 2 - 40);
  for (let x = w + 40; x >= -40; x -= 8) m.lineTo(x, cut - h * 2 + Math.sin(x / 47 + W) * 7 + Math.sin(x / 19 + 2) * 4 + Math.sin(x / 101) * 9);
  m.fill();
  l.globalCompositeOperation = "destination-in"; l.drawImage(M, 0, 0);
  for (let i = 0; i < 3; i++) l.drawImage(base, 0, 0, w, h);
  g.drawImage(L, 0, 0);
}

// Clay changes a glaze's colour, so both glazes come from this clay: a real tile, or a preview made for it.
const look = (g, clay) => {
  const t = single(g, clay);
  return t && isCut(t) ? { src: full(t), small: thumb(t), edge: edgeOf(t) } : madeFor(g, clay);
};
const clayButtons = clay => PRE.clays.map(c => `<button type="button" value="${esc(c)}" aria-pressed="${c === clay}">${clayDot(c)}<span>${esc(c.replace(/ [(#].*/, ""))}</span></button>`).join("");
let mixing = 0;
async function drawMix() {
  const { under, over, clay } = state.mix, turn = ++mixing, lower = glazes.get(under), upper = glazes.get(over);
  $("mixer").style.cssText = fieldOf((upper || lower).color);
  const small = g => { const l = g && look(g, clay); return l && `<span class="plate"><img class="in" src="${esc(l.small || l.src)}" alt=""></span>`; };
  const layer = (label, t, none) => `${t && hasPhoto(t) ? small(key(t.bottom)) || plate(t) : `<span class="plate empty"></span>`}<span><small>${label}</small><b>${esc(t?.bottom || none)}</b></span>${chevron}`;
  $("mix-over").innerHTML = layer("On top", upper, "No top glaze");
  $("mix-under").innerHTML = layer("Underneath", lower, "");
  $("mix-clay").innerHTML = clayButtons(clay);
  document.querySelectorAll("#chart .pick").forEach(p => p.remove());
  drawPick();

  const real = over ? layered.find(p => p.under === under && p.over === over && p.t.clay === clay)?.t : single(under, clay);
  const name = `${over ? `${glazeName(over)} over ` : ""}${glazeName(under)} on ${clay}`, box = $("result");
  const extra = over ? `<button type="button" data-act="flip">Swap layers</button>` : "";
  if (real) {
    box.innerHTML = hasPhoto(real) ? `<a href="#tile-${esc(real.tile)}"${isCut(real) ? "" : ` class="whole"`}><img src="${esc(full(real))}" alt="${esc(name)}"></a><span class="stamp real">Your real tile</span>` : "<p>No photo yet</p>";
    $("verdict").innerHTML = `<p>You have tested this. It is tile ${esc(real.tile)}.</p><a class="main" href="#tile-${esc(real.tile)}">Open tile ${esc(real.tile)}</a>${extra}`;
    return;
  }
  const usable = t => t && hasPhoto(t);
  const cover = over && (look(over, clay) || usable(upper) && { src: full(upper), edge: edgeOf(upper), rough: true });
  const base = look(under, clay) || usable(lower), can = base && (!over || cover);
  $("verdict").innerHTML = `<p>${can ? `You haven't tested this yet. This picture is an estimate made by AI from your own photos, ${look(under, clay) && !cover?.rough ? `with the colours adjusted for ${esc(clay)}` : "but one of these glazes hasn't been measured on this clay, so its colour may shift"}. It is not a fired tile. Real glazes react in the kiln and can look very different.` : "You haven't tested this yet, and there isn't enough to go on for a preview."}</p><button class="main" type="button" data-act="add">Add this test</button>${extra}`;
  if (!can) return void (box.innerHTML = "<p>No preview for this one</p>");
  try {
    const [b, t] = await Promise.all([dipLook(under, clay), cover && picture(cover.src)]);
    if (turn !== mixing) return;
    const c = document.createElement("canvas");
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", `AI-made preview of ${name}`);
    if (cover) paintLayer(c, b.after, b.edge, t, cover.edge);
    else { c.width = 640; c.height = 800; c.getContext("2d").drawImage(b.after, 0, 0, 640, 800); }
    box.innerHTML = MARK;
    box.prepend(c);
    if (!calm.matches) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  } catch { if (turn === mixing) box.innerHTML = "<p>That preview couldn't load. Check your connection.</p>"; }
}

const order = () => [...glazes.keys()];
function drawPick() {
  const all = order(), i = all.indexOf(state.mix.over || state.mix.under), j = all.indexOf(state.mix.under), plan = document.querySelector("#chart .squares");
  if (!plan) return;
  plan.insertAdjacentHTML("beforeend", `<i class="pick" style="--i:${i};--j:${j}"></i>`);
  document.querySelectorAll("#chart [data-over]").forEach(b => b.classList.toggle("now", b.dataset.over === all[i]));
  document.querySelectorAll("#chart [data-under]").forEach(b => b.classList.toggle("now", b.dataset.under === all[j]));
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
  const at = (i, j) => `style="--i:${i};--j:${j}"`;
  const squares = all.map((g, n) => hasPhoto(glazes.get(g)) ? `<span class="sq" ${at(n, n)}>${plate(glazes.get(g))}</span>` : "").join("")
    + layered.map(p => `<span class="sq tested" ${at(all.indexOf(p.over), all.indexOf(p.under))}>${hasPhoto(p.t) ? plate(p.t) : ""}</span>`).join("");
  $("chart").innerHTML = `<div class="plan" style="--n:${all.length}"><div class="corner"><span>On top</span><span>Underneath</span></div>
    <div class="overs">${all.map(g => `<button type="button" data-over="${esc(g)}"><span>${esc(glazeName(g))}</span></button>`).join("")}</div>
    <div class="unders">${all.map(g => `<button type="button" data-under="${esc(g)}"><span>${esc(glazeName(g))}</span></button>`).join("")}</div>
    <div class="squares">${squares}</div></div>`;
  drawMix();
}
$("chart").addEventListener("click", e => {
  const b = e.target.closest("button"), plan = e.target.closest(".squares");
  if (b) return setMix(b.dataset.over ? { over: b.dataset.over === state.mix.under ? "" : b.dataset.over } : { under: b.dataset.under, over: state.mix.over === b.dataset.under ? "" : state.mix.over });
  if (!plan) return;
  const r = plan.getBoundingClientRect(), all = order(), size = r.width / all.length;
  const over = all[Math.floor((e.clientX - r.left) / size)], under = all[Math.floor((e.clientY - r.top) / size)];
  if (!over || !under) return;
  const hit = layered.find(p => p.over === over && p.under === under);
  setMix({ under, over: over === under ? "" : over, ...(hit ? { clay: hit.t.clay } : {}) }, true);
});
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

/* Dip: a bare tile goes into a bucket of the glaze, upside down, and comes out coated. */
const dipCanvas = $("dipcanvas"), SHAPE = { ...PRE.shapes, 0: 4 };
let dipping = 0, dipScene = null;

function drawDip() {
  readLayers();
  if (!state.dip || !hasPhoto(glazes.get(state.dip.glaze) || {})) state.dip = { glaze: key((byTile.get(3) || tiles.find(hasPhoto)).bottom), clay: PRE.clays[0] };
  startDip();
}

/* What the dipped tile looks like: a real tile, a preview for this clay, or the glaze painted on a tile of this clay. */
async function dipLook(g, clay) {
  const t = single(g, clay), bareOf = n => `photos/bare/bare-${n}.webp`, n = PRE.clays.indexOf(clay);
  if (t && isCut(t) && edgeOf(t) !== EDGE) {
    const [after, before] = await Promise.all([picture(full(t)), picture(bareOf(t.tile))]);
    return { after, before, edge: edgeOf(t), real: t };
  }
  const made = !t && madeFor(g, clay);
  if (made) {
    const [after, before] = await Promise.all([picture(made.src), picture(bareOf(SHAPE[n]))]);
    return { after, before, edge: made.edge };
  }
  const own = t || glazes.get(g), edge = PRE.edges[SHAPE[n]];
  const [before, top] = await Promise.all([picture(bareOf(SHAPE[n])), picture(full(own))]);
  const after = document.createElement("canvas");
  paintLayer(after, before, edge, top, edgeOf(own), 1);
  return { after, before, edge, own: t, rough: true };
}

async function startDip() {
  const { glaze, clay } = state.dip, turn = ++dipping, t = glazes.get(glaze);
  $("dipper").style.cssText = fieldOf(t.color);
  $("dip-glaze").innerHTML = `${plate(t)}<span><small>Glaze</small><b>${esc(t.bottom)}</b></span>${chevron}`;
  $("dip-clay").innerHTML = clayButtons(clay);
  $("dipstamp").textContent = "";
  $("dipstamp").classList.remove("real");
  $("dip-note").innerHTML = "";
  let look;
  try { look = await dipLook(glaze, clay); } catch {
    if (turn === dipping) $("dip-note").innerHTML = `<p>That tile couldn't load. Check your connection.</p><button class="main" type="button" data-act="dip">Try again</button>`;
    return;
  }
  if (turn !== dipping) return;
  dipCanvas.setAttribute("aria-label", `${t.bottom} on ${clay}`);
  const { real, own } = look, open = real || own;
  $("dipstamp").textContent = real ? "" : "AI-made preview";
  $("dip-note").innerHTML = `<p>${real ? `It comes out as your real tile, number ${esc(real.tile)}.` : `The finished tile is an estimate made by AI from your own photos${look.rough ? ". This glaze hasn't been measured on this clay, so its colour may shift" : `, with the colour adjusted for ${esc(clay)}`}. Real glazes react in the kiln and can look very different.`}</p>
    ${open ? `<a class="other" href="#tile-${esc(open.tile)}">Open tile ${esc(open.tile)}</a>` : ""}`;
  if (!real && own) $("dip-note").firstChild.textContent = "The finished tile is made by AI, by painting the glaze from your photo onto a bare tile. Open the tile to see your real one.";
  dipScene = scene(look);
  const began = performance.now(), length = calm.matches ? 0 : DIP.end;
  const tick = now => {
    if (turn !== dipping || state.view !== "dip") return;
    const at = Math.min(now - began, length);
    dipScene(calm.matches ? DIP.end : Math.max(at, 0));
    if (at < length) return void requestAnimationFrame(tick);
    if (real) { $("dipstamp").textContent = "Your real tile"; $("dipstamp").classList.add("real"); }
    dipScene.done = true;
  };
  requestAnimationFrame(tick);
}

const DIP = { down: 500, under: 1500, up: 2300, out: 3500, turn: 4000, end: 5200 };
function scene({ after, before, edge }) {
  const g = dipCanvas.getContext("2d"), fresh = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  const tile = fresh(640, 800), k = tile.getContext("2d");
  const part = (a, b, t) => Math.min(1, Math.max(0, (t - a) / (b - a))), ease = x => x * x * (3 - 2 * x);
  const [x0, y0, x1] = edge.box, low = Math.min(...edge.y), line = edge.y.reduce((a, b) => a + b) / edge.y.length;
  // The liquid takes its colour from the glaze itself: a patch shrunk to a few pixels, then stretched smooth.
  const dot = fresh(5, 4), wet = fresh(640, 800), sw = after.naturalWidth || after.width, sh = after.naturalHeight || after.height;
  dot.getContext("2d").drawImage(after, (x0 + (x1 - x0) * .2) * sw, (low - (low - y0) * .4) * sh, (x1 - x0) * .6 * sw, (low - y0) * .3 * sh, 0, 0, 5, 4);
  const u = wet.getContext("2d");
  u.imageSmoothingQuality = "high";
  u.drawImage(dot, .5, .5, 4, 3, 0, 0, 640, 800);

  return t => {
    const r = dipCanvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2), W = r.width, H = r.height;
    if (!W) return;
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (dipCanvas.width !== pw || dipCanvas.height !== ph) { dipCanvas.width = pw; dipCanvas.height = ph; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const ink = getComputedStyle(dipCanvas).color, small = Math.min(H * .64, W * .95), big = Math.min(H, W / .8);
    const surface = H * .7, liquid = g.createPattern(wet, "repeat");
    const inside = ease(part(DIP.down, DIP.under, t)) * (1 - ease(part(DIP.up, DIP.out, t))), turned = ease(part(DIP.turn, DIP.end, t));
    const coat = part(DIP.under, DIP.up, t), dry = ease(part(DIP.out, DIP.end, t));

    // The tile as it is now: bare, wet, or finished.
    k.globalCompositeOperation = "source-over"; k.globalAlpha = 1;
    k.clearRect(0, 0, 640, 800);
    k.drawImage(coat < 1 ? before : after, 0, 0, 640, 800);
    if (coat > 0 && coat < 1) { k.globalAlpha = coat; k.drawImage(after, 0, 0, 640, 800); }
    if (coat > 0 && dry < 1) {
      k.save();
      k.beginPath(); k.moveTo(0, 0); k.lineTo(640, 0);
      for (let i = 12; i >= 0; i--) k.lineTo((edge.x[0] + (edge.x[1] - edge.x[0]) * i / 12) * 640 + (i === 12 ? 90 : i ? 0 : -90), (edge.y[i] - .008) * 800);
      k.closePath(); k.clip();
      k.globalCompositeOperation = "source-atop";
      k.globalAlpha = coat * (1 - dry) * .72; k.drawImage(wet, 0, 0);
      const shine = k.createLinearGradient(x0 * 640, 0, x1 * 640, 0);
      for (const [p, a] of [[0, 0], [.16, .1], [.24, .55], [.31, .1], [.8, 0], [.9, .22], [1, 0]]) shine.addColorStop(p, `rgba(255,255,255,${a})`);
      k.globalAlpha = coat * (1 - dry) * .8; k.fillStyle = shine; k.fillRect(0, 0, 640, 800);
      k.restore();
    }

    const away = turned * H * .5, y = surface + away, rx = Math.min(W / 2 - 14, small * .47), ry = rx * .17, cx = W / 2;
    const high = surface - H * .045 - (.5 - y0) * small, deep = surface - (.5 - line) * small;
    const size = small + (big - small) * turned, ty = (high + (deep - high) * inside) * (1 - turned) + H / 2 * turned;
    const oval = (a, b, yy, from = 0, to = Math.PI * 2) => { g.beginPath(); g.ellipse(cx, yy, a, b, 0, from, to); };

    // Back of the bucket and the glaze in it.
    g.fillStyle = ink; oval(rx + 7, ry + 5, y - 7); g.fill();
    g.fillStyle = liquid; oval(rx, ry, y); g.fill();
    const ring = (from, a, long = 1300) => {
      const p = part(from, from + long, t);
      if (p <= 0 || p >= 1) return;
      g.strokeStyle = `rgba(255,255,255,${.5 * (1 - p)})`; g.lineWidth = 2;
      const s = a + (.96 - a) * p; oval(rx * s, ry * s, y); g.stroke();
    };
    ring(DIP.down + 350, .5); ring(DIP.under - 250, .6); ring(DIP.up + 250, .6); ring(DIP.up + 800, .3);

    // The part of the tile under the glaze is hidden by it.
    g.save();
    if (turned < .02) { g.beginPath(); g.rect(0, -H, W, H + y); g.ellipse(cx, y, rx * .8, ry * .3, 0, 0, Math.PI); g.clip(); }
    g.translate(cx, ty); g.rotate(Math.PI * (1 - turned));
    g.drawImage(tile, -size * .4, -size / 2, size * .8, size);
    g.restore();

    // Drips run off as it is lifted.
    const tip = ty + (.5 - y0) * size;
    for (const [from, dx, w] of [[DIP.up + 750, -.1, 6], [DIP.up + 1050, .13, 5], [DIP.out + 60, .02, 6]]) {
      const grow = part(from - 260, from, t), fall = part(from, from + 300, t), px = cx + dx * small;
      if (grow <= 0 || fall >= 1 || turned > .02) continue;
      const yy = Math.min(tip - 3 + grow * 7 + fall * fall * H * .3, y);
      if (yy >= y || tip > y) continue;
      g.fillStyle = liquid;
      g.beginPath(); g.moveTo(px, yy - w * 2.4); g.quadraticCurveTo(px + w, yy - w * .4, px + w * .8, yy); g.arc(px, yy, w * .8, 0, Math.PI); g.quadraticCurveTo(px - w, yy - w * .4, px, yy - w * 2.4); g.fill();
      ring(from + 220, .08, 800);
    }

    // Front of the bucket.
    if (away < H * .5) {
      g.fillStyle = ink;
      g.beginPath(); g.moveTo(cx - rx - 7, y - 7); g.ellipse(cx, y, rx, ry, 0, Math.PI, 0, true); g.lineTo(cx + rx + 7, y - 7);
      g.lineTo(cx + rx * .93, y + H * .5); g.lineTo(cx - rx * .93, y + H * .5); g.closePath(); g.fill();
    }
  };
}
new ResizeObserver(() => { if (dipScene?.done && state.view === "dip") dipScene(DIP.end); }).observe(dipCanvas);
$("dip-glaze").addEventListener("click", () => openPicker({
  title: "Glaze", list: order().map(g => glazes.get(g)).filter(t => t.tile && hasPhoto(t)), chosen: glazes.get(state.dip.glaze), line: () => "",
  choose: t => { state.dip.glaze = key(t.bottom); startDip(); },
}));
$("dip-clay").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.dip.clay = b.value; startDip(); } });
$("redip").addEventListener("click", startDip);
$("dip-note").addEventListener("click", e => { if (e.target.closest("[data-act=dip]")) startDip(); });

/* Fields */
$("colours").innerHTML = FAMILIES.map(f => `<button type="button" value="${f}"><i style="background:${PAINT[f]}"></i>${f}</button>`).join("");
$("f-colour").innerHTML = `<option value="">Not set</option>${FAMILIES.map(f => `<option>${f}</option>`).join("")}`;

document.querySelector(".tools").addEventListener("submit", e => { e.preventDefault(); $("q").blur(); });
$("q").addEventListener("input", e => { state.q = e.target.value; refresh(); });
for (const id of Object.keys(FILTERS)) $(id).addEventListener("click", () => openMenu(id));
$("menu").addEventListener("click", e => {
  const b = e.target.closest("button"), box = $("menu").getBoundingClientRect();
  if (b && menuFor) { state[menuFor] = b.value; refresh(); closeMenu(); }
  else if (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right) closeMenu();
});
$("menu").addEventListener("cancel", e => { e.preventDefault(); closeMenu(); });
/* Focus rings are for keyboards only, so a tap never leaves an outline behind. */
addEventListener("keydown", e => { if (/^(Tab|Arrow)/.test(e.key)) document.documentElement.classList.add("keys"); }, true);
addEventListener("pointerdown", () => document.documentElement.classList.remove("keys"), true);
$("colours").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.colour = state.colour === b.value ? "" : b.value; refresh(); } });
$("count").addEventListener("click", e => {
  if (e.target.id !== "clear") return;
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
  Promise.resolve().then(() => navigator.serviceWorker.register("sw.js")).then(() => {
    const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    $("install").hidden = Boolean(installed);
  }).catch(() => {});
}
}
