// Wallpaper Engine may send settings before any images have decoded.
(() => {
  const props = { motion:100, gaze:0, particles:true, mouse:true, artwork:true, credits:false };
  let engine, ready=false, paused=false, fps=30;
  function sync() {
    if (!ready) return;
    const m=Math.max(0,Math.min(1.5,props.motion/100));
    Object.assign(engine.params,{
      fill:true, wind:m, breath:m, parallax:m, vfx:m, particles:props.particles, fps,
      gaze:props.mouse ? Math.max(0,Math.min(1.5,props.gaze/100)) : 0
    });
    engine.setLayerVisible("14_ui_overlay",props.artwork);
    engine.setLayerVisible("15_ui_corners",props.credits);
    if (!props.mouse || m===0) engine.releasePointer();
    if (!props.mouse || m===0) engine.blinkPhase=-1;
    engine.update(0);
    engine.render();
    if (paused || m===0) engine.stop();
    else engine.start();
  }
  window.wallpaperPropertyListener = {
    applyUserProperties(changes) {
      for(const key of Object.keys(props)) if(changes[key]) props[key]=changes[key].value;
      sync();
    },
    applyGeneralProperties(p) {
      if(Number(p.fps)>0) fps=Math.min(144,Number(p.fps));
      sync();
    },
    setPaused(value) { paused=value; sync(); }
  };
  document.addEventListener("visibilitychange",sync);
  addEventListener("pageshow",sync);
  addEventListener("focus",sync);
  addEventListener("touchstart",()=>{ if(ready) sync(); },{passive:true});
  addEventListener("resize",()=>{ if(ready) { engine.resize(); sync(); } });
  addEventListener("pointermove",e=>{
    if(ready && props.mouse && props.motion) engine.setPointer(e.clientX/innerWidth*2-1,e.clientY/innerHeight*2-1);
  });
  addEventListener("pointerdown",e=>{
    if(ready) sync();
    if(ready && props.mouse && props.motion && e.button===0) engine.triggerBlink();
  });
  document.addEventListener("DOMContentLoaded",async()=>{
    const canvas=document.querySelector("canvas");
    canvas.addEventListener("webglcontextlost",e=>{
      e.preventDefault();
      canvas.style.opacity=0;
      ready=false;
      engine?.stop();
    });
    canvas.addEventListener("webglcontextrestored",()=>location.reload());
    try {
      engine=new window.FireflyLive2DEngine(canvas);
      await engine.loadManifest(window.fireflyRig);
      ready=true;
      sync();
      canvas.style.opacity=1;
      window.__fireflyLive2D=engine;
      setTimeout(()=>{ if (ready && !engine._rafId) sync(); }, 1500);
    } catch(error) { console.error(error); }
  });
})();
