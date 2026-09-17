function pad2(value) {
  return value < 10 ? `0${value}` : `${value}`;
}

export function formatDigitalTime(hour, minute, use24Hour) {
  const h = Number.isFinite(Number(hour)) ? Number(hour) : 0;
  const m = Number.isFinite(Number(minute)) ? Number(minute) : 0;
  const hour24 = ((Math.trunc(h) % 24) + 24) % 24;
  const minuteValue = Math.max(0, Math.min(59, Math.trunc(m)));
  const displayHour = use24Hour ? hour24 : (hour24 % 12 || 12);
  return `${pad2(displayHour)}:${pad2(minuteValue)}`;
}
