# Glaze library

A photo library of pottery glaze test tiles for iPhone, iPad and any browser. It is plain HTML, CSS and JavaScript with no build step.

- **Tiles**: every test tile, with search, filters for clay, movement and layers, and sorting by number, name or colour
- **By glaze**: each glaze side by side on every clay it was tested on
- **Table**: the original spreadsheet, every column
- **Tile record**: large zoomable photo, all fields, and the same glaze on other clay

Once added to the Home Screen it opens full screen and works offline.

## Run it locally

    python3 -m http.server 8000

Then open http://localhost:8000.

## Update from the spreadsheet

    pip install numbers-parser pillow
    python3 scripts/import_numbers.py path/to/glazes.numbers

This rewrites `data.js` and `photos/`. Photos are matched to rows by their position in the sheet, so keep each one inside its own row.

## Put it online

Serve the folder from any static host. With GitHub Pages: Settings, Pages, Deploy from a branch, `main`, `/ (root)`. A Pages site is public, and Pages on a private repository needs a paid GitHub plan.

Fonts: Forum and Hanken Grotesk, both under the SIL Open Font License.
