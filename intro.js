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
  const sources=Array.from(video.querySelectorAll("source"))
    .map(source=>source.getAttribute("src"))
    .filter(Boolean);
  let imageShown=false,leaving=false,fallbackTimer=null;
  let sourceIndex=0,playbackStarted=false;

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
  function playCurrentSource(){
    if(!sources.length){
      showImage("没有找到开场视频文件，点击图片进入影集");
      return;
    }
    video.src=sources[sourceIndex];
    video.load();
    const playback=video.play();
    if(playback&&typeof playback.catch==="function"){
      playback.catch(handlePlaybackRejection);
    }
  }
  function switchToBackup(reason){
    if(leaving||imageShown)return false;
    if(sourceIndex<sources.length-1){
      sourceIndex+=1;
      status.textContent="正在切换备用视频…";
      playCurrentSource();
      return true;
    }
    showImage(reason||"视频暂时无法播放，点击图片进入影集");
    return false;
  }
  function handlePlaybackRejection(error){
    if(leaving||imageShown)return;
    // Autoplay policy rejection is not a damaged media file. Keep the video
    // visible and let the user's tap start it instead of replacing it with art.
    if(error&&error.name==="NotAllowedError"){
      // Try muted autoplay as a compatibility fallback. The default attempt is
      // audible; browsers that block audible autoplay can still play the video.
      video.muted=true;
      updateSound();
      status.textContent="浏览器限制自动播放声音，视频将静音播放；点击“开启声音”即可恢复";
      const mutedPlayback=video.play();
      if(mutedPlayback&&typeof mutedPlayback.catch==="function"){
        mutedPlayback.catch(secondError=>{
          if(secondError&&secondError.name==="NotAllowedError"){
            status.textContent="点击视频画面开始播放，并可开启声音";
          }else if(!(secondError&&secondError.name==="AbortError")){
            switchToBackup("视频无法播放，点击图片进入影集");
          }
        });
      }
      return;
    }
    if(error&&error.name==="AbortError")return;
    switchToBackup("视频无法播放，点击图片进入影集");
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
  video.addEventListener("playing",()=>{
    playbackStarted=true;
    status.textContent="";
    scheduleEndFallback(expectedDurationMs());
  });
  video.addEventListener("error",()=>{
    if(!playbackStarted||video.error){
      switchToBackup("视频暂时无法播放，点击图片进入影集");
    }
  });
  // Buffering is not a playback failure. Do not replace the video with the
  // ENTER artwork just because the network briefly stalls.
  video.addEventListener("stalled",()=>{if(!imageShown&&!leaving)status.textContent="视频正在缓冲…";});
  video.addEventListener("waiting",()=>{if(!imageShown&&!leaving)status.textContent="视频正在缓冲…";});
  video.addEventListener("canplay",()=>{if(!imageShown&&!leaving)status.textContent="";});

  video.addEventListener("click",async()=>{
    if(imageShown||leaving||!video.paused)return;
    try{
      video.muted=true;
      updateSound();
      const playback=video.play();
      if(playback)await playback;
    }catch(error){handlePlaybackRejection(error);}
  });
  sound.addEventListener("click",async()=>{
    video.muted=!video.muted;
    video.volume=.85;
    updateSound();
    if(!video.muted&&video.paused&&!imageShown){
      try{
        const playback=video.play();
        if(playback)await playback;
      }catch(error){
        video.muted=true;
        updateSound();
        if(error&&error.name==="NotAllowedError"){
          status.textContent="浏览器暂不允许播放声音，请再次点击开启";
        }else{
          handlePlaybackRejection(error);
        }
      }
    }
  });
  document.addEventListener("keydown",event=>{
    if(leaving||!document.body.contains(splash))return;
    if(event.key==="Escape"&&!imageShown){
      event.preventDefault();
      showImage("已跳过视频，点击图片上的 ENTER 进入影集");
    }else if(event.key==="Enter"&&imageShown){
      event.preventDefault();
      enterGallery();
    }
  });

  video.volume=.85;
  video.muted=false;
  updateSound();
  video.playsInline=true;
  video.setAttribute("playsinline","");
  video.setAttribute("webkit-playsinline","true");
  video.autoplay=true;
  if(reduced.matches){
    showImage("减少动态效果已启用，点击图片上的 ENTER 进入影集");
    return;
  }

  scheduleEndFallback(12000);
  playCurrentSource();
})();