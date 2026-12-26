const path = require("path");
const fs = require("fs");
const { renderJSON, renderMarkdown } = require("./renderer.js");
const Handlebars = require("handlebars");
const { JSDOM } = require("jsdom");

const Config = require("../config.js");
const SharedAssets = require("../shared_assets.js");
const { Unit } = require("./unit.js");

const {
  UnitTypes,
  ContentTypes,
  BuildEnvs,
  validType,
  validContentType,
  PluginScope,
} = require("../enums.js");
const { Plugin } = require("./plugin.js");

const log = require("../logger.js");

// usesJquery tells whether a piece of page content runs code that needs jQuery.
// Pages load it only then.
function usesJquery(file, text) {
  const code = file.endsWith(".js")
    ? text
    : (text.match(/<script[\s\S]*?<\/script>/gi) || []).join("\n");
  return /\bjQuery\b|(^|[^\w$.])\$\s*[(.]/.test(code);
}

class Task extends Unit {
  constructor(
    unit_type,
    label,
    content_type,
    exp_path,
    basedir,
    source,
    target,
    js_modules,
    css_modules,
    additional_sources,
    lu
  ) {
    super(unit_type, label, exp_path, basedir);
    this.lu = lu;
    this.content_type = validContentType(content_type);
    this.source = source;
    this.target = target;
    this.js_modules = js_modules || [];
    this.css_modules = css_modules || [];
    this.additional_sources = additional_sources || [];
  }

  static unit_type = UnitTypes.TASK;

  static fromRecord(t, lu, exp_path) {
    return new Task(
      t["unit-type"],
      t["label"],
      t["content-type"],
      exp_path,
      t["basedir"],
      t["source"],
      t["target"],
      t["js_modules"],
      t["css_modules"],
      t["additional-sources"],
      lu
    );
  }

  menuItemInfo(host_path) {
    return {
      label: this.label,
      unit_type: this.unit_type,
      isCurrentItem: false,
      lu: this.lu,
      target: SharedAssets.toPosix(path.relative(path.dirname(host_path), this.targetPath())),
    };
  }

  getMenu(menu_data) {
    return menu_data.map((mi) => mi.menuItemInfo(this.targetPath()));
  }

  setCurrent(menu) {
    menu.map((u) => {
      if (u.unit_type === UnitTypes.TASK || u.unit_type === UnitTypes.AIM) {
        u.isCurrentItem = this.target === u.target;
      } else {
        u.isCurrentLU = u.units
          ? u.units.some((t) => {
            return t.target === this.target;
          })
          : false;
        u.units = u.units
          ? u.units.map((t) => {
            t.isCurrentItem = this.target === t.target;
            return t;
          })
          : [];
      }
      return u;
    });
    return menu;
  }

  targetPath() {
    return path.resolve(
      path.join(Config.build_path(this.exp_path), this.basedir, this.target)
    );
  }

  sourcePath() {
    return path.resolve(
      path.join(Config.build_path(this.exp_path), this.basedir, this.source)
    );
  }

  additionalSourcesPaths() {
    return this.additional_sources.map( source => path.resolve(
      path.join(Config.build_path(this.exp_path), this.basedir, source))
    );
  }

  // buildRoot returns the relative path from a file to the top of the build.
  buildRoot(file) {
    return SharedAssets.toPosix(
      path.relative(path.dirname(file), Config.build_path(this.exp_path))
    ) || ".";
  }

  insertDynamicConfig(content, options, sourcePath) {
    const assets = SharedAssets.pageLinks("experiment", options, this.buildRoot(sourcePath));
    const cors = assets.origin ? ' crossorigin="anonymous"' : "";

    const expConfig = `<script id="vlabs-exp-config" type="application/json">
        {
          "buildEnv": "${options.env}",
          "optedServices": ${JSON.stringify(options.services)}
        }
      </script>
      <script type="module" src=${options.vlabsInfraConfig.url}></script>
      <script nomodule src=${options.vlabsInfraConfig.urlAlt}></script>`;

    content = content.replace(
      "</body>",
      () => `<script src="${assets.iframeResize}"${cors}></script>
        ${options.services ? expConfig : ''}
        </body>`
    );
    return content;
  }

  finalPath(modules) {
    let final_paths = [];
    for (let module of modules) {
      if (Config.isURL(module)) {
        log.debug(`${module} is a valid URL`);
        final_paths.push(module);
        continue;
      }

      const absolute_path = path.resolve(
        path.join(Config.build_path(this.exp_path), this.basedir, module)
      );
      // check if the file exists
      if (fs.existsSync(absolute_path)) {
        log.debug(`${absolute_path} is found successfully`);
        final_paths.push(
          SharedAssets.toPosix(path.relative(path.dirname(this.targetPath()), absolute_path))
        );
      }
      else {
        log.error(`${absolute_path} does not exist`);
      }
    }
    return final_paths;
  }

  serviceWorkerPath() {
    let exp_service_worker = path.resolve(
      path.join(Config.build_path(this.exp_path), this.basedir, "sw.js")
    );
    let task_folder = path.dirname(this.targetPath());
    let final_service_worker = SharedAssets.toPosix(path.relative(task_folder, exp_service_worker));
    return final_service_worker;
  }

  buildPage(exp_info, lab_data, options) {
    const assets_path = this.buildRoot(this.targetPath());

    // exp_info.name is an html tag. To get the experiment name from it,
    //  we need to extract the text
    const exp_info_name_text = JSDOM.fragment(exp_info.name).textContent.trim();
    const page_plugins = Plugin.preProcessPageScopePlugins(options);
    const page_data = {
      production: options.env === BuildEnvs.PRODUCTION,
      testing: options.env === BuildEnvs.TESTING,
      plugins: exp_info.plugins,
      page_plugins: page_plugins,
      local: options.local,
      addAnalytics: options.addAnalytics,
      units: this.setCurrent(this.getMenu(exp_info.menu)),
      experiment_name: exp_info.name,
      LaTeXinMD: exp_info.LaTeXinMD,
      meta: {
        "experiment-short-name": lab_data.exp_short_name,
        "developer-institute": lab_data.collegeName,
        "learning-unit": this.lu || exp_info_name_text,
        "task-name": this.label,
      },
      isText: false,
      isVideo: false,
      isSimulation: false,
      isAssessment: false,
      assets_path: assets_path,
      assets: SharedAssets.pageLinks("experiment", options, assets_path),
      js_modules: this.finalPath(this.js_modules),
      css_modules: this.finalPath(this.css_modules),
      lab_data: lab_data,
      exp_info: exp_info,
      lab: lab_data.lab,
      lab_display_name: lab_data.lab_display_name,
      broadArea: lab_data.broadArea,
      deployLab: lab_data.deployLab,
      phase: lab_data.phase,
      collegeName: lab_data.collegeName,
      baseUrl: lab_data.baseUrl,
      exp_name: lab_data.exp_name || exp_info_name_text,
      exp_short_name: lab_data.exp_short_name,
      service_worker_path: this.serviceWorkerPath(),
      // Virtual Labs sign-in widget, unless built with --disableAuth
      // (docs/auth.md).
      auth_widget: Config.authWidgetUrl(options),
    };
    // Context Info for Bug report
    page_data.bugreport_context_info = JSON.stringify({
      organisation: "Virtual Labs",
      developer_institute: lab_data.collegeName,
      expname: page_data.exp_name,
      labname: lab_data.lab,
      phase: lab_data.phase,
    });

    // console.log(page_data.bugreport_context_info);
    page_data.content_type = this.content_type;
    const isPageText = [ContentTypes.TEXT, ContentTypes.VIDEO].includes(this.content_type);
    this.page_sources = isPageText ? [this.sourcePath()] : [];
    switch (this.content_type) {
      case ContentTypes.TEXT:
        const mdContent = fs.readFileSync(this.sourcePath()).toString();
        const htmlContent = renderMarkdown(mdContent, page_data);
        page_data.content = htmlContent;
        page_data.isText = true;
        break;

      case ContentTypes.VIDEO:
        const vidContent = fs.readFileSync(this.sourcePath()).toString();
        const htmlvidContent = renderMarkdown(vidContent, page_data);
        page_data.content = htmlvidContent;
        page_data.isVideo = true;
        break;

      case ContentTypes.SIMULATION:
        page_data.isSimulation = true;
        page_data.sim_src = this.source;

        // Inject IframeResizer and vlabs dynamic config
        let content = fs
          .readFileSync(path.resolve(this.sourcePath()))
          .toString();

        content = this.insertDynamicConfig(content, options, this.sourcePath());
        fs.writeFileSync(path.resolve(this.sourcePath()), content);

        // Inject dynamic config in additional sources
        for (const sourcePath of this.additionalSourcesPaths()) {
          let content = fs
          .readFileSync(path.resolve(sourcePath))
          .toString();

          content = this.insertDynamicConfig(content, options, sourcePath);
          fs.writeFileSync(path.resolve(sourcePath), content);
        }

        break;

      case ContentTypes.ASSESSMENT:
      case ContentTypes.ASSESMENT:
        page_data.isAssessment = true;

        if (fs.existsSync(this.sourcePath())) {
          let JSONdata = require(this.sourcePath());
          let version = JSONdata.version;
          JSONdata = renderJSON(JSON.stringify(JSONdata));
          if (version) {
            /**
             * The below condition will only work if the version in the json is either 2 or 2.0, for any update in version
             * it needs to be changed here accordingly
             */
            if (version == 2) {
              page_data.isJsonVersion2 = true;
            }
            page_data.questions = JSON.parse(JSONdata).questions;
          }
          else { // Assuming it is version 1 of json format
            page_data.questions = JSON.parse(JSONdata);
          }
          // page_data.questions_str = JSON.stringify(JSON.parse(JSONdata).questions);
          page_data.questions_str = JSON.stringify(page_data.questions);
          page_data.isJsonVersion = true;
        } else {
          const jsonpath = this.sourcePath();
          const jspath = path.resolve(
            path.dirname(jsonpath),
            `${path.basename(jsonpath, "json")}js`
          );

          if (!fs.existsSync(jspath)) {
            throw new Error(`${jsonpath} is missing`);
          }
          page_data.quiz_src = path.basename(jspath);
          page_data.isJsVersion = true;
          this.page_sources.push(jspath);
        }
        break;

      case ContentTypes.COMPONENT:
        page_data.isComponent = true;
        let css_module = [];
        let js_module = [];
        exp_info.codeassessment_js_modules.forEach(jsmodule => {
          js_module.push(jsmodule);
        });
        exp_info.codeassessment_css_modules.forEach(cssmodule => {
          css_module.push(cssmodule);
        });
        page_data.js_modules = this.finalPath(js_module);
        page_data.css_modules = this.finalPath(css_module);
        page_data.codeditor_div_id = exp_info.codeditor_div_id;
        break;
    }

    page_data.needs_jquery = this.needsJquery();

    const page_template = fs.readFileSync(
      path.resolve(
        __dirname,
        Config.Experiment.ui_template_name,
        "pages",
        "content.handlebars"
      )
    );

    fs.writeFileSync(
      this.targetPath(),
      Handlebars.compile(page_template.toString())(page_data)
    );
  }

  // needsJquery checks the page's own content, quiz and local modules. A
  // simulation runs in its own frame and brings its own libraries.
  needsJquery() {
    const modules = this.js_modules
      .filter((module) => !Config.isURL(module))
      .map((module) => path.resolve(Config.build_path(this.exp_path), this.basedir, module));
    const found = [...this.page_sources, ...modules]
      .filter((file) => fs.existsSync(file))
      .find((file) => usesJquery(file, fs.readFileSync(file, "utf8")));
    if (found) {
      log.warn(`${path.basename(found)} uses jQuery, so ${this.target} loads it`);
    }
    return Boolean(found);
  }

  build(exp_info, lab_data, options) {
    log.debug(`Building TASK ${this.label}...`);
    this.buildPage(exp_info, lab_data, options);
    Plugin.processPageScopePlugins(this, options);
    log.debug(`Finished building TASK ${this.label}`);
  }
}

module.exports = { Task };
