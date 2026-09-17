Casio AE-1200WH world-time watchface - reference assets

watchface-icon-source.png
  Approved full-display capture used by tools\generate-icon.ps1 to reproduce
  assets/common.r/icon.png. Retained as a build input, not visual evidence.

casio-reference-original.png
  Original photorealistic reference image provided by the user (782 x 652).

background-final-J3.png
  Historical approved static background (not the current asset).
  Crop of casio-reference-original.png: center (384,325), radius 262 source px,
  scaled to 466x466, outside the display circle filled black.
  Keep this to revert assets/common.r/background.png if needed.

background-pre-tone-e1768c5.png
  Exact restored background from atlas commit e1768c5, before the modest
  global contrast improvement. This is the pinned input for
  tools\lighten-background.js, never an output to overwrite.
  SHA-256: 9d980a0f66226c16868787084f9ecfba25dbb7a12a44becf8b12ca6e11957191
  See docs\background-regions\tone.md for the chosen curve and measurements.
