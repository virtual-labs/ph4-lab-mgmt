const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const { gitRepo, links, listPages, run, sampleExperiment, serveStore, tempDir } = require("./helpers.js");

function sampleLab(t, experiment, changes = {}) {
  const dir = tempDir(t);
  const lab = {
    lab: "Sample Lab",
    lab_display_name: "Sample Lab",
    broadArea: { name: "Computer Science and Engineering", link: "https://vlab.co.in", code: "CSE" },
    phase: 3,
    collegeName: "IIITH",
    baseUrl: "sample-iiith.vlabs.ac.in",
    introduction: "Introduction",
    objective: "Objective",
    experiments: [{ name: "Sample", "short-name": "sample", repo: experiment, tag: "v1.0.0", deploy: true }],
    targetAudience: { UG: ["Students"] },
    courseAlignment: { description: "Courses", universities: ["IIITH"] },
    ...changes,
  };
  fs.writeFileSync(path.join(dir, "lab-descriptor.json"), JSON.stringify(lab));
  return dir;
}

// One test, because every lab build writes to lab_build/page-components.
test("lab builds", async (t) => {
  const url = await serveStore(t);
  const repo = gitRepo(sampleExperiment(t), "v1.0.0");
  const buildLab = (dir, script = "main.js", mode = "buildLab") =>
    run([mode, "--env=production", `--src=${dir}`], { cwd: tempDir(t), env: { VLAB_ASSETS_URL: url }, script });

  await t.test("contains the lab's pages and its experiments", async () => {
    const dir = sampleLab(t, repo);
    const { code, output } = await buildLab(dir);
    assert.equal(code, 0, output);
    const build = path.join(dir, "build");
    const pages = listPages(build);
    ["Introduction.html", "List of experiments.html", "exp/sample/index.html", "exp/sample/basics/quiz.html"]
      .forEach((page) => assert.ok(pages.includes(page), `${page} is missing`));
    const loaded = links(path.join(build, "Introduction.html"));
    assert.ok(loaded.some((link) => link.startsWith(`${url}/lib/bootstrap/`)));
    assert.ok(!loaded.some((link) => link.startsWith("./")), "lab pages need no files of their own");
  });

  await t.test("work through npx @virtual-labs/buildexp", async () => {
    const { code, output } = await buildLab(sampleLab(t, repo), "npm-wrapper.js", "build-lab");
    assert.equal(code, 0, output);
  });

  await t.test("fail if an experiment cannot be cloned", async () => {
    const experiments = [["sample", "v1.0.0"], ["gone", "v9.9.9"]].map(([name, tag]) => (
      { name, "short-name": name, repo, tag, deploy: true }));
    const { code, output } = await buildLab(sampleLab(t, repo, { experiments }));
    assert.equal(code, 1);
    assert.match(output, /1 of 2 experiments failed: gone/);
  });

  await t.test("fail if the descriptor is invalid", async () => {
    const { code, output } = await buildLab(sampleLab(t, repo, { phase: 7 }));
    assert.equal(code, 1);
    assert.match(output, /lab descriptor is invalid/i);
  });
});
