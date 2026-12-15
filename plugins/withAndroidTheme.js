// Android only: the native theme's colors, which JS can't reach.
// - colorAccent: the system date dialog (@react-native-community/datetimepicker)
//   draws its header and selected day in it, and without one AppCompat falls
//   back to teal. Ink on paper, night text on night, like the tab bar's
//   selected tab.
// - android:windowBackground: what the window shows between the splash and the
//   first React frame (and behind any frame that hasn't drawn). Without it
//   that gap is black; paper or night makes the splash run straight into the
//   app.
// Values come from constants/theme.ts (lightColors/darkColors text and
// background); keep them in step. values-night picks the dark pair, so it
// follows the system theme like userInterfaceStyle "automatic".
const { AndroidConfig, withAndroidColors, withAndroidColorsNight, withAndroidStyles } = require("expo/config-plugins");

const LIGHT = { accent: "#23222B", background: "#FBF7F2" };
const DARK = { accent: "#F5F0EB", background: "#0E0B0A" };

const ACCENT = "colorAccent";
const BACKGROUND = "activityBackground";

function assignColors(xml, palette) {
  xml = AndroidConfig.Colors.assignColorValue(xml, { name: ACCENT, value: palette.accent });
  return AndroidConfig.Colors.assignColorValue(xml, { name: BACKGROUND, value: palette.background });
}

module.exports = function withAndroidTheme(config) {
  config = withAndroidColors(config, (cfg) => {
    cfg.modResults = assignColors(cfg.modResults, LIGHT);
    return cfg;
  });
  config = withAndroidColorsNight(config, (cfg) => {
    cfg.modResults = assignColors(cfg.modResults, DARK);
    return cfg;
  });
  return withAndroidStyles(config, (cfg) => {
    const parent = AndroidConfig.Styles.getAppThemeGroup();
    let xml = cfg.modResults;
    xml = AndroidConfig.Styles.assignStylesValue(xml, { add: true, parent, name: ACCENT, value: `@color/${ACCENT}` });
    xml = AndroidConfig.Styles.assignStylesValue(xml, {
      add: true,
      parent,
      name: "android:windowBackground",
      value: `@color/${BACKGROUND}`,
    });
    cfg.modResults = xml;
    return cfg;
  });
};
