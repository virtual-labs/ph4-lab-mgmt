// Assets that every lab and experiment page shares (docs/shared-assets.md).
//
// Pages link to one copy of these files in the store on cdn.vlabs.ac.in
// ("cdn"), or to a copy inside the build ("local"). Every path in the store
// contains a version, so a published file never changes and browsers can keep
// it for a year:
//
//   lib/<library>/<version>/...   third-party libraries, taken from npm
//   page/<content hash>/...       this repository's assets/ folder
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const Config = require("./config.js");

const LIBRARIES = {
  bootstrap: {
    npm: "bootstrap",
    files: {
      "bootstrap.min.css": "dist/css/bootstrap.min.css",
      "bootstrap.bundle.min.js": "dist/js/bootstrap.bundle.min.js",
    },
  },
  fontawesome: {
    npm: "@fortawesome/fontawesome-free",
    files: {
      "css/all.min.css": "css/all.min.css",
      "css/v4-shims.min.css": "css/v4-shims.min.css",
      webfonts: "webfonts",
    },
  },
  "github-markdown-css": {
    npm: "github-markdown-css",
    files: { "github-markdown-light.css": "github-markdown-light.css" },
  },
  jquery: {
    npm: "jquery",
    files: { "jquery.slim.min.js": "dist/jquery.slim.min.js" },
  },
  katex: {
    npm: "katex",
    files: { "katex.min.css": "dist/katex.min.css", fonts: "dist/fonts" },
  },
  sweetalert2: {
    npm: "sweetalert2",
    files: { "sweetalert2.all.min.js": "dist/sweetalert2.all.min.js" },
  },
};

// Files that builds used to contain and no longer do, with their replacement.
const REMOVED = {
  "css/bootstrap.min.css": ["bootstrap", "bootstrap.min.css"],
  "css/fontawesome.min.css": ["fontawesome", "css/all.min.css"],
  "css/github-markdown.min.css": ["github-markdown-css", "github-markdown-light.css"],
  "css/katex.min.css": ["katex", "katex.min.css"],
  "katex_assets/katex.min.css": ["katex", "katex.min.css"],
  "fonts/font-awesome-4.7.0/css/font-awesome.min.css": ["fontawesome", "css/all.min.css"],
  "js/jquery-3.4.1.slim.min.js": ["jquery", "jquery.slim.min.js"],
  "js/webcomponents-loader.min.js": null,
  "js/zero-md.min.js": null,
};

const LOCAL_DIR = "assets/shared";
const TEXT_FILE = /\.(css|js|mjs|json|html?|md|svg)$/i;

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith(".") || entry.name === "node_modules") {
      return [];
    }
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

function packageDir(name) {
  const dir = module.paths
    .map((modules) => path.join(modules, name))
    .find((candidate) => fs.existsSync(path.join(candidate, "package.json")));
  if (!dir) {
    throw new Error(`Package ${name} is not installed. Run npm install.`);
  }
  return dir;
}

// Git may check text files out with CRLF on Windows. The content hash and the
// published files must not depend on that.
function readAsset(file) {
  const data = fs.readFileSync(file);
  return TEXT_FILE.test(file)
    ? Buffer.from(data.toString("utf8").replace(/\r\n/g, "\n"))
    : data;
}

let cachedStore = null;

// store returns every file of the store as { path, source }, with the folder
// of each library and of this repository's own files.
function store() {
  if (cachedStore) {
    return cachedStore;
  }
  const files = [];
  const folders = {};

  for (const [name, library] of Object.entries(LIBRARIES)) {
    const dir = packageDir(library.npm);
    const { version } = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    folders[name] = `lib/${name}/${version}`;
    for (const [target, source] of Object.entries(library.files)) {
      const full = path.join(dir, source);
      if (fs.statSync(full).isDirectory()) {
        // Every supported browser reads woff2, so the other formats stay out.
        listFiles(full)
          .filter((file) => file.endsWith(".woff2"))
          .forEach((file) => files.push({
            path: `${folders[name]}/${target}/${path.basename(file)}`,
            source: file,
          }));
      } else {
        files.push({ path: `${folders[name]}/${target}`, source: full });
      }
    }
  }

  const own = listFiles(Config.assets_path())
    .map((file) => ({ name: toPosix(path.relative(Config.assets_path(), file)), source: file }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const hash = crypto.createHash("sha256");
  own.forEach(({ name, source }) => hash.update(name).update("\0").update(readAsset(source)).update("\0"));
  folders.page = `page/${hash.digest("hex").slice(0, 12)}`;
  own.forEach(({ name, source }) => files.push({ path: `${folders.page}/${name}`, source }));

  cachedStore = { files, folders };
  return cachedStore;
}

// pageLinks returns the links that a page needs. kind is "lab" or "experiment",
// and root is the relative path from the page to the top of its build.
function pageLinks(kind, options, root) {
  const { folders } = store();
  const remote = options.assets === Config.AssetModes.CDN;
  const base = remote ? Config.assetsUrl() : `${root || "."}/${LOCAL_DIR}`;
  const link = (folder, file) => `${base}/${folders[folder]}/${file}`;

  return {
    // Set only when the files come from another site. Pages then ask for them
    // with CORS, which fonts and the service worker's cache both need.
    origin: remote ? new URL(base).origin : null,
    favicon: link("page", "images/favicon.ico"),
    logo: link("page", "images/vlabs-color-small-moe.jpg"),
    styles: [
      link("bootstrap", "bootstrap.min.css"),
      link("fontawesome", "css/all.min.css"),
      link("fontawesome", "css/v4-shims.min.css"),
      // Only experiments have pages written in Markdown and LaTeX.
      ...(kind === "experiment" ? [
        link("github-markdown-css", "github-markdown-light.css"),
        link("katex", "katex.min.css"),
      ] : []),
      link("page", "css/vlabs-style.css"),
      link("page", "css/toast.css"),
    ],
    bootstrap: link("bootstrap", "bootstrap.bundle.min.js"),
    sweetalert: link("sweetalert2", "sweetalert2.all.min.js"),
    jquery: link("jquery", "jquery.slim.min.js"),
    toggleSidebar: link("page", "js/toggleSidebar.js"),
    eventHandler: link("page", "js/event-handler.js"),
    assessment: link("page", "js/assessment.js"),
    assessmentV2: link("page", "js/assessment_v2.js"),
    iframeResize: link("page", "js/iframeResize.js"),
  };
}

// exportStore writes the store to a folder, ready to publish.
function exportStore(dir) {
  const { files } = store();
  files.forEach((file) => {
    const target = path.join(dir, file.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, readAsset(file.source));
  });
  return files.length;
}

// addToBuild puts a copy of the store in a build that uses local assets.
function addToBuild(options, buildDir) {
  if (options.assets === Config.AssetModes.LOCAL) {
    exportStore(path.join(buildDir, LOCAL_DIR));
  }
}

// Simulations may link to a file of assets/ by its path in the build, such as
// ../../assets/css/common-styles.css. keepLinkedFiles copies the ones that the
// given sources mention. It throws if a source needs a file that builds no
// longer contain.
function keepLinkedFiles(sources, sourceRoot, assetsDir) {
  const own = listFiles(Config.assets_path())
    .map((file) => ({ name: toPosix(path.relative(Config.assets_path(), file)), source: file }));
  const broken = [];

  sources.filter((file) => TEXT_FILE.test(file)).forEach((file) => {
    const text = fs.readFileSync(file, "utf8");
    own.filter(({ name }) => text.includes(name)).forEach(({ name, source }) => {
      const target = path.join(assetsDir, name);
      if (!fs.existsSync(target)) {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target);
      }
    });
    Object.keys(REMOVED).filter((name) => text.includes(`assets/${name}`)).forEach((name) => {
      const links = text.match(/[\w@./-]*assets\/[\w@./-]+/g) || [];
      const needsIt = links.some((link) =>
        link.endsWith(`assets/${name}`) &&
        path.resolve(path.dirname(file), link) === path.resolve(sourceRoot, "assets", name) &&
        !fs.existsSync(path.resolve(path.dirname(file), link))
      );
      if (needsIt) {
        const { folders } = store();
        const replacement = REMOVED[name] &&
          `; use ${Config.assetsUrl()}/${folders[REMOVED[name][0]]}/${REMOVED[name][1]}`;
        broken.push(`${toPosix(path.relative(sourceRoot, file))} links to assets/${name}, which builds no longer contain${replacement || ""}`);
      }
    });
  });

  if (broken.length > 0) {
    throw new Error(broken.join("\n"));
  }
}

// problemsInStore asks the published store for every file this version needs.
async function problemsInStore() {
  const base = Config.assetsUrl();
  const head = (url) => fetch(url, {
    method: "HEAD",
    headers: { Origin: "https://labs.vlabs.ac.in" },
    signal: AbortSignal.timeout(20000),
  });
  const reason = (e) => (e.cause && e.cause.code) || e.message;
  // Ask once first: looking up an unknown host for every file can take minutes.
  try {
    await head(base);
  } catch (e) {
    return [`${base} cannot be reached: ${reason(e)}`];
  }
  const check = async (file) => {
    const url = `${base}/${file.path}`;
    try {
      const response = await head(url);
      if (!response.ok) {
        return `${url}: HTTP ${response.status}`;
      }
      if (!response.headers.get("access-control-allow-origin")) {
        return `${url}: no Access-Control-Allow-Origin header, so browsers will block it`;
      }
      return null;
    } catch (e) {
      return `${url}: ${reason(e)}`;
    }
  };
  return (await Promise.all(store().files.map(check))).filter(Boolean);
}

// requirePublished stops a build whose pages would link to missing files.
async function requirePublished(options) {
  if (options.assets !== Config.AssetModes.CDN) {
    return;
  }
  const problems = await problemsInStore();
  if (problems.length > 0) {
    const shown = problems.slice(0, 5).join("\n  ");
    const more = problems.length > 5 ? `\n  and ${problems.length - 5} more` : "";
    throw new Error(
      `The shared assets are not available:\n  ${shown}${more}\n` +
      "Publish them first (docs/shared-assets.md), or build with --assets=local."
    );
  }
}

module.exports = {
  LOCAL_DIR,
  addToBuild,
  exportStore,
  keepLinkedFiles,
  listFiles,
  pageLinks,
  problemsInStore,
  requirePublished,
  store,
  toPosix,
};
