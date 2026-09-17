// Settings page shown in the Zepp phone app. Values are persisted in
// settingsStorage and mirrored to the watchface's storage by Zepp OS.
import {
  KEY_SHOW_WEATHER,
  KEY_CLOCK_FORMAT,
  CLOCK_FORMAT_12,
  CLOCK_FORMAT_24,
  DEFAULT_CLOCK_FORMAT,
} from "../utils/config/constants";
import { normalizeClockFormat } from "../utils/time-format";

AppSettingsPage({
  state: {},

  build(props) {
    const showWeather = props.settingsStorage.getItem(KEY_SHOW_WEATHER) !== "0";
    const clockFormat = normalizeClockFormat(
      props.settingsStorage.getItem(KEY_CLOCK_FORMAT),
      DEFAULT_CLOCK_FORMAT
    );

    return Section(
      {
        style: { padding: "16px" },
      },
      [
        Text(
          {
            style: {
              fontSize: "22px",
              fontWeight: "bold",
              marginBottom: "8px",
            },
          },
          ["Worldtime Watchface"]
        ),
        Switch({
          checked: showWeather,
          label: "Show local weather",
          onChange: (checked) => {
            props.settingsStorage.setItem(
              KEY_SHOW_WEATHER,
              checked ? "1" : "0"
            );
          },
        }),
        Switch({
          checked: clockFormat === CLOCK_FORMAT_24,
          label: "Use 24-hour clock",
          onChange: (checked) => {
            props.settingsStorage.setItem(
              KEY_CLOCK_FORMAT,
              checked ? CLOCK_FORMAT_24 : CLOCK_FORMAT_12
            );
          },
        }),
        Text(
          {
            style: {
              fontSize: "12px",
              color: "#999999",
              marginTop: "16px",
            },
          },
          [
            "The clock defaults to 12-hour time. Weather comes from the " +
              "on-device Weather sensor, synced by the Zepp app for your " +
              "current location \u2014 no extra setup needed.",
          ]
        ),
      ]
    );
  },
});
