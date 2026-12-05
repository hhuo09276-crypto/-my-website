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
  let imageShown=false,leaving=false;
  function updateSound(){
    sound.textContent=video.muted?"开启声音":"静音";
    sound.setAttribute("aria-pressed",String(!video.muted));
    sound.setAttribute("aria-label",video.muted?"开启开场视频声音":"静音开场视频");
  }
  function showImage(){
    if(imageShown||leaving)return;
    imageShown=true;
    video.pause();
    splash.classList.add("is-image-screen");
    imageScreen.setAttribute("aria-hidden","false");
    status.textContent="选择 ENTER 进入影集";
    enter.focus({preventScroll:true});
  }
  function enterGallery(){
    if(leaving)return;
    leaving=true;
    video.pause();
    splash.classList.add("is-leaving");
    window.setTimeout(()=>splash.remove(),900);
  }
  enter.addEventListener("click",enterGallery);
  skip.addEventListener("click",showImage);
  video.addEventListener("ended",showImage);
  video.addEventListener("error",()=>{
    status.textContent="视频暂时无法播放，点击图片进入影集";
    showImage();
  });
  sound.addEventListener("click",async()=>{
    video.muted=!video.muted;video.volume=.85;updateSound();
    if(!video.muted&&video.paused&&!imageShown){
      try{await video.play();}
      catch(_){video.muted=true;updateSound();status.textContent="浏览器暂不允许播放声音，请再次点击开启";}
    }
  });
  document.addEventListener("keydown",event=>{
    if(leaving||!document.body.contains(splash))return;
    if(event.key==="Escape"&&!imageShown){event.preventDefault();showImage();}
    else if(event.key==="Enter"&&imageShown){event.preventDefault();enterGallery();}
  });
  updateSound();
  video.volume=.85;
  video.muted=true;
  if(reduced.matches){showImage();return;}
  const playback=video.play();
  if(playback&&typeof playback.catch==="function"){
    playback.catch(()=>{
      status.textContent="视频无法自动播放，点击进入交互页面";
      showImage();
    });
  }
})();