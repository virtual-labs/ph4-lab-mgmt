const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
const FIXTURE = path.join(__dirname, "fixtures", "exp-sample-iiith");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vlabs-build-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

// sampleExperiment copies the fixture, because a build writes to its source.
function sampleExperiment(t) {
  const dir = path.join(tempDir(t), "exp-sample-iiith");
  fs.cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}

// run starts the build tool in its own process, as the workflows do. Clones and
// plugins go to the working directory, so give it a temporary one.
function run(args, { cwd, env = {}, script = "main.js" } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, script), ...args], {
      cwd: cwd || os.tmpdir(),
      env: { ...process.env, ...env },
    });
    let output = "";
    child.stdout.on("data", (data) => (output += data));
    child.stderr.on("data", (data) => (output += data));
    child.on("close", (code) => resolve({ code, output }));
  });
}

// serveStore stands in for the store on cdn.vlabs.ac.in, which is a folder of that
// site. respond can change a response.
async function serveStore(t, respond = (response) => response) {
  const { store } = require("../shared_assets.js");
  const files = new Set(store().files.map((file) => `/shared-assets/${file.path}`));
  const server = http.createServer((req, res) => {
    const { status, headers } = respond({
      status: files.has(req.url) ? 200 : 404,
      headers: { "Access-Control-Allow-Origin": "*" },
    }, req.url);
    res.writeHead(status, headers).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}/shared-assets`;
}

function listPages(dir) {
  return fs.readdirSync(dir, { recursive: true })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => file.endsWith(".html"))
    .sort();
}

// links returns the scripts, styles and images that a page loads.
function links(file) {
  const { JSDOM } = require("jsdom");
  const { document } = new JSDOM(fs.readFileSync(file, "utf8")).window;
  return [...document.querySelectorAll("script[src], link[href]:not([rel=preconnect]), img[src]")]
    .map((e) => e.getAttribute("src") || e.getAttribute("href"));
}

// gitRepo turns a folder into a repository with one tag, and returns its URL.
function gitRepo(dir, tag) {
  const git = (...args) => execFileSync("git", [
    "-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args,
  ], { cwd: dir, stdio: "pipe" });
  git("init", "-q");
  git("add", ".");
  git("commit", "-q", "-m", "sample");
  git("tag", tag);
  return pathToFileURL(dir).href;
}

module.exports = { ROOT, gitRepo, links, listPages, run, sampleExperiment, serveStore, tempDir };
