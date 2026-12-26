// Checks an experiment's descriptor and assessment files with
// validation/validate.js. Findings go to the console or to a log file that the
// validation tool reads. Each function returns false if there were findings.
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const Config = require("../config.js");
const { ContentTypes } = require("../enums.js");
const log = require("../logger.js");

const VALIDATE = path.resolve(__dirname, "../validation/validate.js");
// validate.js exits with this code when a file is invalid. Any other failure
// means that the check itself did not run.
const INVALID = 2;

function report(text, logFile) {
  if (logFile) {
    fs.appendFileSync(logFile, text);
  } else {
    process.stdout.write(text);
  }
}

function validateFile(file, logFile, ...options) {
  const result = spawnSync(process.execPath, [VALIDATE, "-f", file, ...options], { encoding: "utf8" });
  report(result.stdout || "", logFile);
  if (result.status !== 0 && result.status !== INVALID) {
    throw new Error(`Could not validate ${file}: ${result.stderr || result.error}`);
  }
  return result.status === 0;
}

function assessmentPaths(src, units) {
  return units.flatMap((unit) => {
    if (unit["unit-type"] === "lu") {
      return assessmentPaths(path.resolve(src, unit.basedir), unit.units);
    }
    const type = unit["content-type"];
    return type === ContentTypes.ASSESMENT || type === ContentTypes.ASSESSMENT
      ? [path.resolve(src, unit.source)]
      : [];
  });
}

// Builds use the default descriptor for an experiment that has none.
const DEFAULT_DESCRIPTOR = path.resolve(Config.PROJECT_ROOT, Config.Experiment.default_descriptor);

function descriptorPath(src) {
  const own = path.resolve(src, Config.Experiment.descriptor_name);
  return fs.existsSync(own) ? own : DEFAULT_DESCRIPTOR;
}

function validateDescriptor(src, logFile) {
  const file = descriptorPath(src);
  // validate.js finds the schema by file name, which the default doesn't share.
  const options = file === DEFAULT_DESCRIPTOR ? ["-c", Config.Experiment.descriptor_name] : [];
  return validateFile(file, logFile, ...options);
}

function validateAssessments(src, logFile) {
  const expPath = path.resolve(src, Config.Experiment.exp_dir);
  const descriptor = JSON.parse(fs.readFileSync(descriptorPath(src), "utf8"));
  return assessmentPaths(expPath, descriptor.units).map((file) => {
    if (!fs.existsSync(file)) {
      log.error(`Assessment file ${file} does not exist`);
      return false;
    }
    report(`=${file.replace(expPath, "")}\n`, logFile);
    return validateFile(file, logFile, "-c", "assessment");
  }).every(Boolean);
}

module.exports = { validateAssessments, validateDescriptor, validateFile };
