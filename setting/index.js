// Settings page shown in the Zepp phone app. Values are persisted in
// settingsStorage and mirrored to the watchface's storage by Zepp OS.
import {
  KEY_SHOW_WEATHER,
} from "../utils/config/constants";

AppSettingsPage({
  state: {},

  build(props) {
    const showWeather = props.settingsStorage.getItem(KEY_SHOW_WEATHER) !== "0";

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
        Text(
          {
            style: {
              fontSize: "12px",
              color: "#999999",
              marginTop: "16px",
            },
          },
          [
              "Time format follows the watch system setting under Watch Face " +
                "and Time. Weather comes from the on-device Weather sensor, " +
                "synced by the Zepp app for your current location \u2014 no " +
                "extra setup needed.",
          ]
        ),
      ]
    );
  },
});
