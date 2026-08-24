module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ["babel-preset-expo", { jsxImportSource: "nativewind" }],
      "nativewind/babel",
    ],
    plugins: [
      // Inlines .sql file contents as string literals at build time,
      // which is what drizzle-orm/expo-sqlite/migrator expects.
      ["inline-import", { extensions: [".sql"] }],
    ],
  };
};
