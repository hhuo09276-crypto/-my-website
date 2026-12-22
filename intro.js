(() => {
  "use strict";
  const splash=document.getElementById("splash-intro");
  if(!splash)return;
  const video=document.getElementById("splash-intro-video");
  const enter=document.getElementById("splash-intro-enter");
  const skip=document.getElementById("splash-intro-skip");
  const sound=document.getElementById("splash-intro-sound");
  const imageScreen=document.getElementById("splash-intro-image-screen");
  const status=document.getElementById("splash-intro-status");
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  let imageShown=false,leaving=false,fallbackTimer=null;

  function updateSound(){
    sound.textContent=video.muted?"开启声音":"静音";
    sound.setAttribute("aria-pressed",String(!video.muted));
    sound.setAttribute("aria-label",video.muted?"开启开场视频声音":"静音开场视频");
  }
  function showImage(reason){
    if(imageShown||leaving)return;
    imageShown=true;
    if(fallbackTimer)window.clearTimeout(fallbackTimer);
    video.pause();
    splash.classList.add("is-image-screen");
    imageScreen.setAttribute("aria-hidden","false");
    status.textContent=reason||"选择图片上的 ENTER 进入影集";
    enter.focus({preventScroll:true});
  }
  function enterGallery(){
    if(leaving)return;
    leaving=true;
    if(fallbackTimer)window.clearTimeout(fallbackTimer);
    video.pause();
    // Release the intro gate; only now may the 3D gallery load and render.
    window.__siteIntroCompleted=true;
    window.dispatchEvent(new Event("site:intro-complete"));
    splash.classList.add("is-leaving");
    window.setTimeout(()=>splash.remove(),900);
  }
  function scheduleEndFallback(delay){
    if(fallbackTimer)window.clearTimeout(fallbackTimer);
    fallbackTimer=window.setTimeout(()=>{
      if(!imageShown&&!leaving){
        showImage("视频播放已结束，点击图片上的 ENTER 进入影集");
      }
    },delay);
  }
  function expectedDurationMs(){
    return Number.isFinite(video.duration)&&video.duration>0
      ? Math.min(30000,Math.max(5000,video.duration*1000+2500))
      : 12000;
  }

  enter.addEventListener("click",enterGallery);
  skip.addEventListener("click",()=>showImage("已跳过视频，点击图片上的 ENTER 进入影集"));
  video.addEventListener("ended",()=>showImage("视频播放完成，点击图片上的 ENTER 进入影集"));
  video.addEventListener("timeupdate",()=>{
    if(Number.isFinite(video.duration)&&video.duration>0&&video.currentTime>=video.duration-0.2){
      showImage("视频播放完成，点击图片上的 ENTER 进入影集");
    }
  });
  video.addEventListener("loadedmetadata",()=>scheduleEndFallback(expectedDurationMs()));
  video.addEventListener("playing",()=>scheduleEndFallback(expectedDurationMs()));
  video.addEventListener("error",()=>showImage("视频暂时无法播放，点击图片进入影集"));
  video.addEventListener("stalled",()=>scheduleEndFallback(8000));
  video.addEventListener("waiting",()=>scheduleEndFallback(10000));

  video.addEventListener("click",async()=>{
    if(imageShown||leaving||!video.paused)return;
    try{video.muted=true;updateSound();await video.play();}
    catch(_){showImage("视频无法在当前浏览器播放，点击图片进入影集");}
  });
  sound.addEventListener("click",async()=>{
    video.muted=!video.muted;video.volume=.85;updateSound();
    if(!video.muted&&video.paused&&!imageShown){
      try{await video.play();}
      catch(_){
        video.muted=true;updateSound();
        status.textContent="浏览器暂不允许播放声音，请再次点击开启";
      }
    }
  });
  document.addEventListener("keydown",event=>{
    if(leaving||!document.body.contains(splash))return;
    if(event.key==="Escape"&&!imageShown){event.preventDefault();showImage("已跳过视频，点击图片上的 ENTER 进入影集");}
    else if(event.key==="Enter"&&imageShown){event.preventDefault();enterGallery();}
  });

  updateSound();
  video.volume=.85;
  video.muted=true;
  video.playsInline=true;
  video.setAttribute("playsinline","");
  video.setAttribute("webkit-playsinline","true");

  // Keep the original muted inline intro on mobile and desktop.
  video.autoplay=true;
  // Respect the system reduced-motion preference by showing the existing ENTER artwork.
  if(reduced.matches){
    showImage("减少动态效果已启用，点击图片上的 ENTER 进入影集");
    return;
  }

  // Match the original smooth desktop intro: keep the HTML preload="auto" setting.
  scheduleEndFallback(12000);
  const playback=video.play();
  if(playback&&typeof playback.catch==="function"){
    playback.catch(()=>showImage("视频无法自动播放，点击图片上的 ENTER 进入影集"));
  }
})();