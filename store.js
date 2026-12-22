/* Where added and edited tiles are kept.
   Inside Claude: the page's shared store, so they appear on every device.
   Anywhere else: this browser's own storage, on this device only. */
window.Store = (() => {
  const FIELDS = ["tile", "clay", "bottom", "bottomCoats", "top", "topCoats", "cone", "runs", "notes", "color", "colour", "photo", "cut"];
  const plain = rec => Object.fromEntries(FIELDS.map(f => [f, rec[f] ?? null]));
  const problem = text => Object.assign(new Error(text), { friendly: true });

  function cloud() {
    const ready = Promise.all([window.claude.use("db"), window.claude.use("assets")]);
    const blob = id => (id ? `/_blob/${encodeURIComponent(id)}` : null);
    const drop = async (assets, ids) => { for (const id of ids) if (id) await assets.delete(id).catch(() => {}); };
    return {
      everywhere: true,
      async watch(next, fail) {
        const [db] = await ready;
        if (!db) return fail();
        const slow = setTimeout(fail, 10000);
        db.collection("tiles").onSnapshot(snap => {
          if (!snap.metadata.fromCache) clearTimeout(slow);
          next(snap.docs.map(d => d.data()).map(d => ({ ...d, fullUrl: blob(d.fullId), thumbUrl: blob(d.thumbId) })), !snap.metadata.fromCache);
        }, () => { clearTimeout(slow); fail(); });
      },
      async save(rec, photo, old) {
        const [db, assets] = await ready;
        if (!db) throw problem("Your saved tiles can't be reached. Check that you are signed in, then try again.");
        const doc = { ...plain(rec), fullId: old?.fullId ?? null, thumbId: old?.thumbId ?? null };
        const fresh = [];
        try {
          if (photo) {
            if (!assets) throw problem("Photos can't be uploaded from here. Only an editor of this page can add them.");
            doc.fullId = (await assets.upload(photo.full)).id; fresh.push(doc.fullId);
            doc.thumbId = (await assets.upload(photo.thumb)).id; fresh.push(doc.thumbId);
          }
          await db.doc(`tiles/t${rec.tile}`).set(doc);
        } catch (err) {
          if (assets) await drop(assets, fresh);
          if (err.code === "quota_exceeded") throw problem("Storage is full. Delete some added tiles, then try again.");
          throw err;
        }
        if (photo && old && assets) await drop(assets, [old.fullId, old.thumbId]);
      },
      async watchFavourites(next) {
        const [db] = await ready;
        db?.collection("favourites").onSnapshot(snap => next(snap.docs.map(d => d.data().tile)), () => {});
      },
      async favourite(tile, on) {
        const [db] = await ready;
        if (!db) throw problem("Your favourites can't be saved from here.");
        const doc = db.doc(`favourites/f${tile}`);
        await (on ? doc.set({ tile }) : doc.delete());
      },
      async remove(rec) {
        const [db, assets] = await ready;
        if (!db) throw problem("Your saved tiles can't be reached. Try again in a moment.");
        await db.doc(`tiles/t${rec.tile}`).delete();
        if (assets) await drop(assets, [rec.fullId, rec.thumbId]);
      },
    };
  }

  function local() {
    let listener = () => {};
    const urls = new Map();
    const open = new Promise((ok, no) => {
      const r = indexedDB.open("glaze-library", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("tiles", { keyPath: "tile" });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    open.catch(() => {});
    const run = async (mode, act) => {
      const db = await open;
      return new Promise((ok, no) => {
        const tx = db.transaction("tiles", mode), req = act(tx.objectStore("tiles"));
        tx.oncomplete = () => ok(req.result);
        tx.onerror = tx.onabort = () => no(tx.error);
      });
    };
    const link = b => { if (!b) return null; if (!urls.has(b.key)) urls.set(b.key, URL.createObjectURL(new Blob([b.data], { type: b.type || "image/jpeg" }))); return urls.get(b.key); };
    const emit = async () => listener((await run("readonly", s => s.getAll())).map(({ full, thumb, ...d }) => ({ ...d, fullUrl: link(full), thumbUrl: link(thumb) })), true);
    const pack = async b => ({ key: `${Date.now()}-${Math.random()}`, type: b.type, data: await b.arrayBuffer() });
    return {
      everywhere: false,
      async watch(next, fail) { listener = next; try { await emit(); } catch { fail(); } },
      async save(rec, photo) {
        const before = await run("readonly", s => s.get(rec.tile));
        const doc = { ...plain(rec), full: before?.full ?? null, thumb: before?.thumb ?? null };
        if (photo) { doc.full = await pack(photo.full); doc.thumb = await pack(photo.thumb); }
        try { await run("readwrite", s => s.put(doc)); } catch (err) {
          throw err?.name === "QuotaExceededError" ? problem("This device is out of storage for photos.") : err;
        }
        navigator.storage?.persist?.().catch(() => {});
        await emit();
      },
      async watchFavourites(next) { next(JSON.parse(localStorage.getItem("glaze-favourites") || "[]")); },
      async favourite(tile, on) {
        const now = new Set(JSON.parse(localStorage.getItem("glaze-favourites") || "[]"));
        on ? now.add(tile) : now.delete(tile);
        localStorage.setItem("glaze-favourites", JSON.stringify([...now]));
      },
      async remove(rec) { await run("readwrite", s => s.delete(rec.tile)); await emit(); },
    };
  }

  return window.claude?.use ? cloud() : local();
})();
