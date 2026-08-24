const { withMainActivity } = require("@expo/config-plugins");

module.exports = function withFlagSecure(config) {
  return withMainActivity(config, (mod) => {
    let { contents } = mod.modResults;

    if (contents.includes("FLAG_SECURE")) return mod;

    // Add WindowManager import next to the Bundle import (or after any android import as fallback)
    if (contents.includes("import android.os.Bundle")) {
      contents = contents.replace(
        "import android.os.Bundle",
        "import android.os.Bundle\nimport android.view.WindowManager"
      );
    } else {
      // Insert after the last `import android.*` line
      contents = contents.replace(
        /(import android\.[^\n]+)(\n(?!import android\.))/,
        "$1\nimport android.view.WindowManager$2"
      );
    }

    // Match super.onCreate(null) OR super.onCreate(savedInstanceState)
    // Capture leading whitespace so inserted line matches existing indentation
    contents = contents.replace(
      /^([ \t]*)super\.onCreate\([^)]*\)/m,
      (match, indent) =>
        `${indent}window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)\n${match}`
    );

    mod.modResults.contents = contents;
    return mod;
  });
};
