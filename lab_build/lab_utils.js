const path = require("path");
const fs = require("fs");
const shell = require("shelljs");
const { buildPage } = require("./template.js");
const log = require("../logger.js");
const SharedAssets = require("../shared_assets.js");
const { BuildEnvs } = require("../enums.js");

shell.config.silent = true;

function toDirName(n) {
  return n.toLowerCase().trim().replace(/–/g, "").replace(/ +/g, "-");
}

function generateLink(baseUrl, expName, env, index_fn = "") {
  const expUrl = (env === BuildEnvs.LOCAL) ?
    `./exp/${expName}/${index_fn}`
    : `https://${baseUrl}/exp/${expName}/${index_fn}`;
  // : new URL(`https://${baseUrl}/exp/${expName}/${index_fn}`);
  return expUrl;
}

function getLabDescriptor(lab_descriptor_path) {
  return require(lab_descriptor_path);
}

function getLabName(lab_descriptor_path) {
  const lab_descriptor = getLabDescriptor(lab_descriptor_path);
  return toDirName(lab_descriptor.lab);
}

function updateLabVersion(lab_descriptor_path, newVersion) {
  log.debug(`Updating lab version to ${newVersion}`);
  const lab_descriptor = getLabDescriptor(lab_descriptor_path);
  lab_descriptor.version = newVersion;
  fs.writeFileSync(lab_descriptor_path, `${JSON.stringify(lab_descriptor, null, 2)}\n`, "utf-8");
}

function stageLab(src, destPath) {
  shell.mkdir("-p", destPath);
  // shell.exec(`rsync -a ${src} '${destPath}'`);
  shell.cp("-r", src, destPath);
}

function pushLab(labpath) {
  const commitMsg = `Lab generated at ${new Date()}`;
  shell.cd(labpath);
  shell.exec(`git add license.org lab-descriptor.json`);
  shell.exec(`git commit -m "${commitMsg}"`);
  shell.exec(`git push origin master`);
  shell.cd(__dirname);
}

function releaseLab(labpath, tag_name) {
  shell.cd(labpath);
  shell.exec(`git tag -a ${tag_name} -m "version ${tag_name}"`);
  shell.exec(`git push origin ${tag_name}`);
  shell.cd(__dirname);
  return tag_name;
}

function prepareStructure(labpath, build_options) {
  log.debug(`Preparing lab structure`);
  const build_dir = path.resolve(labpath, "build");
  const lab_assets = path.resolve(labpath, "assets");
  fs.copyFileSync(path.resolve(__dirname, "license.org"), path.resolve(labpath, "license.org"));
  fs.mkdirSync(build_dir, { recursive: true });

  SharedAssets.addToBuild(build_options, build_dir);
  // The descriptor's text may show an image of assets/.
  SharedAssets.keepLinkedFiles([path.resolve(labpath, "lab-descriptor.json")], labpath, build_dir);

  // The lab's own files
  if (fs.existsSync(lab_assets)) {
    fs.cpSync(lab_assets, build_dir, { recursive: true });
  }
}

function buildLabPages(pages, labpath, template_file, component_files, build_options) {
  log.debug(`Building lab pages`);
  shell.cd(labpath);
  shell.exec("git checkout master");
  shell.exec("git pull origin master");
  shell.cd(__dirname);
  prepareStructure(labpath, build_options);
  const assets = SharedAssets.pageLinks("lab", build_options, ".");
  pages.forEach((p) => {
    const res_html = buildPage(template_file, component_files, p.src, assets);
    fs.writeFileSync(`${labpath}/build/${p.target}`, res_html, "utf-8");
  });
}

function processLabDescriptor(descriptor_path, build_options) {
  log.debug(`Processing lab descriptor`);
  const lab_descriptor = JSON.parse(fs.readFileSync(descriptor_path));

  if (lab_descriptor.experiments) {
    lab_descriptor.experiments = lab_descriptor.experiments.map((e) => {
      const exp_url = generateLink(lab_descriptor.baseUrl, e["short-name"], build_options.env);
      return { name: e.name, shortName: e["short-name"], link: exp_url };
    });
    return lab_descriptor;
  } else {
    if (lab_descriptor["experiment-sections"]) {
      lab_descriptor["experiment-sections"] = lab_descriptor[
        "experiment-sections"
      ].map((es) => {
        return {
          "sect-name": es["sect-name"],
          experiments: es.experiments.map((e) => {
            const exp_url = generateLink(
              lab_descriptor.baseUrl,
              e["short-name"],
              build_options.env,
              (index_fn = "index.html")
            );
            return { name: e.name, shortName: e["short-name"], link: exp_url };
          }),
        };
      });
      return lab_descriptor;
    }
  }
}

module.exports = {
  toDirName,
  getLabName,
  updateLabVersion,
  stageLab,
  pushLab,
  releaseLab,
  buildLabPages,
  processLabDescriptor,
};
