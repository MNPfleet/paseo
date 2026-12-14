const { withAndroidManifest } = require("expo/config-plugins");

const ASSIST = "android.intent.action.ASSIST";

function hasAssistFilter(activity) {
  return (activity["intent-filter"] ?? []).some((filter) =>
    (filter.action ?? []).some((action) => action.$?.["android:name"] === ASSIST),
  );
}

/**
 * Lets Android offer Paseo as the digital assistant, so the earbud assistant gesture launches it.
 * `src/voice/assist-launch.tsx` then opens the last session and starts voice mode.
 */
module.exports = function withAssistIntent(appConfig) {
  return withAndroidManifest(appConfig, (config) => {
    const activity = config.modResults.manifest.application?.[0]?.activity?.find(
      (item) => item.$?.["android:name"] === ".MainActivity",
    );
    if (!activity) throw new Error("Assist intent requires the app's MainActivity");
    if (!hasAssistFilter(activity)) {
      activity["intent-filter"] = [
        ...(activity["intent-filter"] ?? []),
        {
          action: [{ $: { "android:name": ASSIST } }],
          category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
        },
      ];
    }
    return config;
  });
};
