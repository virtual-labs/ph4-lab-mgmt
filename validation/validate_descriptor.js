const Ajv = require('ajv');
const addFormats = require("ajv-formats");
const { default: chalk } = require('chalk');
const path = require('path');

function reportJSONError(error) {
  console.log(`Error detected in ${chalk.blue.italic("lab-descriptor.json")}`);

  if (error.keyword === 'additionalProperties') {
    const msg = `please remove: ${error.params.additionalProperty}`;
    logError(error.instancePath, msg);
  }
  else {
    logError(error.instancePath, error.message);
  }
}

function logError(dataPath, textMsg) {
  const delim = ` ${chalk.yellow("\u203a")} `;
  const msg = `   ${chalk.yellow(textMsg)}`;
  const dp = dataPath && dataPath.replace(/\./g, delim);
  dp && console.log(`\n${dp}`);
  console.log(`${msg}\n`);
}


function validateLabDescriptor(lab_descriptor_path) {
  const validator = new Ajv();
  addFormats(validator);
  const validate = validator.compile(require("./schemas/labDescSchema.json"));
  const valid = validate(require(lab_descriptor_path));

  if (!valid) {
    for (const error of validate.errors) {
      reportJSONError(error);
    }
    return false;
  }
  return true;
}


module.exports = {
  validateLabDescriptor,
};


/*
  node validate_descriptor.js <path/to/lab>
*/
if (require.main === module) {
  if (process.argv[2]) {
    if (!validateLabDescriptor(path.resolve(process.argv[2], "lab-descriptor.json"))) {
      process.exitCode = 1;
    }
  } else {
    logError("", "Please provide the path of the Lab base directory");
    process.exitCode = 1;
  }
}
