const path = require("path");

module.exports = {
  testEnvironment: "node",
  roots: [path.resolve(__dirname, "zap")],
  testMatch: ["**/zap-dast.test.js"],
  verbose: true,
};
