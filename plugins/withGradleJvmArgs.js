const { withGradleProperties } = require("@expo/config-plugins");

const DEFAULT_JVM_ARGS = "-Xmx3072m -XX:MaxMetaspaceSize=1024m";

module.exports = function withGradleJvmArgs(
  config,
  { jvmArgs = DEFAULT_JVM_ARGS } = {}
) {
  return withGradleProperties(config, (mod) => {
    const existing = mod.modResults.find(
      (item) => item.type === "property" && item.key === "org.gradle.jvmargs"
    );

    if (existing) {
      existing.value = jvmArgs;
    } else {
      mod.modResults.push({
        type: "property",
        key: "org.gradle.jvmargs",
        value: jvmArgs,
      });
    }

    return mod;
  });
};
