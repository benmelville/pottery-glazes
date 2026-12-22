# Glaze library

A photo library of pottery glaze test tiles for iPhone, iPad and any browser. It is plain HTML, CSS and JavaScript with no build step.

- **Tiles**: every test tile, with search, colour swatches, filters for colour, clay, movement and layers, and sorting
- **Compare**: each glaze side by side on every clay it was tested on
- **Left and right**: any two tiles next to each other, each side swiping on its own, with their details lined up
- **Layering**: choose a top glaze, a glaze underneath and a clay. Shows the real tile if there is one, or an AI-made preview, with a gallery pairing one glaze with every other
- **Dip**: choose a glaze and a clay and the tile drops into the glaze and launches out finished, in a second and a half
- **Favourites**: tap the heart on any tile, then filter by it
- **Tile record**: large zoomable photo, all fields, and the same glaze on other clay
- **Add tile**: take or choose a photo and fill in the same columns as the spreadsheet. Any tile can be edited too

Once added to the Home Screen it opens full screen and works offline.

## Where added tiles are saved

`store.js` picks the place. As a Claude artifact, tiles and photos go in the artifact's own database and appear on every device. On any other host they stay in that browser, on that device only. Saved tiles sit on top of `data.js`, so running the import again does not remove them.

## Run it locally

    python3 -m http.server 8000

Then open http://localhost:8000.

## Update from the spreadsheet

    pip install numbers-parser pillow onnxruntime numpy scipy
    python3 scripts/import_numbers.py path/to/glazes.numbers path/to/isnet-general-use.onnx

This rewrites `data.js` and `photos/`. The second file is the model that removes photo backgrounds; `scripts/cutout.py` has the download link. A few pale tiles use hand-drawn outlines in `scripts/outlines/`. Photos are matched to rows by their position in the sheet, so keep each one inside its own row.

## AI-made previews

    pip install numpy pillow opencv-python-headless
    python3 scripts/previews.py

This makes `previews.js`, `photos/sim` (each glaze on the clays it has not been tested on) and `photos/bare` (each tile before glazing). It measures how glazes tested on both the white clay and a darker clay changed colour, and applies the change seen in similar colours. Layers are blended in the browser. The app marks all of these as AI-made previews: they are estimates, not chemistry. `--check` compares them with real tiles.

Run it again after importing a new spreadsheet, then raise the version in `sw.js`. It has tile numbers written in for this set of tiles, such as where the shape with a hanging hole starts.

## The dipping scene

The studio, bucket and moving glaze in `photos/dip` are Blender renders, made by `scripts/dip_scene.py` and packed by `scripts/dip_pack.py`. The glaze is rendered without colour in two passes, light and shine, and the app tints it to match the chosen glaze. The tile is always the real photo or its marked preview.

## Put it online

Serve the folder from any static host. With GitHub Pages: Settings, Pages, Deploy from a branch, `main`, `/ (root)`. A Pages site is public, and Pages on a private repository needs a paid GitHub plan.

Font: Instrument Sans, under the SIL Open Font License.
