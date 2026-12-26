const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const { links, listPages, run, sampleExperiment, serveStore } = require("./helpers.js");
const { store } = require("../shared_assets.js");

const PAGES = [
  "basics/demo.html",
  "basics/index.html",
  "basics/quiz.html",
  "basics/simulation/demo.html",
  "feedback.html",
  "index.html",
  "pretest.html",
  "simulation.html",
  "simulation/index.html",
  "theory.html",
];

function production(src, url) {
  return run(["build", "--env=production", "--validateEslint", "--validateExpdesc", `--src=${src}`], {
    cwd: path.dirname(src),
    env: { VLAB_ASSETS_URL: url },
  });
}

test("a production build links to the shared store", async (t) => {
  const src = sampleExperiment(t);
  const url = await serveStore(t);
  const { code, output } = await production(src, url);
  assert.equal(code, 0, output);

  const build = path.join(src, "build");
  assert.deepEqual(listPages(build), PAGES);
  assert.ok(!fs.existsSync(path.join(build, "assets", "shared")), "the store must not be copied");

  const published = new Set(store().files.map((file) => `${url}/${file.path}`));
  for (const page of PAGES) {
    for (const link of links(path.join(build, page))) {
      if (link.startsWith(url)) {
        assert.ok(published.has(link), `${page} links to ${link}, which is not in the store`);
      } else if (!/^(https?:)?\/\//.test(link)) {
        assert.ok(fs.existsSync(path.resolve(build, path.dirname(page), link)), `${page} links to ${link}, which is missing`);
      }
    }
  }

  const theory = fs.readFileSync(path.join(build, "theory.html"), "utf8");
  assert.match(theory, /class="katex"/);
  assert.match(theory, /id="kinetic-energy"/);
  assert.match(theory, /crossorigin="anonymous"/);
});

test("the service worker keeps the experiment's files but not the shared ones", async (t) => {
  const src = sampleExperiment(t);
  const url = await serveStore(t);
  const { code, output } = await production(src, url);
  assert.equal(code, 0, output);

  const worker = fs.readFileSync(path.join(src, "build", "sw.js"), "utf8");
  assert.ok(!worker.includes("self.__"), "a placeholder was not filled in");
  assert.ok(worker.includes(JSON.stringify(`${url}/`)));
  assert.match(worker, /"url":"simulation\/js\/main\.js"/);
  assert.ok(!worker.includes("assets/shared/"));
  assert.ok(!worker.includes('"url":"sw.js"'));
});

test("--assets=local gives a build that needs no store", async (t) => {
  const src = sampleExperiment(t);
  const { code, output } = await run(["build", "--env=production", "--assets=local", `--src=${src}`], {
    cwd: path.dirname(src),
    env: { VLAB_ASSETS_URL: "http://127.0.0.1:9" },
  });
  assert.equal(code, 0, output);
  const build = path.join(src, "build");
  for (const page of PAGES) {
    const local = links(path.join(build, page)).filter((link) => !/^(https?:)?\/\//.test(link));
    local.forEach((link) =>
      assert.ok(fs.existsSync(path.resolve(build, path.dirname(page), link)), `${page} links to ${link}, which is missing`));
  }
  assert.ok(links(path.join(build, "basics/quiz.html")).some((link) => link.startsWith("../assets/shared/lib/bootstrap/")));
});

test("a missing page fails the build", async (t) => {
  const src = sampleExperiment(t);
  fs.rmSync(path.join(src, "experiment", "theory.md"));
  const { code, output } = await production(src, await serveStore(t));
  assert.equal(code, 1);
  assert.match(output, /theory\.md/);
});

test("a link to a file that builds no longer contain fails, and names the replacement", async (t) => {
  const src = sampleExperiment(t);
  const page = path.join(src, "experiment", "simulation", "index.html");
  fs.writeFileSync(page, fs.readFileSync(page, "utf8").replace("common-styles.css", "bootstrap.min.css"));
  const { code, output } = await production(src, await serveStore(t));
  assert.equal(code, 1);
  assert.match(output, /simulation\/index\.html links to assets\/css\/bootstrap\.min\.css.*\/lib\/bootstrap\//);
});

test("a build stops before it starts if the store is not ready", async (t) => {
  const src = sampleExperiment(t);
  const check = async (url, reason) => {
    const { code, output } = await production(src, url);
    assert.equal(code, 1);
    assert.match(output, reason);
    assert.ok(!fs.existsSync(path.join(src, "build")));
  };
  const missing = await serveStore(t, (response, url) => (url.includes("/katex/") ? { ...response, status: 404 } : response));
  await check(missing, /katex\.min\.css: HTTP 404/);
  const noCors = await serveStore(t, ({ status }) => ({ status, headers: {} }));
  await check(noCors, /no Access-Control-Allow-Origin header/);
  await check("http://127.0.0.1:9", /cannot be reached/);
});

test("validate fails on an invalid file only with --strict", async (t) => {
  const src = sampleExperiment(t);
  const validate = (...options) => run(["validate", "--validateExpdesc", "--validateEslint", ...options, `--src=${src}`]);
  assert.equal((await validate("--strict")).code, 0);

  fs.writeFileSync(path.join(src, "experiment", "pretest.json"), '{ "version": 1 }');
  assert.equal((await validate()).code, 0);
  assert.equal((await validate("--strict")).code, 1);
});

test("validate uses the default descriptor for an experiment without one", async (t) => {
  const src = sampleExperiment(t);
  fs.rmSync(path.join(src, "experiment-descriptor.json"));
  fs.copyFileSync(path.join(src, "experiment", "pretest.json"), path.join(src, "experiment", "posttest.json"));
  const { code, output } = await run(["validate", "--validateExpDesc", "--strict", `--src=${src}`]);
  assert.equal(code, 0, output);
});

test("invalid arguments exit with an error", async (t) => {
  const src = sampleExperiment(t);
  const runs = await Promise.all([
    run(["frobnicate"]),
    run([]),
    run(["build", "--assets=ftp", `--src=${src}`]),
    run(["build", "--env=staging", `--src=${src}`]),
    run(["frobnicate"], { script: "npm-wrapper.js" }),
  ]);
  runs.forEach(({ code, output }) => {
    assert.equal(code, 1, output);
    assert.match(output, /invalid/i);
  });
});
