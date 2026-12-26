const path = require("path");
const { toDirName } = require("./lab_utils.js");
const { run } = require("../exp_build/exp_gen.js");
const fs = require("fs");
const shell = require("shelljs");
const log = require("../logger.js");
shell.config.silent = true;

function expList(lab_descriptor) {
  if (lab_descriptor.experiments) {
    const experiments = lab_descriptor.experiments;
    return experiments;
  } else {
    const experiments = lab_descriptor["experiment-sections"]
      .map((es) => es.experiments)
      .flat();
    return experiments;
  }
}

function exp_clone(e, exp_dir) {
  log.debug(`Cloning ${e.repo} to ${exp_dir}`);
  const e_short_name = e["short-name"];
  shell.mkdir("-p", path.resolve(exp_dir));
  shell.mkdir("-p", path.resolve(exp_dir, e_short_name));
  shell.rm("-rf", path.resolve(exp_dir, e_short_name));
  const result = shell.exec(
    `git clone -b ${e.tag} --depth 1 ${e.repo} "${path.resolve(
      exp_dir,
      e_short_name
    )}"`,
    { silent: false }
  );
  if (result.code !== 0) {
    throw new Error(`Could not clone ${e.repo} at ${e.tag}`);
  }
}

function exp_build(e, ld, exp_dir, build_options) {
  const e_short_name = e["short-name"];
  log.debug(`Building experiment ${e_short_name} at ${path.resolve(exp_dir, e_short_name)}`);
  /*
       Including name and short-name to the lab descriptor
       because these field are needed in the analytics.  There
       is no other (easy) way to identify the experiment from the
       list of experiments.
    */

  ld.exp_name = e.name;
  ld.exp_short_name = e_short_name;

  // const build_options = {
  //   env: BuildEnvs.PRODUCTION,
  //   isValidate: false,
  //   plugins: false
  // };

  run(path.resolve(exp_dir, e_short_name), ld, build_options);
}

function exp_stage(e, exp_dir, deployment_dest) {
  // The list of experiments links to exp/<short-name>, so keep the name as it is.
  const source = path.resolve(exp_dir, e["short-name"], "build");
  const target = path.resolve(deployment_dest, e["short-name"]);
  log.debug(`Staging experiment ${e["short-name"]} to ${target}`);
  if (!fs.existsSync(path.join(source, "index.html"))) {
    throw new Error("The build has no index.html");
  }
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(source, target, { recursive: true });
}

function loadExperiments(labpath, build_options) {
  const ldpath = path.resolve(labpath, "lab-descriptor.json");
  const lab_descriptor = require(ldpath);

  //const config = require("./lab_config.json");
  const config = require("../config.js");
  const exp_dir = config.Lab.exp_build_dir;
  const deployment_dest = config.Lab.deployment_dest;
  const lab_dir_name = toDirName(lab_descriptor.lab);
  const deployment_path = path.join(deployment_dest, lab_dir_name);
  const lab_build_dir = config.Lab.build_dir;
  const exp_deploy_dir = config.Lab.exp_deploy_dir;
  const exp_deploy_path = path.join(labpath, lab_build_dir, exp_deploy_dir);
  const experiments = expList(lab_descriptor);

  const num_experiments = experiments.length;
  const work_dir = process.cwd();
  const failed = [];
  experiments.forEach((e, index) => {
    log.info(`Loading experiment ${e["short-name"]} (${index + 1}/${num_experiments})`);
    try {
      exp_clone(e, exp_dir);
      exp_build(e, lab_descriptor, exp_dir, build_options);
      // exp_stage(e, exp_dir, deployment_path);
      exp_stage(e, exp_dir, exp_deploy_path);
    } catch (error) {
      log.error(`Experiment ${e["short-name"]} failed: ${error.stack}`);
      failed.push(e["short-name"]);
      process.chdir(work_dir);
    }
  });
  // Report every broken experiment, then stop: a deploy would delete the
  // published copy of the ones that are missing.
  if (failed.length > 0) {
    throw new Error(`${failed.length} of ${num_experiments} experiments failed: ${failed.join(", ")}`);
  }
}

module.exports = {
  loadExperiments,
  expList
};