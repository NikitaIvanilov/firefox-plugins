"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const backgroundSource = fs.readFileSync(path.join(root, "background.js"), "utf8");

function loadBackgroundUtils() {
  const marker = 'browser.alarms.clear("minivideo-cleanup").catch(() => {});';
  const start = backgroundSource.indexOf(marker);
  assert.notEqual(start, -1, "background startup marker must remain stable");
  const source = backgroundSource.slice(0, start) + `
    globalThis.__testApi = { resolveLimitGb, sanitizeFilename };
  `;
  const event = { addListener() {} };
  const browser = {
    runtime: { onMessage: event },
    downloads: { onChanged: event },
    tabs: { onRemoved: event },
    alarms: { onAlarm: event }
  };
  const context = { Blob, ArrayBuffer, URL, browser };
  vm.runInNewContext(source, context, { filename: "background.js" });
  return context.__testApi;
}

test("recording size limit falls back and clamps to supported bounds", () => {
  const api = loadBackgroundUtils();
  assert.equal(api.resolveLimitGb(undefined), 8);
  assert.equal(api.resolveLimitGb("not-a-number"), 8);
  assert.equal(api.resolveLimitGb(0), 8);
  assert.equal(api.resolveLimitGb(0.5), 1);
  assert.equal(api.resolveLimitGb(12), 12);
  assert.equal(api.resolveLimitGb(100), 16);
});

test("download filename removes control characters and forbidden path characters", () => {
  const api = loadBackgroundUtils();
  assert.equal(api.sanitizeFilename('  ../My:Video? "test"  '), "_My_Video_ _test_");
  assert.equal(api.sanitizeFilename(""), "video");
  assert.equal(api.sanitizeFilename("CON"), "_CON");
});

test("download filename is bounded and does not end in dots or spaces", () => {
  const api = loadBackgroundUtils();
  const name = api.sanitizeFilename("x".repeat(140) + "   ");
  assert.equal(name.length, 100);
  assert.equal(/[. ]$/.test(name), false);
});
