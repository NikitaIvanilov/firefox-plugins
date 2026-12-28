"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const popupSource = fs.readFileSync(path.join(root, "popup.js"), "utf8");

function loadPopupLogic(mediaRecorder) {
  const marker = 'init().catch((error) => showError("Ошибка инициализации: " + error.message));';
  assert.ok(popupSource.includes(marker), "popup initialization marker must remain stable");
  const source = popupSource.replace(marker, `
    globalThis.__testApi = {
      parseBinding, normBinding, bindingChar, sanitizeAlphabet,
      normalizeHotkeys, normalizeSettings, computeVideoBitrate,
      pickMimeType, shortCodec,
      setSettings(value) { settings = normalizeSettings(value); }
    };
  `);
  const context = {
    window: {},
    MediaRecorder: mediaRecorder
  };
  vm.runInNewContext(source, context, { filename: "popup.js" });
  return context.__testApi;
}

test("hotkey parser accepts physical keys and modifier combinations", () => {
  const api = loadPopupLogic();
  assert.deepEqual({ ...api.parseBinding("Alt+Ctrl+KeyR") }, {
    ctrl: true, alt: true, shift: false, meta: false, code: "KeyR"
  });
  assert.equal(api.normBinding("shift+ctrl+KeyJ"), "Ctrl+Shift+KeyJ");
  assert.equal(api.bindingChar("Digit7"), "7");
  assert.equal(api.bindingChar("Alt+KeyR"), "");
});

test("hotkey parser rejects unknown keys and modifiers", () => {
  const api = loadPopupLogic();
  assert.equal(api.parseBinding("Ctrl+MadeUp"), null);
  assert.equal(api.parseBinding("Hyper+KeyR"), null);
  assert.equal(api.parseBinding(""), null);
});

test("hint alphabet removes invalid, blocked, and duplicate characters", () => {
  const api = loadPopupLogic();
  assert.equal(api.sanitizeAlphabet("Aa-11ébc", ["a"]), "1bc");
  assert.equal(api.sanitizeAlphabet("a".repeat(40), []), "a");
});

test("hotkey normalization resolves collisions and always keeps a usable alphabet", () => {
  const api = loadPopupLogic();
  const normalized = api.normalizeHotkeys({
    action: "KeyA",
    cancel: "KeyA",
    hintsOnly: "KeyA",
    hintKeys: "aA!b",
    enabled: false,
    ignoreInInputs: false
  });
  assert.equal(normalized.action, "KeyA");
  assert.equal(normalized.cancel, "Escape");
  assert.equal(normalized.hintsOnly, "");
  assert.equal(normalized.enabled, false);
  assert.equal(normalized.ignoreInInputs, false);
  assert.ok(normalized.hintKeys.length >= 2);
  assert.equal(normalized.hintKeys.includes("a"), false);
});

test("settings normalization clamps numeric values and repairs unknown enums", () => {
  const api = loadPopupLogic();
  const settings = api.normalizeSettings({
    preset: "unexpected",
    videoMbps: 100,
    audioKbps: 20,
    limitGb: -5,
    codec: "unknown",
    contentHint: "unknown",
    showStats: 1,
    autoPause: 0
  });
  assert.equal(settings.preset, "high");
  assert.equal(settings.videoMbps, 50);
  assert.equal(settings.audioKbps, 96);
  assert.equal(settings.limitGb, 1);
  assert.equal(settings.codec, "auto");
  assert.equal(settings.contentHint, "detail");
  assert.equal(settings.showStats, true);
  assert.equal(settings.autoPause, false);
});

test("video bitrate uses the selected preset and clamps frame rate", () => {
  const api = loadPopupLogic();
  api.setSettings({ preset: "high" });
  assert.equal(api.computeVideoBitrate({ width: 1920, height: 1080, frameRate: 30 }), 12441600);
  assert.equal(
    api.computeVideoBitrate({ width: 1920, height: 1080, frameRate: 120 }),
    api.computeVideoBitrate({ width: 1920, height: 1080, frameRate: 60 })
  );
});

test("custom bitrate is clamped to the supported range", () => {
  const api = loadPopupLogic();
  api.setSettings({ preset: "custom", videoMbps: 0 });
  assert.equal(api.computeVideoBitrate({ width: 640, height: 480, frameRate: 30 }), 12000000);
  api.setSettings({ preset: "custom", videoMbps: 80 });
  assert.equal(api.computeVideoBitrate({ width: 640, height: 480, frameRate: 30 }), 50000000);
});

test("codec selection prefers the requested codec and falls back when unavailable", () => {
  const supported = new Set(["video/webm;codecs=vp8,opus", "video/webm"]);
  const recorder = { isTypeSupported: (mime) => supported.has(mime) };
  const api = loadPopupLogic(recorder);
  api.setSettings({ codec: "vp9" });
  assert.equal(api.pickMimeType(), "video/webm;codecs=vp8,opus");
  assert.equal(api.shortCodec(api.pickMimeType()), "VP8");
  assert.equal(loadPopupLogic(undefined).pickMimeType(), "");
});
