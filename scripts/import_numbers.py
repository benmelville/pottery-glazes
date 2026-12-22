"""Rebuild data.js and photos/ from the glaze spreadsheet (Apple Numbers).

    pip install numbers-parser pillow
    python scripts/import_numbers.py path/to/glazes.numbers

Photos in the spreadsheet float over the table, so each one is matched to the
row its centre sits in. The import stops if two photos land on the same row.
"""
import colorsys
import hashlib
import io
import json
import re
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from numbers_parser import Document
from PIL import Image, ImageOps, ImageStat

ROOT = Path(__file__).resolve().parent.parent
FIELDS = {
    "Tile #": "tile", "Clay Body": "clay", "Bottom Glaze": "bottom",
    "Bottom Coats": "bottomCoats", "Top Glaze": "top", "Top Coats": "topCoats",
    "Cone": "cone", "Runs/Movement": "runs", "Notes": "notes",
}


def clean(value):
    if isinstance(value, str):
        return re.sub(r"\s+", " ", value).strip() or None
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def photos_by_row(path, doc, table):
    archive = zipfile.ZipFile(path)
    files = {}
    for name in archive.namelist():
        m = re.match(r"Data/.+-(\d+)\.\w+$", name)
        if m:
            files[int(m[1])] = name

    objects = doc._model.objects._objects.values()
    heights = {}
    for o in objects:
        if type(o).__name__ == "HeaderStorageBucket" and len(o.headers) == table.num_rows:
            heights = {h.index: h.size for h in o.headers}
    if not heights:
        sys.exit("Could not read the row heights, so photos cannot be matched.")
    tops = [0]
    for r in range(table.num_rows):
        tops.append(tops[-1] + heights[r])

    rows = {}
    for o in objects:
        if type(o).__name__ != "ImageArchive":
            continue
        g = o.super.geometry
        centre = g.position.y + g.size.height / 2
        row = next((r for r in range(table.num_rows) if tops[r] <= centre < tops[r + 1]), None)
        if row is None or row in rows:
            sys.exit(f"Photo {files[o.data.identifier]} does not line up with a free row ({row}).")
        rows[row] = archive.read(files[o.data.identifier])
    return rows


def save_photo(job):
    tile, raw = job
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    w, h = im.size
    # Median colour of the glazed upper part of the tile, used for colour sorting.
    patch = im.crop((int(w * .32), int(h * .24), int(w * .68), int(h * .38))).resize((60, 40))
    rgb = ImageStat.Stat(patch).median
    tag = hashlib.sha256(raw).hexdigest()[:6]
    im.save(ROOT / f"photos/full/{tile}-{tag}.webp", quality=86, method=5)
    im.thumbnail((560, 760))
    im.save(ROOT / f"photos/thumb/{tile}-{tag}.webp", quality=78, method=5)
    return tile, tag, "#%02x%02x%02x" % tuple(rgb)


def colour_key(hex_colour):
    """Reds round to pinks by hue, then the near-greys from light to dark."""
    r, g, b = (int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    hue, light, _ = colorsys.rgb_to_hls(r, g, b)
    if max(r, g, b) - min(r, g, b) < .11:
        return 1, 0, -light
    return 0, round((hue + .04) % 1 * 14), light


def save_spectrum(tiles):
    """One strip with a sliver of every glaze, in colour order."""
    strip = Image.new("RGB", (len(tiles) * 24, 260))
    for i, t in enumerate(tiles):
        im = Image.open(ROOT / f"photos/full/{t['photo']}.webp")
        w, h = im.size
        sliver = im.crop((int(w * .35), int(h * .25), int(w * .39), int(h * .38)))
        strip.paste(sliver.resize((24, 260)), (i * 24, 0))
    strip.save(ROOT / "photos/spectrum.webp", quality=84)


def main():
    path = sys.argv[1]
    doc = Document(path)
    table = doc.sheets[0].tables[0]
    cells = [[clean(c.value) for c in row] for row in table.rows()]
    header = cells[0]
    unknown = [h for h in header if h and h not in FIELDS and h != "Photo"]
    if unknown:
        sys.exit(f"New columns need adding to FIELDS and app.js: {unknown}")
    photos = photos_by_row(path, doc, table)

    tiles = []
    jobs = []
    for r, row in enumerate(cells[1:], 1):
        if all(v is None for v in row):
            if r in photos:
                sys.exit(f"Row {r + 1} has a photo but no data.")
            continue
        t = {FIELDS[h]: row[c] for c, h in enumerate(header) if h in FIELDS}
        tiles.append(t)
        if r in photos:
            jobs.append((t["tile"], photos[r]))

    for size in ("full", "thumb"):
        folder = ROOT / "photos" / size
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.glob("*.webp"):
            old.unlink()
    with ProcessPoolExecutor() as pool:
        saved = {t: (tag, rgb) for t, tag, rgb in pool.map(save_photo, jobs)}
    for t in tiles:
        tag, rgb = saved.get(t["tile"], (None, None))
        t["photo"] = f"{t['tile']}-{tag}" if tag else None
        t["color"] = rgb

    by_colour = sorted((t for t in tiles if t["photo"]), key=lambda t: colour_key(t["color"]))
    save_spectrum(by_colour)

    body = ",\n".join("  " + json.dumps(t, ensure_ascii=False) for t in tiles)
    (ROOT / "data.js").write_text(
        f"window.TILES = [\n{body}\n];\n"
        f"window.SPECTRUM = {json.dumps([t['tile'] for t in by_colour])};\n", encoding="utf-8")
    print(f"{len(tiles)} tiles, {len(saved)} photos")


if __name__ == "__main__":
    main()
