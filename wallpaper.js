// Wallpaper Engine may send settings before any images have decoded.
(() => {
  const props = { motion:100, gaze:0, particles:true, mouse:true, artwork:true, credits:false };
  let engine, ready=false, paused=false, fps=30, fallbackTimer=0;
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
    else if (!fallbackTimer) engine.start();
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
    function loadScript(src) {
      return new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = resolve;
        s.onerror = () => reject(new Error("Failed to load " + src));
        document.head.appendChild(s);
      });
    }
    try {
      engine=new window.FireflyLive2DEngine(canvas);
      if (!window.fireflyRig) {
        // Do not create a second probe context: some Android WebViews cannot
        // handle a temporary context being destroyed right before the real one.
        const forceMobile = /[?&]mobile(?:&|$)/.test(location.search);
        const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
          (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
        const maxTex = engine.gl.getParameter(engine.gl.MAX_TEXTURE_SIZE) || 0;
        const useMobile = forceMobile || mobileUA || maxTex < 8192;
        await loadScript(useMobile ? "assets/atlas/rig-mobile.js" : "assets/atlas/rig.js");
      }
      try {
        await engine.loadManifest(window.fireflyRig);
      } catch (error) {
        // Some GPUs report 8192 but still fail to allocate 128 MiB. Retry once
        // with the 4096 mobile atlas before giving up.
        const desktopAtlas = window.fireflyRig && window.fireflyRig.atlas && window.fireflyRig.atlas.width > 4096;
        if (desktopAtlas && !window.__fireflyTriedMobile) {
          window.__fireflyTriedMobile = true;
          console.warn("Atlas upload failed, retrying mobile atlas", error);
          await loadScript("assets/atlas/rig-mobile.js");
          await engine.loadManifest(window.fireflyRig);
        } else {
          throw error;
        }
      }
      ready=true;
      sync();
      canvas.style.opacity=1;
      window.__fireflyLive2D=engine;
      setTimeout(()=>{ if (ready && !engine._rafId) sync(); }, 1500);

      // A tiny DOM heartbeat mirrors the debug overlay: some Android WebViews
      // keep rAF throttled until the page has ongoing paint activity.
      const heartbeat = document.createElement("div");
      heartbeat.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;color:#000;background:transparent;font-size:1px;line-height:1px;pointer-events:none;z-index:0";
      document.body.appendChild(heartbeat);
      let heartbeatTick = 0;
      setInterval(() => {
        heartbeat.textContent = (heartbeatTick++ % 2) ? "." : "..";
      }, 500);

      // Some Android WebViews pause requestAnimationFrame even while the page
      // is visible. Keep a 30 fps timer fallback if engine.time stops moving.
      let lastFallbackTime = engine.time;
      let lastFallbackProgress = performance.now();
      setInterval(() => {
        if (!ready) return;
        if (paused || props.motion <= 0) {
          lastFallbackTime = engine.time;
          lastFallbackProgress = performance.now();
          return;
        }
        if (engine.time > lastFallbackTime + 0.0001) {
          lastFallbackTime = engine.time;
          lastFallbackProgress = performance.now();
          return;
        }
        if (!fallbackTimer && performance.now() - lastFallbackProgress > 1200) {
          engine.stop();
          fallbackTimer = setInterval(() => {
            if (!ready || paused || props.motion <= 0) return;
            engine.update(1 / 30);
            engine.render();
          }, 1000 / 30);
        }
      }, 500);
    } catch(error) { console.error(error); window.__fireflyError = String((error && error.stack) || error); }

    if (/[?&]debug(?:&|$)/.test(location.search)) {
      const dbg = document.createElement("div");
      dbg.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:9999;padding:8px;background:#000c;color:#9ff;font:12px/1.45 monospace;white-space:pre;border-radius:6px;max-width:92vw";
      document.body.appendChild(dbg);
      setInterval(() => {
        const e = window.__fireflyLive2D;
        dbg.textContent = [
          "vis=" + document.visibilityState,
          "engine=" + (e ? "yes" : "no"),
          "opacity=" + (canvas.style.opacity || "?"),
          "atlas=" + ((window.fireflyRig && window.fireflyRig.atlas && window.fireflyRig.atlas.src) || "-"),
          "maxTex=" + (e ? e.gl.getParameter(e.gl.MAX_TEXTURE_SIZE) : "-"),
          "raf=" + (e ? e._rafId : "-"),
          "time=" + (e ? e.time.toFixed(2) : "-"),
          "gaze=" + (e ? e.params.gaze : "-"),
          "err=" + (window.__fireflyError || "-")
        ].join("\n");
      }, 500);
    }
  });
})();
