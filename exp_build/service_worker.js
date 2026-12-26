// Writes an experiment's service worker: the template, the list of files to
// keep for offline use and, optionally, the experiment's own code.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const Config = require("../config.js");
const SharedAssets = require("../shared_assets.js");
const log = require("../logger.js");

const TEMPLATE = path.resolve(__dirname, "templates", "service-worker.js");
const PRECACHED = /\.(json|png|jpg|css|html|svg|js)$/;
const MAX_SIZE = 2 * 1024 * 1024;

// precacheManifest lists the experiment's own files. Shared assets and plugins
// stay out: the browser would download them again for every experiment.
function precacheManifest(buildDir) {
  return SharedAssets.listFiles(buildDir)
    .map((file) => ({ file, url: SharedAssets.toPosix(path.relative(buildDir, file)) }))
    .filter(({ url }) =>
      PRECACHED.test(url) &&
      url !== "sw.js" &&
      !url.startsWith(`${SharedAssets.LOCAL_DIR}/`) &&
      !url.startsWith("plugins/")
    )
    .filter(({ file, url }) => {
      const tooBig = fs.statSync(file).size > MAX_SIZE;
      if (tooBig) {
        log.warn(`${url} is over 2 MB, so it will not be available offline`);
      }
      return !tooBig;
    })
    .map(({ file, url }) => ({
      revision: crypto.createHash("md5").update(fs.readFileSync(file)).digest("hex"),
      url,
    }))
    .sort((a, b) => (a.url < b.url ? -1 : 1));
}

function generateServiceWorker(buildDir, customWorker, options) {
  const shared = options.assets === Config.AssetModes.CDN
    ? `${Config.assetsUrl()}/`
    : `${SharedAssets.LOCAL_DIR}/`;
  let content = fs.readFileSync(TEMPLATE, "utf8");
  if (customWorker) {
    content += `\n${fs.readFileSync(customWorker, "utf8")}`;
  }
  content = content
    .replace("self.__SHARED_ASSETS", () => JSON.stringify(shared))
    .replace("self.__WB_MANIFEST", () => JSON.stringify(precacheManifest(buildDir)));
  fs.writeFileSync(path.join(buildDir, "sw.js"), content);
}

module.exports = { generateServiceWorker, precacheManifest };
