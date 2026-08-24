const { withAppBuildGradle } = require("@expo/config-plugins");

module.exports = function withAbiFilters(config, { abis = ["arm64-v8a"] } = {}) {
  return withAppBuildGradle(config, (config) => {
    if (config.modResults.contents.includes("abiFilters")) return config;
    config.modResults.contents = config.modResults.contents.replace(
      /defaultConfig\s*\{/,
      `defaultConfig {\n        ndk {\n            abiFilters ${abis.map((a) => `"${a}"`).join(", ")}\n        }`
    );
    return config;
  });
};
