// Runs ESLint on an experiment's sources. Findings are warnings: they are
// reported and never fail a build.
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ESLINT = path.join(path.dirname(require.resolve("eslint/package.json")), "bin", "eslint.js");

function lint(expPath, logFile) {
  // ESLint ignores files outside its working directory, so it runs from the
  // experiment's folder.
  const result = spawnSync(
    process.execPath,
    [ESLINT, "-c", path.join(__dirname, "eslint.config.js"), "--no-error-on-unmatched-pattern", "."],
    { cwd: expPath, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }
  );
  const report = `${result.stdout || ""}${result.stderr || ""}`;
  if (logFile) {
    fs.writeFileSync(logFile, report);
  } else {
    process.stdout.write(report);
  }
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`ESLint could not run:\n${report.slice(-500)}`);
  }
}

module.exports = { lint };
