#!/usr/bin/env node
const minimist = require("minimist");
const {
    build,
    buildAndDeployLab,
    buildOptions,
    clean,
    deployBuiltLab,
    deployLocal,
    fail,
    validate
} = require("./main.js");
const SharedAssets = require("./shared_assets.js");
const log = require("./logger");

// What each build command does: clean first, validate, deploy locally, use plugins
const BUILDS = {
    "build-exp": { isValidate: true, isPlugin: true },
    "clean-build-exp": { isClean: true, isValidate: true, isPlugin: true },
    "build-exp-deploy": { isValidate: true, isPlugin: true, isDeploy: true },
    "build-exp-noplugin": { isClean: true },
};

function help(){
    console.log("Usage: npx @virtual-labs/buildexp [command]");
    console.log("Options:");
    console.log("Commands:");
    console.log("  build-exp            Build the experiment");
    console.log("  build-exp-deploy     Build the experiment and deploy locally");
    console.log("  build-exp-noplugin   Build the experiment without using any plugins");
    console.log("  clean-build-exp      Clean and build the experiment");
    console.log("  validate             Validate the code and content");
    console.log("  clean                Clean the build and plugins");
    console.log("  deploy               Deploy the experiment locally");
    console.log("  build-lab            Build the lab");
    console.log("  deploy-lab           Deploy the lab locally");
    console.log("  build-and-deploy-lab Build and deploy the lab locally");
    console.log("  help                 Display help for command");
}

async function buildExperiment(command, src, build_options) {
    const { isClean = false, isValidate = false, isDeploy = false, isPlugin = false } = BUILDS[command];
    log.info("Calling build with options: ");
    log.info(`isClean: ${isClean}`);
    log.info(`isESLINT: ${isValidate}`);
    log.info(`isExpDesc: ${isValidate}`);
    log.info(`isDeploy: ${isDeploy}`);
    log.info(`isPlugin: ${isPlugin}`);
    await SharedAssets.requirePublished(build_options);
    build(isClean, isValidate, isValidate, isDeploy, isPlugin, src, build_options);
    log.info("Build Complete");
}

async function main() {
    const args = minimist(process.argv.slice(2));

    if (args.debug) {
        log.addDebug();
        log.info("Debug mode enabled");
    } else {
        log.addInfo();
    }

    const build_options = buildOptions(args);

    // if the path is not provided assume "." for backward
    // compatability.
    const src = args.src || ".";
    const release = args.release || "minor";

    const command = args._.length === 1 ? args._[0] : "";
    if (BUILDS[command]) {
        await buildExperiment(command, src, build_options);
        return;
    }

    switch (command) {
        case "validate":
            log.info("Calling validate");
            if (!validate(true, true, src) && args.strict) {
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

        case "build-lab":
            log.info("Calling buildLab");
            await buildAndDeployLab(src, build_options, args.deploy ? release : null);
            break;

        case "deploy-lab":
            deployBuiltLab(src, "patch");
            break;

        case "build-and-deploy-lab":
            log.info("Calling buildLab");
            await buildAndDeployLab(src, build_options, release);
            break;

        case "help":
            help();
            break;

        default:
            log.error("Invalid Arguments");
            console.log("Invalid Arguments");
            help();
            process.exitCode = 1;
            break;
    }
}

main().catch(fail);
