const path = require("path");

module.exports = {
  testEnvironment: "node",
  roots: [path.resolve(__dirname, "security")],
  testMatch: ["**/*.test.js"],
  moduleDirectories: [
    "node_modules",
    path.resolve(__dirname, "../BACKEND/node_modules"),
  ],
  verbose: true,
};
