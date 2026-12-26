#!/usr/bin/env node
// Older versions of Node cannot load some of the packages.
if (!process.features.require_module) {
  console.error(`This tool needs Node ${require("./package.json").engines.node}, not ${process.version}`);
  process.exit(1);
}

const fs = require("fs");
const { spawn } = require("child_process");
const { BuildEnvs, validBuildEnv, DeveloperInstitutes } = require("./enums.js");
const { run } = require("./exp_build/exp_gen.js");
const minimist = require("minimist");
const Config = require("./config.js");
const path = require("path");
const log = require("./logger");
const SharedAssets = require("./shared_assets.js");
const { lint } = require("./exp_build/lint.js");
const { validateAssessments, validateDescriptor } = require("./exp_build/validator.js");
const { buildLab, deployLab, validation } = require("./lab_build/lab_gen.js");
// Build/run
// Flags = clean build, with plugin, without plugin, validation on off, also deploy locally

function helper() {
  console.log("Usage: node main.js [mode] [options]");
  console.log("Modes:");
  console.log("  build                Build the experiment");
  console.log("  validate             Validate the code and content");
  console.log("  clean                Clean the build and plugins");
  console.log("  deploy               Deploy the experiment locally");
  console.log("  buildLab             Build the lab");
  console.log("  deployLab            Deploy the lab locally");
  console.log("  exportAssets         Write the shared assets to a folder, to publish them");
  console.log("  checkAssets          Check that the shared assets are published");
  console.log("\n");
  console.log("Common Options:");
  console.log("  --src       path to the experiment, default is parent directory");
  console.log("  --debug     enable debug mode");
  console.log("  --help      display help for command");
  console.log("\n");
  console.log("Mode: build");
  console.log("Usage: build [options]");
  console.log("Options:");
  console.log("  --clean              clean build folder");
  console.log("  --validateEslint     validate the code using eslint");
  console.log("  --validateExpDesc    validate the experiment description and assessment files");
  console.log("  --disablePlugin      disable the plugins");
  console.log("  --disableAnalytics   disable the analytics configuration");
  console.log("  --disableAuth        leave out the Virtual Labs sign-in widget (docs/auth.md)");
  console.log("  --deploy             deploy the experiment locally");
  console.log("  --env                environment to build the experiment");
  console.log("  --assets             cdn: link to the shared assets (default for production)");
  console.log("                       local: put a copy in the build (default otherwise)");
  console.log("\n");
  console.log("Mode: Validate");
  console.log("Usage: validate [options]");
  console.log("Options:");
  console.log("  --validateEslint     validate the code using eslint");
  console.log("  --validateExpDesc    validate the experiment description and assessment files");
  console.log("  --strict             exit with an error if a file is invalid");
  console.log("\n");
  console.log("Mode: clean");
  console.log("Usage: clean");
  console.log("\n");
  console.log("Mode: deploy");
  console.log("Usage: deploy");
  console.log("\n");
  console.log("Mode: buildLab");
  console.log("Usage: buildLab [options]");
  console.log("Options:");
  console.log("  --src       path to the lab, default is parent directory");
  console.log("  --deploy    deploy the lab locally");
  console.log("  --release   release type of the lab, default is minor");
  console.log("\n");
  console.log("Mode: exportAssets");
  console.log("Usage: exportAssets [options]");
  console.log("Options:");
  console.log("  --dest      folder to write to, default is dist/shared-assets");
  console.log("\n");
  console.log("Mode: deployLab");
  console.log("Usage: deployLab [options]");
  console.log("Options:");
  console.log("  --src       path to the lab, default is parent directory");
  console.log("  --release   release type of the lab, default is minor");
  console.log("\n");
}


function build(
  isClean,
  isESLINT,
  isExpDesc,
  isDeploy,
  isPlugin,
  src,
  build_options
) {
  if (isClean) {
    log.debug("Cleaning build folder");
    clean(src);
  }

  build_options.isValidate = isESLINT || isExpDesc;
  build_options.isESLINT = isESLINT;
  build_options.isExpDesc = isExpDesc;

  // Create build folder
  // shell.mkdir(path.resolve(src, Config.Experiment.build_dir));
  // if (!fs.existsSync(bp)) {
  //   fs.mkdirSync(bp);
  // }

  // run

  const default_lab_data = {};

  const paths = path.resolve(src).split(path.sep);
  const base = paths[paths.length - 1];

  // Get the experiment name and developer institute name from the repo name of the
  //  format exp-<expName>-<devInstituteName> e.g. exp-geometry-optimization-molecules-iiith
  const path_name_regex = /exp-(?<expName>[\w-]+)-(?<devInstituteName>\w+)$/i;
  const match = base.match(path_name_regex);

  if (match && match.groups) {
    default_lab_data.exp_short_name = match.groups.expName;
    default_lab_data.collegeName = match.groups.devInstituteName.toUpperCase();
    // The following change is needed as the Dayalbagh repo are created with a 
    // suffix dei whereas the institute code is DLBG and Amrata University
    // repos are created with suffix AU. This was causing incorrect
    // labelling of bugs reported in the testing builds
    if (default_lab_data.collegeName === 'DEI') {
      default_lab_data.collegeName = 'DLBG';
    } else if (default_lab_data.collegeName === 'AU') {
      default_lab_data.collegeName = 'AMRT';
    } else if (!DeveloperInstitutes.includes(default_lab_data.collegeName)) {
      default_lab_data.collegeName = 'UNSPECIFIED';
    }
    default_lab_data.phase = "Testing";
    default_lab_data.lab = "Virtual Lab";
    default_lab_data.lab_display_name = "Virtual Lab Display Name";
    default_lab_data.broadArea = { name: "Test" };
  } else {
    log.error("No match found");
  }

  if (!build_options.vlabsEnv.expDeployBaseDir) {
    if (build_options.env == BuildEnvs.TESTING) {
      build_options.expDeployBaseDir = '/' + base;
    } else {
      build_options.expDeployBaseDir = '/';
    }
  }

  if (isPlugin) {
    build_options.plugins = true;
  } else {
    build_options.plugins = false;
  }
  run(src, default_lab_data, build_options);

  if (isDeploy) {
    log.debug("Deploying after building locally");
    deployLocal(src);
  }
}

// Validate
// 1.eslint
// 2. exp desc
// Returns false if the descriptor or an assessment file is invalid. ESLint's
// findings are only warnings.
function validate(isESLINT, isExpDesc, src) {
  let isValid = true;
  if (isESLINT) {
    log.debug("Validating with eslint");
    lint(path.resolve(src, Config.Experiment.exp_dir));
  }
  if (isExpDesc) {
    log.debug("Validating experiment descriptor");
    isValid = validateDescriptor(src);
    log.debug("Validating Assessment files");
    isValid = validateAssessments(src) && isValid;
  }
  return isValid;
}

// Clean
function clean(src) {
  // Check if build exists
  fs.rmSync(path.resolve(src, Config.Experiment.build_dir), { recursive: true, force: true });
  fs.rmSync("./plugins", { recursive: true, force: true });
  log.debug("Cleaned build folder");
}

// Deploy Locally
function deployLocal(src) {
  // Check if build exists
  const bp = path.resolve(src, Config.Experiment.build_dir);
  if (fs.existsSync(bp)) {
    log.debug("Deploying locally");
    const server = require.resolve("http-server/bin/http-server");
    spawn(process.execPath, [server, bp, "-p", "0", "-c-1", "--no-dotfiles", "-o", "/index.html"], {
      stdio: "inherit",
    });
  } else {
    throw new Error("Build does not exist, build first");
  }
}

function readEnvVars() {
  const vlabsEnv = {};

  vlabsEnv.expDeployBaseDir = process.env.VLAB_EXP_DEPLOY_BASE;
  vlabsEnv.labDeployBaseDir = process.env.VLAB_LAB_DEPLOY_BASE;

  return vlabsEnv;
}

// buildOptions reads the options that lab and experiment builds share.
function buildOptions(args) {
  // for backwards compatibility if the env is not given assume it to
  // be testing.
  const env = args.env ? validBuildEnv(args.env) : BuildEnvs.TESTING;
  return {
    env,
    vlabsEnv: readEnvVars(),
    vlabsInfraConfig: Config.VLAB_INFRA_CONFIG[env],
    assets: Config.assetsMode(args.assets, env),
    addAnalytics: !args.disableAnalytics,
    addAuth: !args.disableAuth,
    plugins: !args.disablePlugin,
  };
}

// buildAndDeployLab builds a lab, and deploys it if release is given.
async function buildAndDeployLab(src, build_options, release) {
  const labpath = path.resolve(src);
  if (!validation(labpath)) {
    throw new Error("The lab descriptor is invalid");
  }
  await SharedAssets.requirePublished(build_options);
  buildLab(labpath, build_options);
  log.info("BuildLab Complete");
  if (release) {
    deployBuiltLab(labpath, release);
  }
}

function deployBuiltLab(src, release) {
  const labpath = path.resolve(src);
  if (!validation(labpath)) {
    throw new Error("The lab descriptor is invalid");
  }
  log.info("Calling deploy Lab");
  deployLab(labpath, release);
  log.info("Deploy Lab Complete");
}

async function main() {
  const args = minimist(process.argv.slice(2));

  // check for help flag
  if (args.help) {
    helper();
    return;
  }

  let isDebug = args.debug || false;
  if (isDebug) {
    log.addDebug();
    log.info("Debug mode enabled");
  } else {
    log.addInfo();
  }

  let isClean = args.clean || false;
  let isESLINT = args.validateEslint || false;
  let isExpDesc = args.validateExpDesc || args.validateExpdesc || false;
  let isDeploy = args.deploy || false;
  let isPlugin = args.disablePlugin ? false : true;
  const build_options = buildOptions(args);

  build_options.isValidate = isESLINT || isExpDesc;
  build_options.isESLINT = isESLINT;
  build_options.isExpDesc = isExpDesc;

  // if the path is not provided assume "../" for backward
  // compatability.
  let src = ".";
  if (args.src) {
    src = args.src;
  }

  let option = "";
  if (args._.length === 1) {
    option = args._[0];
  } else {
    log.error("Invalid Arguments");
    console.log("Invalid Arguments");
    helper();
    process.exitCode = 1;
    return;
  }

  let release = args.release || "minor";

  switch (option) {
    case "build":
      // let isClean = args.clean || false;
      // let isESLINT = args.validateEslint || false;
      // let isExpDesc = args.validateExpdesc || false;
      // let isDeploy = args.deploy || false;
      // let isPlugin = args.disablePlugin ? false : true;
      log.info("Calling build with options: ");
      log.info(`isClean: ${isClean}`);
      log.info(`isESLINT: ${isESLINT}`);
      log.info(`isExpDesc: ${isExpDesc}`);
      log.info(`isDeploy: ${isDeploy}`);
      log.info(`isPlugin: ${isPlugin}`);
      await SharedAssets.requirePublished(build_options);
      build(
        isClean,
        isESLINT,
        isExpDesc,
        isDeploy,
        isPlugin,
        src,
        build_options
      );
      log.info("Build Complete");
      break;

    case "validate":
      log.info("Calling validate with options: ");
      log.info(`isESLINT: ${isESLINT}`);
      log.info(`isExpDesc: ${isExpDesc}`);
      if (!validate(isESLINT, isExpDesc, src) && args.strict) {
        process.exitCode = 1;
      }
      break;

    case "clean":
      log.info("Calling clean");
      clean(src);
      log.info("Clean Complete");
      break;

    case "deploy":
      log.info("Calling deploy");
      deployLocal(src);
      break;

    case "buildLab":
      log.info("Calling buildLab");
      await buildAndDeployLab(src, build_options, args.deploy ? release : null);
      break;

    case "deployLab":
      deployBuiltLab(src, release);
      break;

    case "exportAssets": {
      const dest = path.resolve(args.dest || "dist/shared-assets");
      const count = SharedAssets.exportStore(dest);
      log.info(`Wrote ${count} shared assets to ${dest}`);
      break;
    }

    case "checkAssets":
      await SharedAssets.requirePublished({ assets: Config.AssetModes.CDN });
      log.info(`All shared assets are available at ${Config.assetsUrl()}`);
      break;

    default:
      log.error("Invalid Arguments");
      console.log("Invalid Arguments");
      helper();
      process.exitCode = 1;
      break;
  }
}


// fail reports an error and makes the process exit with a failing code.
function fail(error) {
  log.error(error.stack || String(error));
  process.exitCode = 1;
}

// call main function if this file is run directly
if (require.main === module) {
  main().catch(fail);
}

// Build - validate
// node main.js build --validateEslint --validateExpdesc ../
// Clean Build - validate
// node main.js build --clean --validateEslint --validateExpdesc ../
// Build and deploy locally
// node main.js build --validateEslint --validateExpdesc --deploy ../
// Build without plugin
// node main.js build --validateEslint --validateExpdesc --disablePlugin ../
// Build without validation
// node main.js build  ../
// Validate
// node main.js validate --eslint --expdesc ../
// Clean
// node main.js clean ../
// Deploy
// node main.js deploy ../

module.exports = {
  build,
  buildAndDeployLab,
  buildOptions,
  clean,
  deployBuiltLab,
  deployLocal,
  fail,
  validate
};
