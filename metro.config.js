const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

// Ensure packages installed at project root are resolvable from inside node_modules
config.resolver.extraNodeModules = {
  "react-native-svg": path.resolve(__dirname, "node_modules/react-native-svg"),
  "react-native-linear-gradient": path.resolve(__dirname, "node_modules/react-native-linear-gradient"),
};

module.exports = withNativeWind(config, { input: "./global.css" });
