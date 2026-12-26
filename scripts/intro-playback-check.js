#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const assert = require("node:assert/strict");

const source = fs.readFileSync(path.join(__dirname, "..", "intro.js"), "utf8");
function makeElement(id) {
  const listeners = {};
  return {
    id, textContent: "", muted: false, volume: 1, paused: true, duration: 10,
    currentTime: 0, error: null, src: "", attrs: {}, children: [],
    classList: { values: new Set(), add(name) { this.values.add(name); }, contains(name) { return this.values.has(name); } },
    addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
    emit(name, event = {}) { for (const fn of listeners[name] || []) fn(event); },
    setAttribute(name, value) { this.attrs[name] = value; },
    getAttribute(name) { return this.attrs[name] ?? null; },
    removeAttribute(name) { delete this.attrs[name]; },
    querySelectorAll(selector) { return selector === "source" ? this.children : []; },
    focus() {}, pause() { this.paused = true; },
    load() { this.error = null; this.paused = true; },
    play() { return Promise.resolve(); }
  };
}
function boot(playImpl) {
  const ids = ["splash-intro", "splash-intro-video", "splash-intro-enter", "splash-intro-skip",
    "splash-intro-sound", "splash-intro-image-screen", "splash-intro-status"];
  const elements = Object.fromEntries(ids.map(id => [id, makeElement(id)]));
  const splash = elements["splash-intro"];
  const video = elements["splash-intro-video"];
  video.children = [
    { getAttribute: () => "assets/splash-intro-1080p.mp4" },
    { getAttribute: () => "assets/splash-intro-v05.mp4" }
  ];
  let pageEvents = [];
  const docListeners = {};
  const window = {
    matchMedia: () => ({ matches: false }),
    clearTimeout() {},
    setTimeout() { return 1; },
    dispatchEvent(event) { pageEvents.push(event.type); },
    __siteIntroCompleted: false
  };
  const document = {
    body: { contains: () => true },
    getElementById: id => elements[id],
    addEventListener(name, fn) { (docListeners[name] ||= []).push(fn); }
  };
  video.play = playImpl || (() => Promise.resolve());
  const context = { window, document, Event: class Event { constructor(type) { this.type = type; } },
    setTimeout: window.setTimeout, clearTimeout: window.clearTimeout, console };
  vm.runInNewContext(source, context, { filename: "intro.js" });
  return { elements, video, window, pageEvents };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

(async () => {
  // A policy rejection must leave the video screen available for a user gesture.
  let autoplayCalls = 0;
  const autoplay = boot(() => {
    autoplayCalls += 1;
    if (autoplayCalls === 1) {
      const error = new Error("autoplay blocked"); error.name = "NotAllowedError";
      return Promise.reject(error);
    }
    return Promise.resolve();
  });
  await tick();
  assert.equal(autoplay.elements["splash-intro"].classList.contains("is-image-screen"), false);
  assert.equal(autoplay.video.muted, true);
  assert.match(autoplay.elements["splash-intro-status"].textContent, /限制自动播放声音/);

  // A media error on the first MP4 must switch to the second source.
  const fallback = boot(() => Promise.resolve());
  fallback.video.error = { code: 4 };
  fallback.video.emit("error");
  assert.equal(fallback.video.src, "assets/splash-intro-v05.mp4");
  assert.equal(fallback.elements["splash-intro"].classList.contains("is-image-screen"), false);

  // If the backup also errors, the existing ENTER artwork remains the final fallback.
  fallback.video.error = { code: 4 };
  fallback.video.emit("error");
  assert.equal(fallback.elements["splash-intro"].classList.contains("is-image-screen"), true);
  assert.equal(fallback.elements["splash-intro-image-screen"].attrs["aria-hidden"], "false");

  // The intro requests audible autoplay by default; browsers may reject it.
  const audible = boot(() => Promise.resolve());
  assert.equal(audible.video.muted, false);
  assert.equal(audible.video.volume, 0.85);

  // Buffering must not trigger the ENTER fallback.
  const buffering = boot(() => Promise.resolve());
  buffering.video.emit("waiting");
  assert.equal(buffering.elements["splash-intro"].classList.contains("is-image-screen"), false);
  assert.match(buffering.elements["splash-intro-status"].textContent, /缓冲/);

  // ENTER must still release the gallery startup gate.
  const enter = boot(() => Promise.resolve());
  enter.elements["splash-intro-enter"].emit("click");
  assert.equal(enter.window.__siteIntroCompleted, true);
  assert.ok(enter.pageEvents.includes("site:intro-complete"));

  console.log("PASS  autoplay policy rejection keeps the video available for a tap");
  console.log("PASS  primary media error switches to the backup MP4");
  console.log("PASS  backup media error reveals the existing ENTER artwork");
  console.log("PASS  ENTER releases the gallery startup gate");
})().catch(error => { console.error(error); process.exitCode = 1; });
