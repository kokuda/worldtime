import {
  CLOCK_FORMAT_12,
  CLOCK_FORMAT_24,
  DEFAULT_CLOCK_FORMAT,
} from "./config/constants";

const QUOTED_VALUE = /^"(.*)"$/;

// Phone settings can arrive as raw strings, numbers, or JSON-quoted strings.
// Only the two supported canonical values are accepted; everything else uses
// the explicit 12-hour default.
export function normalizeClockFormat(value, fallback = DEFAULT_CLOCK_FORMAT) {
  let candidate = value;
  for (let i = 0; i < 2 && typeof candidate === "string"; i += 1) {
    const trimmed = candidate.trim();
    const quoted = trimmed.match(QUOTED_VALUE);
    if (!quoted) {
      candidate = trimmed;
      break;
    }
    try {
      candidate = JSON.parse(trimmed);
    } catch (e) {
      candidate = trimmed;
      break;
    }
  }

  if (candidate === CLOCK_FORMAT_12 || candidate === 12 ||
      (typeof candidate === "string" &&
        ["12h", "12-hour", "12 hour"].includes(candidate.toLowerCase()))) {
    return CLOCK_FORMAT_12;
  }
  if (candidate === CLOCK_FORMAT_24 || candidate === 24 ||
      (typeof candidate === "string" &&
        ["24h", "24-hour", "24 hour"].includes(candidate.toLowerCase()))) {
    return CLOCK_FORMAT_24;
  }
  return fallback === CLOCK_FORMAT_24 ? CLOCK_FORMAT_24 : CLOCK_FORMAT_12;
}

function pad2(value) {
  return value < 10 ? `0${value}` : `${value}`;
}

export function formatDigitalTime(hour, minute, clockFormat) {
  const h = Number.isFinite(Number(hour)) ? Number(hour) : 0;
  const m = Number.isFinite(Number(minute)) ? Number(minute) : 0;
  const hour24 = ((Math.trunc(h) % 24) + 24) % 24;
  const minuteValue = Math.max(0, Math.min(59, Math.trunc(m)));
  const normalized = normalizeClockFormat(clockFormat);
  const displayHour = normalized === CLOCK_FORMAT_24
    ? hour24
    : (hour24 % 12 || 12);
  return `${pad2(displayHour)}:${pad2(minuteValue)}`;
}
