// Release builds are signed with the Ougi release key when OUGI_KEYSTORE_* is set
// (CI and local release builds); otherwise they fall back to the debug key.
// Updates only install over an APK signed with the same key (task 02, T06).
const { withAppBuildGradle } = require("expo/config-plugins");

const RELEASE_CONFIG = `
        release {
            if (System.getenv("OUGI_KEYSTORE_PATH")) {
                storeFile file(System.getenv("OUGI_KEYSTORE_PATH"))
                storePassword System.getenv("OUGI_KEYSTORE_PASSWORD")
                keyAlias System.getenv("OUGI_KEY_ALIAS")
                keyPassword System.getenv("OUGI_KEY_PASSWORD")
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, cfg => {
    let gradle = cfg.modResults.contents;
    if (!gradle.includes('System.getenv("OUGI_KEYSTORE_PATH")')) {
      gradle = gradle.replace(/signingConfigs \{\n/, match => match + RELEASE_CONFIG.slice(1) + "\n");
      gradle = gradle.replace(
        /(release \{[^}]*?)signingConfig signingConfigs\.debug/,
        '$1signingConfig System.getenv("OUGI_KEYSTORE_PATH") ? signingConfigs.release : signingConfigs.debug',
      );
    }
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
