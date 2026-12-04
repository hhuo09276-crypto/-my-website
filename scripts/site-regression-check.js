#!/usr/bin/env node
/**
 * Static regression checks for the personal photography site.
 * This verifies key contracts after every push; it deliberately does not rewrite
 * application code because an automatic repair could silently alter unrelated UI.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const htmlPath = path.join(root, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const checks = [];
function check(name, condition, detail = '') {
  checks.push({ name, ok: Boolean(condition), detail });
}
function has(text) { return html.includes(text); }

check('Main page and About section exist', has('id="gallery"') && has('id="about"'));
check('About text-track animation exists', has('@keyframes trackmove') && has('animation:trackmove 52s linear infinite'));
check('Mobile text-track animation override exists', has('.text-track{gap:56px;animation-duration:42s}'));
check('Track contains duplicated sequence for seamless loop',
  (html.match(/class="track-item/g) || []).length >= 16);
check('About horizontal scrolling container exists',
  has('class="text-track-window"') && has('overflow-x:auto') && has("scroller.addEventListener('wheel'"));
check('Shift-wheel and trackpad delta handling exists',
  has('e.shiftKey?(e.deltaX||e.deltaY)') && has('scroller.scrollLeft='));
check('About robot gaze tracking remains present',
  has('function updateAboutPupils()') && has('window.addEventListener(\'pointermove\',updateGaze,opts)'));
check('Robot click glow remains present',
  has('state.robotGlow') && has('intensity:3.2,duration:.16,yoyo:true,repeat:1'));
check('Robot base ring animation remains present',
  has('state.halo.position.y=-1.3+Math.sin(t*1.35)*.025'));
check('Gallery and project views remain present',
  has('id="projects"') && has('id="project-grid"') && has('function initProjects()'));
check('Capricorn and LNFJ profile information remains present',
  has('摩羯座（Capricorn）') && has('LNFJ'));

const refs = [...html.matchAll(/(?:src|href)=["'](images\/[^"']+)["']/g)].map(m => m[1]);
const missing = [...new Set(refs)].filter(ref => !fs.existsSync(path.join(root, ref)));
check('Referenced local image assets exist', missing.length === 0, missing.join(', '));

// Syntax-check the inline module without executing browser-dependent code.
const moduleMatch = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!moduleMatch) {
  check('Inline JavaScript module exists', false);
} else {
  const tempFile = path.join(require('node:os').tmpdir(), `site-check-${process.pid}.mjs`);
  fs.writeFileSync(tempFile, moduleMatch[1]);
  const result = spawnSync(process.execPath, ['--check', tempFile], { encoding: 'utf8' });
  fs.rmSync(tempFile, { force: true });
  check('Inline JavaScript syntax', result.status === 0, result.stderr.trim());
}

for (const item of checks) {
  console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ' — ' + item.detail : ''}`);
}
const failed = checks.filter(item => !item.ok);
console.log(`\\nRegression checks: ${checks.length - failed.length}/${checks.length} passed.`);
if (failed.length) process.exitCode = 1;
