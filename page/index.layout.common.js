import * as hmUI from "@zos/ui";

import { DEVICE_WIDTH, DEVICE_HEIGHT } from "../utils/config/device";
import {
  COLOR_INK,
  COLOR_GHOST,
  COLOR_LCD_DIVIDER,
  FONT_7SEG,
  FONT_14SEG,
  FONT_WEATHER,
  WORLD_CITY_GLYPH_CANVAS,
  WORLD_CITY_MAX_GLYPHS,
  ASSET_DESIGN_WIDTH,
} from "../utils/config/constants";

// The background (assets/common.r/background.png) is a photo-cropped Casio
// AE-1200WH face baked at 466x466, with its three dynamic LCD panels
// (top-left date/weather, right analog dial, bottom digital) blanked to a
// lit colour with baked edge shadows. Background footprints and live widget
// boxes are documented separately in docs/background-regions/README.md.
const BASE = 466;
const W = DEVICE_WIDTH;
const H = DEVICE_HEIGHT;
const scaleX = W / BASE;
const scaleY = H / BASE;
// Face position nudge: the face renders shifted up-and-left on the device, so
// shift the whole face (baked background.png AND every widget, kept in lockstep)
// down by FACE_DY and right by FACE_DX to recentre it in the round screen.
// Sizes use px/py (unshifted); positions use X/Y (shifted).
const FACE_DX = 6;
const FACE_DY = 8;
const px = (v) => Math.round(v * scaleX);
const py = (v) => Math.round(v * scaleY);
const X = (v) => Math.round((v + FACE_DX) * scaleX);
const Y = (v) => Math.round((v + FACE_DY) * scaleY);

const f7 = { font: FONT_7SEG };
const f14 = { font: FONT_14SEG };
const fwx = { font: FONT_WEATHER };

export const BACKGROUND = { x: X(0), y: Y(0), w: W, h: H, src: "background.png" };

// ---- Top-left date / weather panel (source bbox x52 y58 w175 h79) --------
export const DATE_TEXT = {
  x: X(94),
  y: Y(71),
  w: px(128),
  h: py(26),
  text_size: px(22),
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_INK,
  text: "",
  ...f14,
};
export const WEATHER_ICON = {
  x: X(88),
  y: Y(94),
  w: px(42),
  h: py(34),
  text_size: px(32),
  align_h: hmUI.align.LEFT,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_INK,
  text: "",
  ...fwx,
};
export const WEATHER_TEMP = {
  x: X(103),
  y: Y(98),
  w: px(126),
  h: py(26),
  text_size: px(22),
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_INK,
  text: "",
  ...f14,
};

// ---- Right analog dial (baked centre 326,152; live pivot 316,148) ---------
// Hands are hour.png / minute.png (116x116 SQUARE, pivot at the image centre
// 58,58) pointing up; index.js rotates them clockwise via prop.ANGLE. A square
// canvas with a centred pivot is required so the rotated hand never leaves its
// image box and gets clipped. Only x/y are device-scaled - the hand images
// stay native size and center_x/center_y are image pixels, not screen pixels.
export const HOUR_HAND = {
  x: X(258),
  y: Y(90),
  center_x: 58,
  center_y: 58,
  angle: 0,
  src: "hour.png",
};
export const MINUTE_HAND = {
  x: X(258),
  y: Y(90),
  center_x: 58,
  center_y: 58,
  angle: 0,
  src: "minute.png",
};
// Analog seconds indicator, concentric with the hour/minute pivot / centre cap
// (316,148), which differs from the baked LCD centre (326,152).
const DIAL_CX = 316;
const DIAL_CY = 148;
// The existing track uses r52 about the live pivot; the measured baked LCD is
// approximately r71 about its own centre. These are not concentric circles.
const SEC_RING_R = 52;
// A thin black circle separates the hands from the annular seconds track.
export const SECOND_RING = {
  x: X(DIAL_CX - SEC_RING_R),
  y: Y(DIAL_CY - SEC_RING_R),
  w: px(SEC_RING_R * 2),
  h: py(SEC_RING_R * 2),
  start_angle: 0,
  end_angle: 360,
  line_width: Math.max(1, px(2)),
  color: COLOR_INK,
};
// second.png is a 150x150 SQUARE canvas (pivot 75,75). Its 9px-wide marker
// spans r55..r68 from the live pivot, leaving a 3px inner margin. Its distance
// from the baked LCD edge varies with angle. Rotation is seconds*6 (0 = up).
export const SECOND_HAND = {
  x: X(DIAL_CX - 75),
  y: Y(DIAL_CY - 75),
  center_x: 75,
  center_y: 75,
  angle: 0,
  src: "second.png",
};
export const CENTER_DOT = {
  x: X(311),
  y: Y(143),
  w: px(10),
  h: py(10),
  radius: px(5),
  color: COLOR_INK,
};

const artworkScale = Math.floor(BASE * W / ASSET_DESIGN_WIDTH) / BASE;
const glyphCanvas = Math.floor(WORLD_CITY_GLYPH_CANVAS * W / ASSET_DESIGN_WIDTH);
export const WORLD_CITY_ARC = {
  centerX: BACKGROUND.x + 326 * artworkScale,
  centerY: BACKGROUND.y + 152 * artworkScale,
  radius: 62.5 * artworkScale,
  artworkScale,
  glyphScale: glyphCanvas / WORLD_CITY_GLYPH_CANVAS,
};

// System-font fallback for names outside the segmented glyph set.
export const WORLD_CITY_TEXT = {
  x: Math.round(WORLD_CITY_ARC.centerX - 45 * artworkScale),
  y: BACKGROUND.y + Math.round(188 * artworkScale),
  w: Math.floor(90 * artworkScale),
  h: py(16),
  text_size: px(12),
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  text_style: hmUI.text_style.NONE,
  color: COLOR_INK,
  text: "",
};

export const worldCityGlyphLayout = (index, count) => {
  const angle = ((count - 1) / 2 - index) * 9;
  const radians = angle * Math.PI / 180;
  const ux = -Math.sin(radians), uy = Math.cos(radians);
  // Match the packaged bitmap, which Zeus resizes independently of widget positions.
  const pivot = Math.floor(glyphCanvas / 2);
  return {
    x: Math.round(WORLD_CITY_ARC.centerX + WORLD_CITY_ARC.radius * ux) - pivot,
    y: Math.round(WORLD_CITY_ARC.centerY + WORLD_CITY_ARC.radius * uy) - pivot,
    w: glyphCanvas,
    h: glyphCanvas,
    center_x: pivot,
    center_y: pivot,
    angle,
    src: "city-glyphs/32.png",
  };
};

// Pooled images; shorter names recenter within the same lower arc.
export const WORLD_CITY_GLYPHS = Array.from({ length: WORLD_CITY_MAX_GLYPHS },
  (_, index) => worldCityGlyphLayout(index, WORLD_CITY_MAX_GLYPHS));

// Inscribed touch square stays inside P2 and off the neighboring panels.
const cityTapSize = Math.floor(98 * artworkScale);
export const WORLD_CITY_TAP = {
  x: Math.round(WORLD_CITY_ARC.centerX - cityTapSize / 2),
  y: Math.round(WORLD_CITY_ARC.centerY - cityTapSize / 2),
  w: cityTapSize,
  h: cityTapSize,
  normal_src: "world-city-tap.png",
  press_src: "world-city-tap.png",
  text: "",
};

// ---- Bottom digital panel (source bbox x40 y252 w384 h152) ---------------
// Thin separators recreate the Casio cell structure blanked out of the base.
export const DIVIDER_H = {
  x: X(88),
  y: Y(344),
  w: px(294),
  h: Math.max(1, py(2)),
  color: COLOR_LCD_DIVIDER,
};
export const DIVIDER_V = {
  x: X(233),
  y: Y(351),
  w: Math.max(1, px(2)),
  h: py(32),
  color: COLOR_LCD_DIVIDER,
};

const TIME_BOX = { x: X(59), y: Y(257), w: px(350), h: py(74) };
// Faint "88:88" drawn behind the real time so unlit segments show, Casio-style.
export const TIME_GHOST = {
  ...TIME_BOX,
  text_size: px(68),
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_GHOST,
  text: "88:88",
  ...f7,
};
export const TIME_TEXT = {
  ...TIME_BOX,
  text_size: px(68),
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_INK,
  text: "--:--",
  ...f7,
};
export const DAY_TEXT = {
  x: X(64),
  y: Y(261),
  w: px(72),
  h: py(24),
  text_size: px(18),
  align_h: hmUI.align.LEFT,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_INK,
  text: "",
  ...f14,
};
export const H24_TEXT = {
  x: X(346),
  y: Y(265),
  w: px(50),
  h: py(20),
  text_size: px(15),
  align_h: hmUI.align.RIGHT,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_INK,
  text: "24H",
  ...f14,
};
export const SEC_TEXT = {
  x: X(338),
  y: Y(292),
  w: px(48),
  h: py(22),
  text_size: px(20),
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_INK,
  text: "00",
  ...f7,
};

// Battery pictograph (left cell): stroked body + tip + a fill bar whose width
// index.js scales to the charge level, plus the percentage text beside it.
export const BATT_BODY = {
  x: X(120),
  y: Y(359),
  w: px(26),
  h: py(13),
  line_width: Math.max(1, px(2)),
  radius: px(2),
  color: COLOR_INK,
};
export const BATT_TIP = {
  x: X(146),
  y: Y(362),
  w: px(3),
  h: py(7),
  color: COLOR_INK,
};
export const BATT_FILL_X = X(122);
export const BATT_FILL_Y = Y(361);
export const BATT_FILL_H = py(9);
export const BATT_FILL_MAX_W = px(22);
export const BATT_TEXT = {
  x: X(154),
  y: Y(354),
  w: px(60),
  h: py(24),
  text_size: px(18),
  align_h: hmUI.align.LEFT,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_INK,
  text: "",
  ...f14,
};

// Step count complication (right cell): a footprint icon + right-aligned value,
// kept inside the curved LCD edge. The icon replaces the old "STEP" text so a
// 5-digit count fits without crowding.
export const STEP_ICON = {
  x: X(244),
  y: Y(353),
  src: "steps.png",
};
export const STEP_VALUE = {
  x: X(286),
  y: Y(354),
  w: px(80),
  h: py(24),
  text_size: px(15),
  align_h: hmUI.align.LEFT,
  align_v: hmUI.align.CENTER_V,
  color: COLOR_INK,
  text: "0",
  ...f7,
};
