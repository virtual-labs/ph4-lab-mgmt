const path = require("path");
const fs = require("fs");
const { renderMarkdown } = require("./renderer.js");

const Config = require("../config.js");
const { LearningUnit } = require("./learning_unit.js");
const { Plugin } = require("./plugin.js");
const { lint } = require("./lint.js");
const { generateServiceWorker } = require("./service_worker.js");
const SharedAssets = require("../shared_assets.js");
const Validator = require("./validator.js");
const log = require("../logger.js");

class Experiment {
  constructor(src) {
    this.src = src;
    this.descriptor = require(Experiment.descriptorPath(src));
  }

  static ui_template_path = path.resolve(
    __dirname,
    Config.Experiment.ui_template_name
  );

  static static_content_path = path.resolve(
    __dirname,
    Config.Experiment.static_content_dir
  );

  static descriptorPath(src) {
    return path.resolve(src, Config.Experiment.descriptor_name);
  }

  static codeAssessmentPath(src) {
    return path.resolve(`${src}/experiment`, "code-assessment.json");
  }

  static contributorsPath(src) {
    return path.resolve(`${src}/experiment`, "contributors.md");
  }

  static registerPartials(hb) {
    Config.Experiment.partials.forEach(([name, file]) => {
      const partial_content = fs.readFileSync(
        path.resolve(
          Experiment.ui_template_path,
          "partials",
          `${file}.handlebars`
        )
      );
      hb.registerPartial(name, partial_content.toString());
    });
  }

  init(hb, options) {
    log.debug("Initializing experiment");
    const bp = Config.build_path(this.src);
    const expPath = path.resolve(this.src, Config.Experiment.exp_dir);
    fs.rmSync(bp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(bp), { recursive: true });
    fs.cpSync(expPath, bp, { recursive: true });

    log.debug("Adding shared assets");
    SharedAssets.keepLinkedFiles(
      SharedAssets.listFiles(expPath),
      expPath,
      path.resolve(bp, "assets")
    );
    SharedAssets.addToBuild(options, bp);

    log.debug("Moving feedback file");
    fs.copyFileSync(
      path.resolve(Experiment.static_content_path, "feedback.md"),
      path.resolve(bp, "feedback.md")
    );

    log.debug("Linking with Handlebars");
    Experiment.registerPartials(hb);
  }

  validate(build_options) {
    log.debug("Validating experiment");
    const buildPath = Config.build_path(this.src);
    const expPath = path.resolve(this.src, Config.Experiment.exp_dir);
    if (build_options.isESLINT) {
      log.debug("Validating with eslint");
      lint(expPath, path.resolve(buildPath, "eslint.log"));
    }
    if (build_options.isExpDesc) {
      log.debug("Validating experiment descriptor");
      Validator.validateDescriptor(this.src, path.resolve(buildPath, "validate.log"));
      log.debug("Validating Assessment files");
      Validator.validateAssessments(this.src, path.resolve(buildPath, "assesment.log"));
    }
    if (build_options.codeditor) {
      log.debug("Validating with Code Assessment");
      Validator.validateFile(
        Experiment.codeAssessmentPath(this.src),
        path.resolve(buildPath, "code-assessment.log")
      );
    }
  }

  name() {
    const name_file = fs.readFileSync(
      path.resolve(Config.build_path(this.src), "experiment-name.md")
    );
    return renderMarkdown(name_file.toString());
  }

  generateServiceWorker(buildPath, options) {
    const expPath = path.resolve(this.src, Config.Experiment.exp_dir);
    let customWorker = null;
    // The descriptor can name a file with the experiment's own service worker code.
    if (this.descriptor["service-worker"]) {
      const swPath = path.resolve(expPath, this.descriptor["service-worker"]);
      if (fs.existsSync(swPath)) {
        customWorker = swPath;
      } else {
        log.warn(`Service worker file ${swPath} does not exist`);
      }
    }
    generateServiceWorker(buildPath, customWorker, options);
  }

  build(hb, lab_data, options) {
    /*
    here we are assuming that the descriptor contains a simgle object
    that represents the learning unit corresponding to the experiment.
    */
    log.debug(`Building experiment`);
    const explu = LearningUnit.fromRecord(this.descriptor, this.src);
    const exp_info = {
      name: this.name(),
      menu: explu.units,
      src: this.src,
      bp: Config.build_path(this.src) + "/",
      LaTeXinMD: (this.descriptor && this.descriptor.LaTeXinMD) || false,
    };

    if(options.codeditor) {
      const [codeditor_id, div_id, js_modules, css_modules] = Plugin.loadCodeAssessment(options);
      exp_info.codeditor_id = codeditor_id;
      exp_info.codeditor_div_id = div_id;
      exp_info.codeassessment_js_modules = js_modules;
      exp_info.codeassessment_css_modules = css_modules;
      exp_info.codeassessment_languages = options.code_assessment.languages;
    }

    if (options.plugins) {
      Plugin.loadAllPlugins(options);
      exp_info.plugins = Plugin.processExpScopePlugins(
        exp_info,
        hb,
        lab_data,
        options
      );
    }
    explu.build(exp_info, lab_data, options);
    // post build
    if (options.plugins) {
      Plugin.processPostBuildPlugins(exp_info, options);
    }

    // generate service worker
    this.generateServiceWorker(exp_info.bp, options);
    /*
      This "tmp" directory is needed because when you have a sub-directory
      with the same name, it can cause issue.  So, we assume that there should
      not be any sub-directory with "tmp" name, and first move the contents to tmp
      before moving the contents to the top level directory.
     */
    const build_dir = path.resolve(this.src, Config.Experiment.build_dir);
    const tmp_dir = path.resolve(build_dir, "tmp");
    fs.rmSync(tmp_dir, { recursive: true, force: true });
    fs.renameSync(Config.build_path(this.src), tmp_dir);
    fs.readdirSync(tmp_dir).filter((name) => !name.startsWith(".")).forEach((name) => {
      // Replace what an earlier build left behind.
      fs.rmSync(path.resolve(build_dir, name), { recursive: true, force: true });
      fs.renameSync(path.resolve(tmp_dir, name), path.resolve(build_dir, name));
    });
    fs.rmSync(tmp_dir, { recursive: true, force: true });
  }

  includeFeedback() {
    const feedbackLU = {
      "unit-type": "task",
      label: "Feedback",
      "content-type": "text",
      source: "feedback.md",
      target: "feedback.html",
    };

    this.descriptor.units.push(feedbackLU);
  }

  includeContributors() {
    const contributors = {
      "unit-type": "task",
      label: "Contributors",
      "content-type": "text",
      source: "contributors.md",
      target: "contributors.html",
    };
    this.descriptor.units.push(contributors);
  }

  includeCodeEditor(position = 5) {
    const codeditor = {
      "target": "code-assessment.html",
      "label": "Code Assessment",
      "source": "code-assessment.json",
      "unit-type": "task",
      "content-type": "component",
    };
    this.descriptor.units.splice(position,0,codeditor);
  }
}

module.exports = { Experiment };

// need to handle optional menu items

/*

TODO

Removing this becaiuse it is optional and we have not yet handled
the case.

    {
      "target": "posttest.html",
      "source": "posttest.js",
      "label": "Posttest",
      "unit-type": "task",
      "content-type": "assesment"
    },

*/
