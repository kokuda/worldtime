// Visual palette chosen to mimic the Casio AE-1200WH's unlit LCD panel: a
// grey-green screen with dark, slightly desaturated "ink" segments, set
// inside a near-black case bezel. Flip these two if you'd rather have a
// battery-friendlier AMOLED-dark look (swap LCD_BG <-> near black and
// SEGMENT <-> a light grey/green).
export const COLOR_BEZEL = 0x141414; // outer case ring
export const COLOR_BEZEL_TICK = 0x3a3a3a; // minute ticks on the bezel
export const COLOR_LCD_BG = 0xc4cdb9; // LCD panel background
export const COLOR_SEGMENT = 0x33362c; // main "ink" color for digits/labels
export const COLOR_SEGMENT_MUTED = 0x6b7060; // inactive day-of-week letters
export const COLOR_DIVIDER = 0x9aa08d; // thin separator lines on the LCD
export const COLOR_MAP_LAND = 0x5a6350; // world map landmass fill
export const COLOR_MAP_DOT = 0x33362c; // highlighted city marker on the map

// LCD-style fonts (DSEG family, SIL OFL licensed), in assets/common.r/fonts.
// DSEG7 = 7-segment digits (big time / seconds), DSEG14 = 14-segment
// alphanumeric (date / day / labels / battery), DSEGWeather = weather glyphs.
export const FONT_7SEG = "fonts/DSEG7Classic-Bold.ttf";
export const FONT_14SEG = "fonts/DSEG14Classic-Bold.ttf";
export const FONT_WEATHER = "fonts/DSEGWeather.ttf";

// Colours for the lit LCD panels after the conservative background tone curve.
// Dynamic text is drawn in dark COLOR_INK, with a
// faint COLOR_GHOST "off-segment" layer behind the 7-seg digits for the
// authentic Casio look, and COLOR_LCD_DIVIDER for the thin cell separators.
export const COLOR_LCD_LIT = 0xa3aa9c;
export const COLOR_INK = 0x22251c;
export const COLOR_GHOST = 0x9aa093;
export const COLOR_LCD_DIVIDER = 0x4a564e;
export const COLOR_SECOND_MARKER = 0x704f28;
export const COLOR_MAP_MERIDIAN = COLOR_SECOND_MARKER;
export const SECOND_MARKER_CANVAS = 150;
export const SECOND_MARKER_INNER_RADIUS = 49;
export const SECOND_MARKER_OUTER_RADIUS = 70;
export const SECOND_MARKER_ANGLE = 5.4;

// Day-of-week labels, Sunday first, matching the AE-1200WH's top row.
export const DOW_LABELS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

// Maps the Weather sensor's `index` field to a short display string.
// See: https://docs.zepp.com/docs/reference/device-app-api/newAPI/sensor/Weather/
export const WEATHER_TEXT = [
  "CLOUDY",
  "SHOWERS",
  "SNOW SHWR",
  "SUNNY",
  "OVERCAST",
  "LT RAIN",
  "LT SNOW",
  "RAIN",
  "SNOW",
  "HVY SNOW",
  "HVY RAIN",
  "SANDSTORM",
  "RAIN/SNOW",
  "FOG",
  "HAZY",
  "T-STORMS",
  "SNOWSTORM",
  "DUST",
  "STORM+",
  "RAIN/HAIL",
  "T-STORM+",
  "STORM++",
  "DUST",
  "SANDSTORM+",
  "RAINSTORM",
  "--",
  "CLOUDY",
  "SHOWERS",
  "CLEAR",
];

// Maps the Weather sensor's `index` to a DSEGWeather font glyph char
// (1 = sun, 2/8 = cloud, 3-7 = rain of increasing intensity, 0 = storm).
// Approximate mapping - the font can't distinguish every condition - but it
// keeps the little weather icon on-brand with the LCD look.
export const WEATHER_GLYPH = [
  "2", "4", "5", "1", "8", "3", "5", "4", "6", "6",
  "7", "8", "4", "8", "8", "0", "6", "8", "0", "7",
  "0", "0", "8", "8", "7", "2", "2", "4", "1",
];

// Settings storage keys shared with setting/index.js.
export const KEY_SHOW_WEATHER = "SHOW_WEATHER";
export const KEY_CLOCK_FORMAT = "CLOCK_FORMAT";
export const CLOCK_FORMAT_12 = "12";
export const CLOCK_FORMAT_24 = "24";
export const DEFAULT_CLOCK_FORMAT = CLOCK_FORMAT_12;

export const WORLD_CLOCK_LOCAL_LABEL = "LOCAL";
export const WORLD_CLOCK_ERROR_LABEL = "CLOCK ERROR";
export const WORLD_CITY_CHARACTERS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.'";
export const WORLD_CITY_GLYPH_SIZE = 16;
export const WORLD_CITY_GLYPH_CANVAS = 32;
export const WORLD_CITY_MAX_GLYPHS = 13;
export const WORLD_CITY_SCROLL_SECONDS = 2;
// Matches the effective common-asset design width of the manifest's round targets.
export const ASSET_DESIGN_WIDTH = 480;
