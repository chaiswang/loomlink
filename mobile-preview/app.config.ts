import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "MarketMate Preview",
  slug: "loomlink-android-preview",
  scheme: "loomlink-preview",
  version: "1.0.0",
  orientation: "portrait",
  userInterfaceStyle: "light",
  icon: "./assets/images/icon.png",
  android: {
    package: "com.loomlink.preview",
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
      backgroundColor: "#FFFFFF",
    },
  },
  ios: { bundleIdentifier: "com.loomlink.preview", supportsTablet: false },
  web: { bundler: "metro", favicon: "./assets/images/favicon.png" },
  plugins: [
    "expo-router",
    "expo-asset",
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        imageWidth: 140,
        resizeMode: "contain",
        backgroundColor: "#FFFFFF",
      },
    ],
  ],
  extra: {
    appSlug: "loomlink-android-preview",
    mode: "offline-review-snapshot",
  },
};
export default config;
