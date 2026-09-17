import * as hmUI from "@zos/ui";
import { log as Logger } from "@zos/utils";
import { getStorageSync } from "@zos/storage";
import { Weather, Battery, Step, WorldClock } from "@zos/sensor";
import { createTimer, stopTimer } from "@zos/timer";
import { WorldClockSelection, worldCityFrame } from "../utils/world-clock";

import {
  BACKGROUND,
  DATE_TEXT,
  WEATHER_ICON,
  WEATHER_TEMP,
  HOUR_HAND,
  MINUTE_HAND,
  SECOND_RING,
  SECOND_HAND,
  CENTER_DOT,
  WORLD_CITY_TEXT,
  WORLD_CITY_GLYPHS,
  worldCityGlyphLayout,
  WORLD_CITY_TAP,
  WORLD_MAP_LINE,
  worldMapLineLayout,
  DIVIDER_H,
  DIVIDER_V,
  TIME_GHOST,
  TIME_TEXT,
  DAY_TEXT,
  H24_TEXT,
  SEC_TEXT,
  BATT_BODY,
  BATT_TIP,
  BATT_FILL_X,
  BATT_FILL_Y,
  BATT_FILL_H,
  BATT_FILL_MAX_W,
  BATT_TEXT,
  STEP_ICON,
  STEP_VALUE,
} from "zosLoader:./index.[pf].layout.js";

import {
  COLOR_INK,
  WEATHER_GLYPH,
  KEY_SHOW_WEATHER,
  KEY_CLOCK_FORMAT,
  CLOCK_FORMAT_24,
  DEFAULT_CLOCK_FORMAT,
  WORLD_CLOCK_LOCAL_LABEL,
  WORLD_CLOCK_ERROR_LABEL,
} from "../utils/config/constants";
import { formatDigitalTime, normalizeClockFormat } from "../utils/time-format";

const logger = Logger.getLogger("world-time");

const MONTHS = [
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
  "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
];
const DAYS3 = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function pad2(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

// Reads a settings value written by setting/index.js, tolerating both raw
// values and JSON-encoded strings (some Zepp OS versions wrap stored values
// in quotes when synced from the phone).
function readSetting(key, fallback) {
  let v;
  try {
    v = getStorageSync(key);
  } catch (e) {
    return fallback;
  }
  if (v === undefined || v === null || v === "") return fallback;
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (
      trimmed.length >= 2 &&
      trimmed[0] === '"' &&
      trimmed[trimmed.length - 1] === '"'
    ) {
      try {
        return JSON.parse(trimmed);
      } catch (e) {
        return trimmed;
      }
    }
    return trimmed;
  }
  return v;
}

// Watchface (appType: "watchface"): the manifest's module.watchface.path
// points here. All the static art (case, panels, map, tick ring, labels) is
// baked into background.png; only the dynamic readouts below are widgets.
WatchFace({
  w: {},
  tickTimer: { id: null },
  showWeather: true,
  clockFormat: DEFAULT_CLOCK_FORMAT,
  // Shared object survives Zepp's separate lifecycle/callback receivers.
  worldClockState: {
    sensor: null, selection: null, error: null, label: null,
    scrollStart: 0, frame: null, curved: null,
    mapKey: null, mapLongitude: null, mapError: null,
  },

  onInit() {
    logger.log("onInit");
    this.showWeather = readSetting(KEY_SHOW_WEATHER, "1") !== "0";
    this.clockFormat = normalizeClockFormat(
      readSetting(KEY_CLOCK_FORMAT, DEFAULT_CLOCK_FORMAT),
      DEFAULT_CLOCK_FORMAT
    );
    this.worldClockState.selection = new WorldClockSelection();
    this.worldClockState.error = null;
    this.worldClockState.label = null;
    this.worldClockState.frame = null;
    this.worldClockState.curved = null;
    this.worldClockState.mapKey = null;
    this.worldClockState.mapLongitude = null;
    this.worldClockState.mapError = null;
  },

  build() {
    logger.log("build");
    this.createWidgets();
    this.refreshWeather();
    this.updateBattery();
    this.tick();
    this.tickTimer.id = createTimer(1000, 1000, () => this.tick(), {});
  },

  createWidgets() {
    const w = this.w;

    w.background = hmUI.createWidget(hmUI.widget.IMG, BACKGROUND);
    w.worldMapLine = hmUI.createWidget(hmUI.widget.FILL_RECT, WORLD_MAP_LINE);
    w.worldMapLine.setProperty(hmUI.prop.VISIBLE, false);

    // Right analog dial: thin inner seconds ring, then hour/minute/second
    // hands (rotated in tick), then the centre cap on top.
    w.secondRing = hmUI.createWidget(hmUI.widget.ARC, SECOND_RING);
    w.hourHand = hmUI.createWidget(hmUI.widget.IMG, HOUR_HAND);
    w.minuteHand = hmUI.createWidget(hmUI.widget.IMG, MINUTE_HAND);
    w.secondHand = hmUI.createWidget(hmUI.widget.IMG, SECOND_HAND);
    w.centerDot = hmUI.createWidget(hmUI.widget.FILL_RECT, CENTER_DOT);
    w.worldCity = hmUI.createWidget(hmUI.widget.TEXT, WORLD_CITY_TEXT);
    w.worldCityGlyphs = WORLD_CITY_GLYPHS.map(layout => hmUI.createWidget(hmUI.widget.IMG, layout));
    w.worldCityTap = hmUI.createWidget(hmUI.widget.BUTTON, {
      ...WORLD_CITY_TAP,
      click_func: () => this.updateAnalog(new Date(), true),
    });

    // Top-left date + weather.
    w.date = hmUI.createWidget(hmUI.widget.TEXT, DATE_TEXT);
    w.weatherIcon = hmUI.createWidget(hmUI.widget.TEXT, WEATHER_ICON);
    w.weatherTemp = hmUI.createWidget(hmUI.widget.TEXT, WEATHER_TEMP);

    // Bottom panel: cell dividers, then the big time with its ghost layer
    // behind it, day-of-week, clock-format marker and seconds.
    w.dividerH = hmUI.createWidget(hmUI.widget.FILL_RECT, DIVIDER_H);
    w.dividerV = hmUI.createWidget(hmUI.widget.FILL_RECT, DIVIDER_V);
    w.timeGhost = hmUI.createWidget(hmUI.widget.TEXT, TIME_GHOST);
    w.time = hmUI.createWidget(hmUI.widget.TEXT, TIME_TEXT);
    w.day = hmUI.createWidget(hmUI.widget.TEXT, DAY_TEXT);
    w.h24 = hmUI.createWidget(hmUI.widget.TEXT, H24_TEXT);
    w.sec = hmUI.createWidget(hmUI.widget.TEXT, SEC_TEXT);

    // Bottom-left cell: watch battery pictograph + percentage.
    w.battBody = hmUI.createWidget(hmUI.widget.STROKE_RECT, BATT_BODY);
    w.battTip = hmUI.createWidget(hmUI.widget.FILL_RECT, BATT_TIP);
    w.battFill = hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: BATT_FILL_X,
      y: BATT_FILL_Y,
      w: 1,
      h: BATT_FILL_H,
      color: COLOR_INK,
    });
    w.battText = hmUI.createWidget(hmUI.widget.TEXT, BATT_TEXT);

    // Bottom-right cell: daily step count.
    w.stepIcon = hmUI.createWidget(hmUI.widget.IMG, STEP_ICON);
    w.stepValue = hmUI.createWidget(hmUI.widget.TEXT, STEP_VALUE);
  },

  // Runs once a second: digital time, seconds, date, day, analog hands and
  // the step count. Battery is refreshed each minute and weather every ten
  // minutes (neither changes fast enough to warrant every tick).
  tick() {
    const now = new Date();
    const w = this.w;
    const h24 = now.getHours();
    const m = now.getMinutes();
    const s = now.getSeconds();

    const clockFormat = normalizeClockFormat(this.clockFormat, DEFAULT_CLOCK_FORMAT);
    w.time.setProperty(hmUI.prop.TEXT, formatDigitalTime(h24, m, clockFormat));
    w.h24.setProperty(
      hmUI.prop.TEXT,
      clockFormat === CLOCK_FORMAT_24 ? "24H" : "12H"
    );
    w.sec.setProperty(hmUI.prop.TEXT, pad2(s));
    w.date.setProperty(
      hmUI.prop.TEXT,
      `${MONTHS[now.getMonth()]} ${pad2(now.getDate())}`
    );
    w.day.setProperty(hmUI.prop.TEXT, DAYS3[now.getDay()]);

    this.updateAnalog(now);

    let steps = 0;
    try {
      const v = new Step().getCurrent();
      if (typeof v === "number" && v >= 0) steps = Math.round(v);
    } catch (e) {
      logger.log(`step read failed: ${e}`);
    }
    w.stepValue.setProperty(hmUI.prop.TEXT, steps >= 100000 ? "99999+" : `${steps}`);

    if (s % 10 === 0) {
      this.updateBattery();
    }
    if (s === 0 && m % 10 === 0) {
      this.refreshWeather();
    }
  },

  updateAnalog(now, advance = false) {
    const state = this.worldClockState;
    let hour = now.getHours();
    let minute = now.getMinutes();
    let label = WORLD_CLOCK_LOCAL_LABEL;
    let selectedCity = null;
    try {
      if (!state.sensor) state.sensor = new WorldClock();
      const city = state.selection.read(state.sensor, advance);
      if (city) {
        hour = city.hour;
        minute = city.minute;
        label = city.city;
        selectedCity = city;
      }
      if (state.error !== null) logger.log("world clock recovered");
      state.error = null;
    } catch (e) {
      const message = String(e);
      if (message !== state.error) logger.log(`world clock read failed: ${message}`);
      state.error = message;
      label = WORLD_CLOCK_ERROR_LABEL;
    }
    this.updateWorldMap(selectedCity);
    const w = this.w;
    w.hourHand.setProperty(hmUI.prop.ANGLE, (hour % 12) * 30 + minute * 0.5);
    w.minuteHand.setProperty(hmUI.prop.ANGLE, minute * 6);
    w.secondHand.setProperty(hmUI.prop.ANGLE, now.getSeconds() * 6);
    if (label !== state.label) {
      state.label = label;
      state.scrollStart = now.getTime();
    }
    const frame = worldCityFrame(label, (now.getTime() - state.scrollStart) / 1000);
    if (frame.text !== state.frame || frame.curved !== state.curved) {
      if (!frame.curved || state.curved !== true) {
        w.worldCity.setProperty(hmUI.prop.TEXT, frame.curved ? "" : frame.text);
      }
      w.worldCityGlyphs.forEach((glyph, index) => {
        const visible = frame.curved && index < frame.text.length;
        glyph.setProperty(hmUI.prop.VISIBLE, visible);
        if (visible) {
          glyph.setProperty(hmUI.prop.MORE, {
            ...worldCityGlyphLayout(index, frame.text.length),
            src: `city-glyphs/${frame.text.charCodeAt(index)}.png`,
          });
        }
      });
      state.frame = frame.text;
      state.curved = frame.curved;
    }
  },

  updateWorldMap(city) {
    const state = this.worldClockState;
    const key = city ? JSON.stringify([city.cityCode, city.city]) : null;
    if (key === state.mapKey) return;
    const longitude = city ? city.location.longitude : null;
    const error = city ? city.location.error : null;
    if (error !== state.mapError) {
      if (error) logger.log(`world map unavailable: ${error}`);
      else if (city) logger.log("world map recovered");
    }
    const line = this.w.worldMapLine;
    if (longitude !== null) line.setProperty(hmUI.prop.MORE, worldMapLineLayout(longitude));
    line.setProperty(hmUI.prop.VISIBLE, longitude !== null);
    state.mapKey = key;
    state.mapLongitude = longitude;
    state.mapError = error;
  },

  updateBattery() {
    const w = this.w;
    let pct = null;
    try {
      // Read from a FRESH Battery instance each time: on this device a Battery
      // created/cached right after the Weather sensor reports invalid data,
      // but a fresh instance reliably returns the level. Guard with `v >= 0`
      // (also excludes NaN) since isFinite() isn't in this JS runtime.
      const v = new Battery().getCurrent();
      if (typeof v === "number" && v >= 0) {
        pct = Math.round(v);
        if (pct > 100) pct = 100;
      }
    } catch (e) {
      logger.log(`battery read failed: ${e}`);
    }
    if (pct === null) {
      w.battText.setProperty(hmUI.prop.TEXT, "--%");
      return;
    }
    w.battText.setProperty(hmUI.prop.TEXT, `${pct}%`);
    try {
      w.battFill.setProperty(hmUI.prop.MORE, {
        x: BATT_FILL_X,
        y: BATT_FILL_Y,
        w: Math.max(1, Math.round((BATT_FILL_MAX_W * pct) / 100)),
        h: BATT_FILL_H,
        color: COLOR_INK,
      });
    } catch (e) {
      logger.log(`battery fill failed: ${e}`);
    }
  },

  // Pulls once from the on-device Weather sensor (backed by data the Zepp app
  // already syncs to the watch). Shows a DSEGWeather icon + today's high, or
  // hides the row if weather is disabled/unavailable.
  refreshWeather() {
    const w = this.w;
    if (!this.showWeather) {
      w.weatherIcon.setProperty(hmUI.prop.TEXT, "");
      w.weatherTemp.setProperty(hmUI.prop.TEXT, "");
      return;
    }
    try {
      const weather = new Weather();
      const { forecastData } = weather.getForecast();
      const today = forecastData && forecastData.data && forecastData.data[0];
      if (!today) {
        w.weatherIcon.setProperty(hmUI.prop.TEXT, "");
        w.weatherTemp.setProperty(hmUI.prop.TEXT, "");
        return;
      }
      w.weatherIcon.setProperty(hmUI.prop.TEXT, WEATHER_GLYPH[today.index] || "2");
      w.weatherTemp.setProperty(
        hmUI.prop.TEXT,
        `${Math.round(today.high)}\u00B0C`
      );
    } catch (e) {
      logger.log(`weather unavailable: ${e}`);
      w.weatherIcon.setProperty(hmUI.prop.TEXT, "");
      w.weatherTemp.setProperty(hmUI.prop.TEXT, "");
    }
  },

  onDestroy() {
    logger.log("onDestroy");
    if (this.tickTimer.id !== null) {
      stopTimer(this.tickTimer.id);
      this.tickTimer.id = null;
    }
    const state = this.worldClockState;
    if (state.sensor) {
      try {
        state.sensor.destroy();
      } catch (e) {
        logger.log(`world clock cleanup failed: ${e}`);
      }
      state.sensor = null;
    }
  },
});
