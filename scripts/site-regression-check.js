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
check('About text uses a CSS-only automatic horizontal marquee',
  has('.text-track-window{') && has('overflow:hidden;pointer-events:none') &&
  has('animation:trackmove 52s linear infinite') && has('@keyframes trackmove'));
check('Mobile About text track supports native horizontal touch swiping without JS scroll handlers',
  has('overflow-x:auto;overflow-y:hidden') &&
  has('touch-action:pan-x pan-y') &&
  has('.text-track-window:active .text-track{animation-play-state:paused}') &&
  !has("scroller.addEventListener('wheel'") && !has('scroller.scrollLeft='));
check('About marquee avoids competing JavaScript scroll handlers',
  !has("scroller.addEventListener('wheel'") && !has('scroller.scrollLeft='));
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


check('Photo manager menu and upload dialog exist',
  has('id="upload-open"') && has('id="upload-overlay"') && has('id="upload-input"'));
check('Photo uploader styles and scripts are linked',
  has('href="upload.css"') && has('src="upload-config.js"') && has('src="upload-client.js"'));
check('Portfolio manifest is preloaded and uses a revalidating cache request',
  has('as="fetch" href="data/portfolio.json"') &&
  has("fetch(manifestUrl,{cache:'no-cache'})"));
check('External rendering CDNs are preconnected',
  has('href="https://cdn.jsdelivr.net"') && has('href="https://cdnjs.cloudflare.com"'));
check('Mobile WebGL keeps a sharper high-DPI render resolution',
  has("coarse?1.5:1.35") && has("antialias:!coarse"));
check('Gallery textures load on demand near the visible hemisphere with bounded concurrency',
  has("matches?2:3") && has('textureScanPosition.z>-1.5') && has('loadVisibleGalleryTextures(now)') && has('textureRetryAt>now'));
check('Gallery and About animation frame rates are capped for mobile performance',
  has('1000/30:1000/45') && has('elapsed/(1000/60)'));
check('About track animation avoids repeated per-item layout measurements',
  !has('lastTrackUpdate') && !has('item.getBoundingClientRect()'));
check('Portfolio manifest is loaded before the gallery and project views render',
  has("data/portfolio.json") && has("await loadPortfolioWorks()"));
const uploadClient = fs.readFileSync(path.join(root, 'upload-client.js'), 'utf8');
const uploadWorker = fs.readFileSync(path.join(root, 'cloudflare', 'worker.mjs'), 'utf8');
check('Batch uploads publish image blobs and portfolio manifest in one Git commit',
  uploadClient.includes('"/api/upload-batch"') &&
  uploadWorker.includes('pathname === "/api/upload-batch"') &&
  uploadWorker.includes('apiRoot + "/git/blobs"') &&
  uploadWorker.includes('apiRoot + "/git/trees"') &&
  uploadWorker.includes('apiRoot + "/git/commits"'));
check('Uploader waits for the deployed manifest and image assets before confirming publication',
  uploadClient.includes('async function waitForPublishedWorks') &&
  uploadClient.includes('data/portfolio.json') &&
  uploadClient.includes('method: "HEAD"'));
check('Uploader pauses later batches if the previous batch is not yet published',
  uploadClient.includes('if (!published)') &&
  uploadClient.includes('batches.slice(index + 1).flat()'));
check('Batch uploader respects file, size, and count limits',
  uploadClient.includes('MAX_BATCH_BYTES') &&
  uploadClient.includes('MAX_BATCH_FILES') &&
  uploadWorker.includes('MAX_BATCH_BYTES') &&
  uploadWorker.includes('MAX_BATCH_FILES'));
check('Opening video upload UI is available inside the authenticated media manager',
  has('id="intro-video-input"') && has('id="intro-video-submit"') &&
  uploadClient.includes('uploadIntroVideo'));

check('Project page becomes visible before lazy image cards are initialized',
  has("next.classList.add('active');if(name==='projects')requestAnimationFrame(()=>{if(next.classList.contains('active'))initProjects()})"));
check('Project cards use responsive WebP sources, prioritize visible images and defer distant images',
  has("loading:isMobile&&index<2?'eager':index<3?'eager':'lazy'") &&
  has("fetchPriority:index===0?'high':'low'") &&
  has('root:scrollRoot,rootMargin:\'700px 0px\'') &&
  has('img.loading=\'eager\'') && has('nearViewportObserver.observe(img)') &&
  has('sourceNode.srcset') && has('getImageVariants(source)'));
check('Direct #projects navigation rehydrates responsive image loading after the optimizer is installed',
  has("if(activeView==='projects')requestAnimationFrame(()=>initProjects())"));

check('Project cards defer image URLs until the responsive loader assigns them safely',
  has('image.dataset.imageSource=w.src') && has("image.loading='lazy'") &&
  has('img.src=getPreferredImageUrl(source,options.fallbackWidth||800)') &&
  has("img.loading=options.loading||'lazy'") && !has('c.innerHTML'));
check('Worker only accepts a bounded original MP4 and stores it at the fixed assets path',
  uploadWorker.includes('pathname === "/api/upload-intro-video"') &&
  uploadWorker.includes('MAX_INTRO_VIDEO_BYTES') &&
  uploadWorker.includes('assets/splash-intro-v05.mp4') &&
  uploadWorker.includes('new TextDecoder().decode(bytes.slice(4, 8)) !== "ftyp"'));
check('Opening video is verified by URL and byte length after Pages deployment',
  uploadClient.includes('waitForIntroVideoPublished') &&
  uploadClient.includes('assets/splash-intro-v05.mp4') &&
  uploadClient.includes('Content-Length'));
check('Worker persists portfolio entries in the repository manifest',
  fs.readFileSync(path.join(root, 'cloudflare', 'worker.mjs'), 'utf8').includes('pathname === "/api/projects"') &&
  fs.existsSync(path.join(root, 'data', 'portfolio.json')));


const introPath = path.join(root, 'intro.js');
const introCssPath = path.join(root, 'intro.css');
const introVideoPath = path.join(root, 'assets', 'splash-intro-v05.mp4');
check('Opening intro uses the original auto-preload MP4 and cache-busted inline playback',
  has('href="intro.css?v=20261205-2"') &&
  has('src="intro.js?v=20261222-desktopfix1"') &&
  has('preload="auto"') && has('autoplay muted playsinline') &&
  has('webkit-playsinline="true"'));

check('Gallery background preserves the selected original artwork and serves a generated WebP variant',
  has("const galleryBackgroundSource='images/img_1796384795240833.png'") &&
  has("getPreferredImageUrl(galleryBackgroundSource,targetWidth)") &&
  fs.existsSync(path.join(root, 'images', 'img_1796384795240833.png')) &&
  fs.existsSync(path.join(root, 'images-web', 'img_1796384795240833-1600.webp')) &&
  fs.existsSync(path.join(root, 'images-web', 'img_1796384795240833-2560.webp')));
check('Project photo stacks reuse the successfully loaded card image instead of eagerly requesting originals',
  has("stack.style.cssText='--stack-photo:none'") &&
  has("['back','mid'].forEach(layerName=>") &&
  has("layer.className='project-stack-layer stack-'+layerName") &&
  has("const loadedUrl=img.currentSrc||img.src") &&
  has("stack.style.setProperty('--stack-photo','url(\"'+loadedUrl+'\")')"));
check('Project cards do not apply blur filters over the photograph',
  has('backdrop-filter:none;-webkit-backdrop-filter:none;background:transparent'));
check('Desktop and mobile both retain the original inline video without a metadata preload override',
  !fs.readFileSync(path.join(root, 'intro.js'), 'utf8').includes('mobileLightMode') &&
  !fs.readFileSync(path.join(root, 'intro.js'), 'utf8').includes('video.removeAttribute("src")') &&
  !fs.readFileSync(path.join(root, 'intro.js'), 'utf8').includes('video.preload="metadata"') &&
  fs.readFileSync(path.join(root, 'intro.js'), 'utf8').includes('site:intro-complete') &&
  fs.readFileSync(path.join(root, 'intro.js'), 'utf8').includes('video.playsInline=true') &&
  fs.readFileSync(path.join(root, 'intro.js'), 'utf8').includes('const playback=video.play()'));

check('Portfolio photos and 3D textures use generated WebP copies with original-image fallbacks',
  !has('IMAGE_OPTIMIZER_BASE') &&
  !has('getOptimizedImageUrl') &&
  has('const pageUrl=new URL(source,document.baseURI).href') &&
  has('const rawUrl=getOriginalImageUrl(source)') &&
  has('sourceNode.srcset') &&
  has('getPreferredImageUrl(source,1600)') &&
  has('queueTextureOriginal(optimizedUrl,success') &&
  has('queueTextureOriginal(pageUrl,success') &&
  has('img.addEventListener(\'error\'') &&
  has("img.loading=options.loading||'lazy'"));
check('Image variant manifest is loaded before gallery rendering and falls back safely when unavailable',
  has("new URL('images-web/manifest.json',document.baseURI)") &&
  has("await loadImageVariantManifest()") &&
  has("if(!variants.length)return new URL(source,document.baseURI).href") &&
  has("else if(activeView==='about')initAbout()") &&
  has("if(activeView==='gallery')initGallery()"));
check('Video end transition has ended, timeupdate, and stalled fallbacks',
  fs.existsSync(introPath) &&
  fs.readFileSync(introPath, 'utf8').includes('video.addEventListener("ended",') &&
  fs.readFileSync(introPath, 'utf8').includes('video.addEventListener("timeupdate",') &&
  fs.readFileSync(introPath, 'utf8').includes('video.addEventListener("stalled",') &&
  fs.readFileSync(introPath, 'utf8').includes('scheduleEndFallback(12000)'));
check('Video intro and user-uploaded ENTER image are connected',
  has('src="assets/splash-intro-v05.mp4"') &&
  has('src="images/20261205133547319-lztucoy-20261205-211826.png"') &&
  has('id="splash-intro-image-screen"') &&
  has('id="splash-intro-enter"') &&
  fs.existsSync(introVideoPath) &&
  fs.statSync(introVideoPath).size > 0 &&
  fs.existsSync(path.join(root, 'images', '20261205133547319-lztucoy-20261205-211826.png')));
check('Image ENTER hotspot is positioned independently over the original artwork',
  fs.existsSync(introCssPath) &&
  fs.readFileSync(introCssPath, 'utf8').includes('.splash-intro-hotspot') &&
  fs.readFileSync(introCssPath, 'utf8').includes('aspect-ratio:16/9'));
check('Video-to-image transition, skip, sound and reduced-motion fallback exist',
  fs.existsSync(introPath) &&
  fs.readFileSync(introPath, 'utf8').includes('video.volume=.85') &&
  fs.readFileSync(introPath, 'utf8').includes('reduced.matches') &&
  fs.readFileSync(introPath, 'utf8').includes('video.addEventListener("ended",()=>showImage("视频播放完成，点击图片上的 ENTER 进入影集"))') &&
  fs.readFileSync(introPath, 'utf8').includes('skip.addEventListener("click",()=>showImage("已跳过视频，点击图片上的 ENTER 进入影集"))'));
if (fs.existsSync(introPath)) {
  const result = spawnSync(process.execPath, ['--check', introPath], { encoding: 'utf8' });
  check('Opening intro JavaScript syntax', result.status === 0, result.stderr.trim());
}

const uploadClientPath = path.join(root, 'upload-client.js');
check('Photo uploader client file exists', fs.existsSync(uploadClientPath));
if (fs.existsSync(uploadClientPath)) {
  const result = spawnSync(process.execPath, ['--check', uploadClientPath], { encoding: 'utf8' });
  check('Photo uploader client JavaScript syntax', result.status === 0, result.stderr.trim());
}

const workerPath = path.join(root, 'cloudflare', 'worker.mjs');
check('Cloudflare upload Worker exists', fs.existsSync(workerPath));
if (fs.existsSync(workerPath)) {
  const worker = fs.readFileSync(workerPath, 'utf8');
  const result = spawnSync(process.execPath, ['--check', workerPath], { encoding: 'utf8' });
  check('Cloudflare Worker JavaScript syntax', result.status === 0, result.stderr.trim());
  check('Worker is restricted to the intended repository and images directory',
    worker.includes('const OWNER = "hhuo09276-crypto"') &&
    worker.includes('const REPOSITORY = "-my-website"') &&
    worker.includes('const IMAGE_DIRECTORY = "images"'));
  check('Uploaded image filenames reject HTML and quote characters before publishing',
  worker.includes('const unsafeNameCharacters =') &&
  worker.includes('.replace(unsafeNameCharacters, "_")'));
check('Worker checks the authorized GitHub account and site origin',
    worker.includes('env.ALLOWED_GITHUB_LOGIN') && worker.includes('origin !== env.SITE_ORIGIN'));
  check('GitHub authorization uses state and PKCE',
    worker.includes('photo_oauth_state') && worker.includes('code_challenge_method'));
}

for (const item of checks) {
  console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ' — ' + item.detail : ''}`);
}
const failed = checks.filter(item => !item.ok);
console.log(`\\nRegression checks: ${checks.length - failed.length}/${checks.length} passed.`);
if (failed.length) process.exitCode = 1;
