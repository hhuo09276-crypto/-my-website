(() => {
  "use strict";
  const splash = document.getElementById("splash-intro");
  if (!splash) return;

  const video = document.getElementById("splash-intro-video");
  const enterButton = document.getElementById("splash-intro-enter");
  const skipButton = document.getElementById("splash-intro-skip");
  const soundButton = document.getElementById("splash-intro-sound");
  const status = document.getElementById("splash-intro-status");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let finished = false;
  let leaving = false;

  function updateSoundLabel() {
    const muted = video.muted;
    soundButton.textContent = muted ? "开启声音" : "静音";
    soundButton.setAttribute("aria-pressed", String(!muted));
    soundButton.setAttribute("aria-label", muted ? "开启开场视频声音" : "静音开场视频");
  }

  function revealEnter(message) {
    if (finished || leaving) return;
    finished = true;
    video.pause();
    splash.classList.add("is-ready");
    skipButton.hidden = true;
    status.textContent = message || "感谢观看";
    enterButton.focus({ preventScroll: true });
  }

  function leaveSplash() {
    if (leaving) return;
    leaving = true;
    video.pause();
    splash.classList.add("is-leaving");
    window.setTimeout(() => {
      splash.remove();
    }, 900);
  }

  enterButton.addEventListener("click", leaveSplash);
  skipButton.addEventListener("click", () => revealEnter("已跳过开场"));
  video.addEventListener("ended", () => revealEnter("感谢观看"));
  video.addEventListener("error", () => {
    status.textContent = "开场视频暂时无法播放，正在进入影集";
    leaveSplash();
  });

  soundButton.addEventListener("click", async () => {
    video.muted = !video.muted;
    video.volume = 0.85;
    updateSoundLabel();
    if (!video.muted && video.paused && !finished) {
      try { await video.play(); }
      catch (_) {
        video.muted = true;
        updateSoundLabel();
        status.textContent = "浏览器暂不允许播放声音，请再次点击开启";
      }
    }
  });

  document.addEventListener("keydown", (event) => {
    if (leaving || !document.body.contains(splash)) return;
    if (event.key === "Escape" && !finished) revealEnter("已跳过开场");
    else if (event.key === "Enter" && finished) leaveSplash();
  });

  updateSoundLabel();
  if (reducedMotion.matches) {
    leaveSplash();
    return;
  }

  video.volume = 0.85;
  video.muted = false;
  updateSoundLabel();

  // 优先尝试默认有声播放；若浏览器拦截带声音的自动播放，
  // 自动回退到静音播放，用户首次点击声音按钮即可开启声音。
  const playback = video.play();
  if (playback && typeof playback.catch === "function") {
    playback.catch(async () => {
      if (finished || leaving) return;
      video.muted = true;
      updateSoundLabel();
      try {
        await video.play();
      } catch (_) {
        status.textContent = "点击播放开场，或直接进入影集";
        splash.classList.add("is-ready");
        enterButton.textContent = "进入影集";
        skipButton.hidden = true;
        finished = true;
      }
    });
  }
})();
