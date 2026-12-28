"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

test("manifest references files that exist", () => {
  const referenced = [
    ...manifest.background.scripts,
    ...manifest.content_scripts.flatMap((entry) => entry.js),
    manifest.action.default_popup,
    "popup.css",
    "hotkeys.js"
  ];
  for (const file of new Set(referenced)) {
    assert.ok(fs.existsSync(path.join(root, file)), `missing extension file: ${file}`);
  }
});

test("all extension JavaScript files parse", () => {
  const files = [
    ...manifest.background.scripts,
    ...manifest.content_scripts.flatMap((entry) => entry.js),
    "popup.js",
    "hotkeys.js"
  ];
  for (const file of new Set(files)) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotThrow(() => new vm.Script(source, { filename: file }), file);
  }
});

test("manifest has stable Gecko identity and compatible minimum versions", () => {
  const gecko = manifest.browser_specific_settings.gecko;
  assert.equal(gecko.strict_min_version, "140.0");
  assert.equal(manifest.browser_specific_settings.gecko_android.strict_min_version, "142.0");
  assert.equal(gecko.data_collection_permissions.required[0], "none");
  assert.ok(gecko.id);
});

test("content scripts load hotkey defaults before the recorder controller", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("hotkeys.js") >= 0);
  assert.ok(scripts.indexOf("hotkeys.js") < scripts.indexOf("content.js"));
});

test("popup HTML loads the stylesheet and scripts in dependency order", () => {
  const html = fs.readFileSync(path.join(root, "popup.html"), "utf8");
  assert.match(html, /href="popup\.css"/);
  assert.ok(html.indexOf('src="hotkeys.js"') < html.indexOf('src="popup.js"'));
});
