/* Which colour buttons each spreadsheet tile appears under, judged by eye from its photo.
   A tile can be in more than one. */
window.COLOURS = {
  Red:    { tiles: [7, 30, 39, 40, 58, 98, 107, 108, 110] },
  Pink:   { tiles: [15, 23, 25, 30, 47, 62, 83, 91, 93, 98] },
  Purple: { tiles: [2, 8, 48, 49, 69, 70, 76, 93] },
  Brown:  { tiles: [1, 11, 19, 20, 24, 36, 38, 42, 45, 52, 54, 61, 63, 64, 66, 67, 70, 73, 77, 79, 83, 85, 87, 92, 94, 101, 104, 106] },
  Tan:    { tiles: [9, 24, 26, 28, 29, 56, 74, 92, 96, 97, 104] },
  Green:  { tiles: [6, 14, 16, 18, 27, 32, 43, 53, 56, 61, 65, 74, 82, 86, 95, 100, 102, 105, 106] },
  Blue:   { tiles: [3, 4, 7, 13, 21, 34, 37, 41, 44, 46, 50, 51, 53, 54, 57, 71, 72, 78, 82, 99, 102, 109] },
  White:  { tiles: [10, 12, 22, 29, 35, 47, 57, 59, 78, 80, 90, 103] },
  Black:  { tiles: [5, 13, 17, 31, 33, 44, 55, 60, 67, 68, 73, 75, 76, 79, 81, 84, 88, 89] },
};

/* Layered tiles whose spreadsheet names describe the layers in words: [bottom glaze, glazes on top]. */
window.LAYERED = {
  "cobalt,seaweed top1/3": ["C-20 Cobalt Celadon", ["Seaweed", "Oatmeal"]],
};
