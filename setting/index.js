// Settings page shown in the Zepp phone app. Currently exposes a single
// toggle for whether the local weather row is shown on the watchface.
//
// A secondary "World Time" city/UTC-offset setting used to live here; it was
// removed when the bottom-right cell became a step counter. It can be added
// back later if a world-time readout returns to the face.
const KEY_SHOW_WEATHER = "SHOW_WEATHER";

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
            "Weather comes from the on-device Weather sensor, synced by the " +
              "Zepp app for your current location \u2014 no extra setup needed.",
          ]
        ),
      ]
    );
  },
});
