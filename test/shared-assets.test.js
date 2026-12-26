const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const { ROOT, run, serveStore, tempDir } = require("./helpers.js");
const { exportStore, store } = require("../shared_assets.js");

test("every path in the store has a version", () => {
  store().files.forEach((file) =>
    assert.match(file.path, /^(lib\/[\w-]+\/\d+\.\d+\.\d+|page\/[0-9a-f]{12})\//));
});

test("the exported files are complete and have no CRLF line endings", (t) => {
  const dir = tempDir(t);
  assert.equal(exportStore(dir), store().files.length);
  store().files.forEach((file) => {
    const data = fs.readFileSync(path.join(dir, file.path));
    assert.ok(data.length > 0, file.path);
    if (/\.(css|js)$/.test(file.path)) {
      assert.ok(!data.includes("\r\n"), file.path);
    }
  });
});

test("fonts that the stylesheets need are in the store", () => {
  const paths = new Set(store().files.map((file) => file.path));
  store().files.filter((file) => file.path.endsWith(".css")).forEach((file) => {
    const css = fs.readFileSync(file.source, "utf8");
    [...css.matchAll(/url\(["']?([^"')]+\.woff2)/g)]
      .filter(([, url]) => !/^https?:/.test(url))
      .forEach(([, url]) => {
        const target = path.posix.join(path.posix.dirname(file.path), url);
        assert.ok(paths.has(target), `${file.path} needs ${target}`);
      });
  });
});

test("exportAssets and checkAssets work from the command line", async (t) => {
  const dir = tempDir(t);
  const exported = await run(["exportAssets", `--dest=${dir}`]);
  assert.equal(exported.code, 0, exported.output);
  assert.ok(fs.existsSync(path.join(dir, store().files[0].path)));

  const good = await serveStore(t);
  const bad = await serveStore(t, (response) => ({ ...response, status: 403 }));
  assert.equal((await run(["checkAssets"], { env: { VLAB_ASSETS_URL: good } })).code, 0);
  assert.equal((await run(["checkAssets"], { env: { VLAB_ASSETS_URL: bad } })).code, 1);
});

test("the repository has no credentials file", () => {
  assert.ok(!fs.existsSync(path.join(ROOT, "credentials.json")));
});
