/** 流萤 · 末光 | layered WebGL rig, 1024×576 stage, 2560×1440 source. */
(function (global) {
  "use strict";

  const CANVAS_W = 1024;
  const CANVAS_H = 576;

  // Use a single projection for meshes, wireframes and particles. On wide
  // screens extend the peripheral glass while keeping the seated figure intact.
  const PROJECTION = `
    uniform float uFill;
    uniform float uEyeView;
    vec2 project(vec2 xy, float aspect, float vp, float exploded) {
      float ratio = vp / aspect;
      // Magnify the actual meshes, rather than enlarging a screenshot.
      if (uEyeView > 0.5) {
        return (xy - vec2(0.1914,0.5194))*vec2(1.0/ratio,1.0)*min(6.45,10.0*ratio);
      }
      vec2 contain = vec2(min(1.0,1.0/ratio),min(1.0,ratio));
      vec2 fitted = xy * contain * mix(1.0,0.94,exploded);
      if (uFill < 0.5) return fitted;
      float ext = max(-0.15,ratio - 1.0);
      float side = smoothstep(0.30,1.0,abs(xy.x));
      if (ext > 0.0) side = mix(side,smoothstep(0.30,0.62,abs(xy.x)),0.54);
      return vec2((xy.x + sign(xy.x)*ext*side)/ratio,xy.y);
    }
  `;

  // Vertex shader: converts pixel-space deformed coordinates into perspective-projected clip space
  // Supports both seamless 2D stage view (explode=0) and 3D exploded layer inspection (explode>0)
  const LAYER_VS = `
    attribute vec2 aPos;
    attribute vec2 aUv;

    uniform vec2 uCanvasSize;
    uniform vec2 uViewportSize;
    ${PROJECTION}
    uniform vec2 uParallaxOffset;
    uniform float uLayerZ;
    uniform float uExplode;
    uniform vec2 uCamOrbit;
    uniform float uLayerScale;

    varying vec2 vUv;
    varying vec2 vCanvasPos;

    void main() {
      vUv = aUv;
      vCanvasPos = aPos;

      // Normalized stage space centered at (0, 0), height = 2.0, width = 2 * aspect
      float stageAspect = uCanvasSize.x / uCanvasSize.y;
      vec2 p = vec2(
        ((aPos.x + uParallaxOffset.x) / uCanvasSize.x - 0.5) * 2.0 * stageAspect,
        (0.5 - (aPos.y + uParallaxOffset.y) / uCanvasSize.y) * 2.0
      );

      p *= uLayerScale;

      // Depth offset when in 3D exploded view
      float z = uLayerZ * uExplode;

      // Orbit rotation around Y and X (active smoothly as uExplode grows)
      float rotY = uCamOrbit.x * uExplode;
      float rotX = uCamOrbit.y * uExplode;

      float cy = cos(rotY), sy = sin(rotY);
      vec3 v = vec3(p.x * cy + z * sy, p.y, -p.x * sy + z * cy);

      float cx = cos(rotX), sx = sin(rotX);
      v = vec3(v.x, v.y * cx - v.z * sx, v.y * sx + v.z * cx);

      // Keep the full stack framed during inspection.
      float explodeZoom = mix(1.0, 0.72, uExplode);
      v.xy *= explodeZoom;

      // Gentle perspective divide when exploded
      float persp = 1.0 + v.z * 0.24 * uExplode;
      vec2 proj = v.xy / max(0.35, persp);

      float vp = uViewportSize.x / max(1.0, uViewportSize.y);
      vec2 ndc = project(vec2(proj.x/stageAspect,proj.y),stageAspect,vp,uExplode);
      gl_Position = vec4(ndc, 0.0, 1.0);
    }
  `;

  // Fragment shader: premultiplied alpha + per-layer shader VFX (beam shimmer, wing bioluminescence, lens vignette, exploded border)
  const LAYER_FS = `
    uniform sampler2D uTex;
    uniform vec4 uUvRect; // atlas rect: minU, minV, sizeU, sizeV
    uniform vec2 uLid; // square pose grid and fractional frame
    uniform float uOpacity;
    uniform float uTime;
    uniform int uEffectType; // 0=normal, 1=wings, 2=beam, 3=planet, 4=lens, 5=clock, 6=glass, 7=sky, 8=ribbon, 9=charm
    uniform float uVfxStrength;
    uniform float uPulse;
    uniform float uExplode;
    uniform vec4 uBboxUv; // minU, minV, maxU, maxV

    varying vec2 vUv;
    varying vec2 vCanvasPos;

    vec4 sampleLayer(vec2 localUv) {
      return texture2D(uTex, uUvRect.xy + localUv * uUvRect.zw);
    }

    void main() {
      vec4 col;
      if (uLid.x>1.) {
        float i=floor(uLid.y), j=min(i+1.,uLid.x*uLid.x-1.);
        vec2 a0=vec2(mod(i,uLid.x),floor(i/uLid.x));
        vec2 a1=vec2(mod(j,uLid.x),floor(j/uLid.x));
        col=mix(sampleLayer((vUv+a0)/uLid.x),sampleLayer((vUv+a1)/uLid.x),fract(uLid.y));
      } else col = sampleLayer(vUv);

      // Un-premultiply safely for color boost, then re-premultiply
      float a = col.a;
      vec3 rgb = (a > 0.002) ? (col.rgb / a) : vec3(0.0);

      vec2 uv = vCanvasPos / vec2(1024.0,576.0);
      if (uEffectType == 1) {
        // The wave travels out from the hinge and picks up the pale veins.
        vec2 ray = (uv-vec2(0.456,0.46))*vec2(1.778,1.0);
        float band = length(ray)*10.4-uTime*1.58+0.8*sin(6.0*ray.y-uTime*0.8);
        float glint = pow(0.5+0.5*cos(band),14.0);
        float vein = smoothstep(0.48,0.95,rgb.g)*smoothstep(0.26,0.85,rgb.r);
        float glow = (0.065*sin(band-0.4)+0.16*uPulse)*rgb.g+glint*(0.09+0.22*vein);
        rgb += vec3(0.52,1.0,0.9)*glow*uVfxStrength*(1.0-rgb*0.72);
      } else if (uEffectType == 2) {
        float phase = uv.y*23.0 - uTime*3.6;
        float light = pow(0.5+0.5*sin(phase),3.0) + 0.24*sin(phase*1.6);
        rgb += vec3(1.0,0.83,0.38)*(0.115*light+0.17*uPulse)*uVfxStrength;
      } else if (uEffectType == 3) {
        float dawn = 0.5+0.5*sin(uTime*0.72-uv.y*4.0);
        rgb += vec3(1.,0.82,0.52)*(0.045*dawn+uPulse*0.07)*rgb*rgb*uVfxStrength;
      } else if (uEffectType == 4) {
        vec2 p = (uv-0.5)*vec2(1.778,1.);
        float caustic = pow(0.5+0.5*cos(atan(p.y,p.x)*4.0-uTime*0.58),6.0);
        rgb += vec3(0.26,0.67,1.0)*(0.065*caustic+0.04*uPulse)*uVfxStrength;
      } else if (uEffectType == 5) {
        rgb += vec3(0.015,0.025,0.028)*sin(uTime*1.14)*uVfxStrength;
      } else if (uEffectType == 6) {
        // Follow light along the glass edge, fading out before the buried neck.
        float glint = exp(-pow(abs(uv.y-0.69-0.17*sin(uTime*0.72))*18.0,2.0));
        rgb += vec3(0.08,0.15,0.17)*glint*max(0.,rgb.b-rgb.r)*uVfxStrength;
      } else if (uEffectType == 7) {
        // Let existing bright stars catch the light at different times.
        float flicker = sin(uv.x*96.0+uv.y*72.0+uTime*2.2);
        float sky = (1.0-smoothstep(0.32,0.52,uv.y))*smoothstep(0.55,0.89,rgb.b);
        rgb += vec3(0.09,0.13,0.14)*sky*flicker*uVfxStrength;
      } else if (uEffectType == 8) {
        float fold = cos(34.0*uv.x+9.0*uv.y+uTime*2.25);
        rgb += vec3(0.064,0.061,0.05)*fold*uVfxStrength*rgb.b;
      } else if (uEffectType == 9) {
        float glint = pow(0.5+0.5*cos(uTime*2.8+vUv.x*2.0-vUv.y*3.2),10.0);
        rgb += vec3(0.20,0.22,0.23)*glint*rgb.b*uVfxStrength;
      }

      // Subtle glass card border in 3D exploded view so separated transparent layers read crisply
      if (uExplode > 0.05) {
        float bx = min(abs(vUv.x - uBboxUv.x), abs(vUv.x - uBboxUv.z));
        float by = min(abs(vUv.y - uBboxUv.y), abs(vUv.y - uBboxUv.w));
        float edge = 1.0 - smoothstep(0.0, 0.0045, min(bx, by));
        float borderAlpha = edge * 0.34 * uExplode;
        vec3 borderColor = vec3(0.37, 0.92, 0.83);
        vec3 premul = rgb * a * uOpacity;
        float outA = a * uOpacity + borderAlpha * (1.0 - a * uOpacity);
        vec3 outRgb = premul + borderColor * borderAlpha * (1.0 - a * uOpacity);
        gl_FragColor = vec4(outRgb, outA);
        return;
      }

      float finalA = a * uOpacity;
      gl_FragColor = vec4(rgb * finalA, finalA);
    }
  `;

  // Wireframe debug overlay shader
  const WIRE_VS = `
    attribute vec2 aPos;
    uniform vec2 uCanvasSize;
    uniform vec2 uViewportSize;
    ${PROJECTION}
    uniform vec2 uParallaxOffset;
    uniform float uLayerZ;
    uniform float uExplode;
    uniform vec2 uCamOrbit;
    uniform float uLayerScale;

    void main() {
      float stageAspect = uCanvasSize.x / uCanvasSize.y;
      vec2 p = vec2(
        ((aPos.x + uParallaxOffset.x) / uCanvasSize.x - 0.5) * 2.0 * stageAspect,
        (0.5 - (aPos.y + uParallaxOffset.y) / uCanvasSize.y) * 2.0
      ) * uLayerScale;

      float z = uLayerZ * uExplode;
      float rotY = uCamOrbit.x * uExplode;
      float rotX = uCamOrbit.y * uExplode;
      float cy = cos(rotY), sy = sin(rotY);
      vec3 v = vec3(p.x * cy + z * sy, p.y, -p.x * sy + z * cy);
      float cx = cos(rotX), sx = sin(rotX);
      v = vec3(v.x, v.y * cx - v.z * sx, v.y * sx + v.z * cx);
      v.xy *= mix(1.0, 0.72, uExplode);
      float persp = 1.0 + v.z * 0.24 * uExplode;
      vec2 proj = v.xy / max(0.35, persp);

      float vp = uViewportSize.x / max(1.0, uViewportSize.y);
      gl_Position = vec4(project(vec2(proj.x/stageAspect,proj.y),stageAspect,vp,uExplode),0.,1.);
    }
  `;

  const WIRE_FS = `
    uniform vec4 uColor;
    void main() {
      gl_FragColor = uColor;
    }
  `;

  // Bioluminescent Firefly & Golden Ember Particles
  const PARTICLE_VS = `
    attribute vec2 aPos;
    attribute float aSize;
    attribute float aAlpha;
    attribute float aHue; // 0 = cyan firefly, 1 = golden ember

    uniform vec2 uCanvasSize;
    uniform vec2 uViewportSize;
    ${PROJECTION}
    uniform float uDpr;

    varying float vAlpha;
    varying float vHue;

    void main() {
      vAlpha = aAlpha;
      vHue = aHue;
      float stageAspect = uCanvasSize.x / uCanvasSize.y;
      float vpAspect = uViewportSize.x / max(1.0, uViewportSize.y);
      vec2 xy = vec2(aPos.x/uCanvasSize.x,1.0-aPos.y/uCanvasSize.y)*2.0-1.0;
      vec2 ndc = project(xy,stageAspect,vpAspect,0.0);
      gl_Position = vec4(ndc, 0.0, 1.0);
      gl_PointSize = aSize * uDpr;
    }
  `;

  const PARTICLE_FS = `
    varying float vAlpha;
    varying float vHue;

    void main() {
      vec2 d = gl_PointCoord - vec2(0.5);
      float r = length(d);
      if (r > 0.5) discard;
      float core = exp(-r * r * 18.0);
      float halo = exp(-r * r * 5.2) * 0.55;
      float intensity = (core + halo) * vAlpha;

      vec3 cyan = vec3(0.45, 0.98, 0.88);
      vec3 gold = vec3(1.0, 0.88, 0.54);
      vec3 col = mix(cyan, gold, vHue);
      // Bright white-hot core
      col = mix(col, vec3(1.0), core * 0.55);
      gl_FragColor = vec4(col * intensity, intensity);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error("Shader compile error: " + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const highp = gl.getShaderPrecisionFormat && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    const precHeader = (highp && highp.precision > 0) ? "precision highp float;\n" : "precision mediump float;\n";
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, precHeader + vsSrc));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, precHeader + fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = (gl.getProgramInfoLog(p) || "").replace(/\u0000/g, "");
      throw new Error("Program link error: " + log);
    }
    return p;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // Vary the speed of a single nod continuously, with a slower return.
  function headTurn(t) {
    const p = 0.815*t + 0.16*Math.sin(t*0.48);
    return -Math.cos(p + 0.46*(1-Math.cos(p)) - 0.12*Math.sin(2*p));
  }

  class Spring1D {
    constructor(stiffness, damping) {
      this.x = 0;
      this.v = 0;
      this.k = stiffness;
      this.d = damping;
    }
    step(target, dt) {
      const f = (target - this.x) * this.k - this.v * this.d;
      this.v += f * dt;
      this.x += this.v * dt;
      return this.x;
    }
  }

  function buildGridMesh(bbox, cols, rows) {
    const [x0,y0,x1,y1] = bbox;
    const vertCount = (cols + 1) * (rows + 1);
    const basePos = new Float32Array(vertCount * 2);
    const curPos = new Float32Array(vertCount * 2);
    const uvs = new Float32Array(vertCount * 2);

    let vi = 0;
    for (let r = 0; r <= rows; r++) {
      const ty = r / rows;
      const y = y0 + (y1 - y0) * ty;
      for (let c = 0; c <= cols; c++) {
        const tx = c / cols;
        const x = x0 + (x1 - x0) * tx;
        basePos[vi] = x;
        basePos[vi + 1] = y;
        curPos[vi] = x;
        curPos[vi + 1] = y;
        uvs[vi] = tx;
        uvs[vi + 1] = ty;
        vi += 2;
      }
    }

    const triIndices = [];
    const wireIndices = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i0 = r * (cols + 1) + c;
        const i1 = i0 + 1;
        const i2 = i0 + (cols + 1);
        const i3 = i2 + 1;
        triIndices.push(i0, i2, i1, i1, i2, i3);
        wireIndices.push(i0, i1, i0, i2, i1, i2);
        if (c === cols - 1) wireIndices.push(i1, i3);
        if (r === rows - 1) wireIndices.push(i2, i3);
      }
    }

    return {
      cols,
      rows,
      vertCount,
      basePos,
      curPos,
      uvs,
      bboxUv: [0, 0, 1, 1],
      triIndices: new Uint16Array(triIndices),
      wireIndices: new Uint16Array(wireIndices),
    };
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Failed to load image: " + src));
      img.src = src;
    });
  }

  class FireflyLive2DEngine {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        premultipliedAlpha: true,
        depth: false,
        powerPreference: "low-power",
        preserveDrawingBuffer: false,
      });
      if (!gl) {
        throw new Error("WebGL is not available in this browser.");
      }
      this.gl = gl;

      this.layerProg = createProgram(gl, LAYER_VS, LAYER_FS);
      this.wireProg = createProgram(gl, WIRE_VS, WIRE_FS);
      this.particleProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);

      this.locLayer = {
        aPos: gl.getAttribLocation(this.layerProg, "aPos"),
        aUv: gl.getAttribLocation(this.layerProg, "aUv"),
        uCanvasSize: gl.getUniformLocation(this.layerProg, "uCanvasSize"),
        uViewportSize: gl.getUniformLocation(this.layerProg, "uViewportSize"),
        uFill: gl.getUniformLocation(this.layerProg, "uFill"),
        uEyeView: gl.getUniformLocation(this.layerProg, "uEyeView"),
        uLid: gl.getUniformLocation(this.layerProg, "uLid"),
        uParallaxOffset: gl.getUniformLocation(this.layerProg, "uParallaxOffset"),
        uLayerZ: gl.getUniformLocation(this.layerProg, "uLayerZ"),
        uExplode: gl.getUniformLocation(this.layerProg, "uExplode"),
        uCamOrbit: gl.getUniformLocation(this.layerProg, "uCamOrbit"),
        uLayerScale: gl.getUniformLocation(this.layerProg, "uLayerScale"),
        uTex: gl.getUniformLocation(this.layerProg, "uTex"),
        uOpacity: gl.getUniformLocation(this.layerProg, "uOpacity"),
        uTime: gl.getUniformLocation(this.layerProg, "uTime"),
        uEffectType: gl.getUniformLocation(this.layerProg, "uEffectType"),
        uVfxStrength: gl.getUniformLocation(this.layerProg, "uVfxStrength"),
        uPulse: gl.getUniformLocation(this.layerProg, "uPulse"),
        uBboxUv: gl.getUniformLocation(this.layerProg, "uBboxUv"),
        uUvRect: gl.getUniformLocation(this.layerProg, "uUvRect"),
      };

      this.locWire = {
        aPos: gl.getAttribLocation(this.wireProg, "aPos"),
        uCanvasSize: gl.getUniformLocation(this.wireProg, "uCanvasSize"),
        uViewportSize: gl.getUniformLocation(this.wireProg, "uViewportSize"),
        uFill: gl.getUniformLocation(this.wireProg, "uFill"),
        uEyeView: gl.getUniformLocation(this.wireProg, "uEyeView"),
        uParallaxOffset: gl.getUniformLocation(this.wireProg, "uParallaxOffset"),
        uLayerZ: gl.getUniformLocation(this.wireProg, "uLayerZ"),
        uExplode: gl.getUniformLocation(this.wireProg, "uExplode"),
        uCamOrbit: gl.getUniformLocation(this.wireProg, "uCamOrbit"),
        uLayerScale: gl.getUniformLocation(this.wireProg, "uLayerScale"),
        uColor: gl.getUniformLocation(this.wireProg, "uColor"),
      };

      this.locParticle = {
        aPos: gl.getAttribLocation(this.particleProg, "aPos"),
        aSize: gl.getAttribLocation(this.particleProg, "aSize"),
        aAlpha: gl.getAttribLocation(this.particleProg, "aAlpha"),
        aHue: gl.getAttribLocation(this.particleProg, "aHue"),
        uCanvasSize: gl.getUniformLocation(this.particleProg, "uCanvasSize"),
        uViewportSize: gl.getUniformLocation(this.particleProg, "uViewportSize"),
        uFill: gl.getUniformLocation(this.particleProg, "uFill"),
        uEyeView: gl.getUniformLocation(this.particleProg, "uEyeView"),
        uDpr: gl.getUniformLocation(this.particleProg, "uDpr"),
      };

      this.layers = [];
      this.layerMap = new Map();
      this.atlasTex = null;
      this.atlasSize = null;

      // Interactive parameters
      this.params = {
        fill: false,
        particles: true,
        fps: 60,
        wind: 1.0,
        breath: 1.0,
        parallax: 1.0,
        eyeView: false,
        gaze: 0.0,
        manualBlink: 0.0,
        explodeSpacing: 1.0,
        vfx: 1.0,
        autoMotion: true,
        wireframe: false,
        paused: false,
        explodedMode: false,
        reducedMotion: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      };

      // Runtime state
      this.time = 0;
      this.lastTs = 0;
      this.pointerTargetX = 0;
      this.pointerTargetY = 0;
      this.pointerActive = false;
      this.lastPointerTs = -10;
      this.lookX = new Spring1D(26, 8.2);
      this.lookY = new Spring1D(26, 8.2);
      this.gazeX = this.gazeY = this.lid = 0;
      this.hairSway = new Spring1D(18, 4.2);
      this.charmSwing = new Spring1D(32, 3.8);
      this.wingSway = new Spring1D(14, 3.6);
      this.explodeLerp = 0;
      this.pulseEnergy = 0;

      // Orbit drag for 3D exploded view
      this.orbitYaw = -0.42;
      this.orbitPitch = 0.09;
      this.orbitTargetYaw = -0.42;
      this.orbitTargetPitch = 0.09;

      // Natural blink state machine
      this.blinkTimer = 1.8;
      this.blinkPhase = -1; // -1 = idle, 0..1 = closing/opening
      this.blinkDuration = 0.24;
      this.blinkDouble = false;
      this.blinkValue = 0;

      // Particles
      this.particles = [];
      this._initParticles(62);
      this.particlePosBuf = gl.createBuffer();
      this.particleSizeBuf = gl.createBuffer();
      this.particleAlphaBuf = gl.createBuffer();
      this.particleHueBuf = gl.createBuffer();

      this._rafId = 0;
      this.resize();
    }

    _initParticles(count) {
      this.particles = [];
      for (let i = 0; i < count; i++) {
        this.particles.push(this._spawnParticle(true));
      }
      this.pPosArr = new Float32Array(count * 2);
      this.pSizeArr = new Float32Array(count);
      this.pAlphaArr = new Float32Array(count);
      this.pHueArr = new Float32Array(count);
    }

    _spawnParticle(randomLife) {
      const isGold = Math.random() < 0.38;
      let x, y;
      if (isGold) {
        // Concentrate golden embers along diagonal beam
        const t = Math.random();
        x = 580 - t * 140 + (Math.random() - 0.5) * 170;
        y = t * CANVAS_H;
      } else {
        // Concentrate cyan fireflies around wings and glass
        x = 90 + Math.random() * 680;
        y = 40 + Math.random() * 520;
      }
      const lifeMax = 3.2 + Math.random() * 4.5;
      return {
        x,
        y,
        vx: (Math.random() - 0.5) * 14 - (isGold ? 5 : 8),
        vy: -(12 + Math.random() * 24),
        size: isGold ? (2.6 + Math.random() * 4.6) : (3.4 + Math.random() * 6.5),
        phase: Math.random() * Math.PI * 2,
        freq: 1.5 + Math.random() * 2.4,
        age: randomLife ? Math.random() * lifeMax : 0,
        lifeMax,
        hue: isGold ? 1.0 : 0.0,
      };
    }

    _createTexture(img) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.getError(); // clear any stale error before a potentially large upload
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      const uploadError = gl.getError();
      if (uploadError !== gl.NO_ERROR) {
        throw new Error(
          "Texture upload failed (WebGL error 0x" + uploadError.toString(16) + ") for " +
          ((img.naturalWidth || img.width) + "x" + (img.naturalHeight || img.height))
        );
      }
      return tex;
    }

    _createLayer(spec, tex) {
      const gl = this.gl;
      const [x0,y0,x1,y1] = spec.bbox;
      const fine = spec.group==="blink" || spec.id.startsWith("09") ||
        spec.id==="08_char_torso" || spec.id==="06_char_right_arm" || spec.id==="06b_char_charm";
      const spacing = fine ? 2 : ["char","wing"].includes(spec.group) ? 8 : 16;
      const mesh = buildGridMesh(spec.bbox, Math.ceil((x1-x0)/spacing), Math.ceil((y1-y0)/spacing));

      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.curPos, gl.DYNAMIC_DRAW);

      const uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.STATIC_DRAW);

      const triBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.triIndices, gl.STATIC_DRAW);

      const wireBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.wireIndices, gl.STATIC_DRAW);

      let effectType = 0;
      if (spec.group === "wing") effectType = 1;
      else if (spec.id === "11_vfx_golden_beam") effectType = 2;
      else if (spec.id === "02_bg_planet_rainbow") effectType = 3;
      else if (spec.id === "12_fg_lens_ring") effectType = 4;
      else if (spec.id === "13_fg_clock") effectType = 5;
      else if (spec.group === "prop") effectType = 6;
      else if (spec.id === "01_bg_deep_sky") effectType = 7;
      else if (spec.id === "05b_char_ribbon") effectType = 8;
      else if (spec.id === "06b_char_charm") effectType = 9;

      let uvRect = [0, 0, 1, 1];
      if (!tex && this.atlasSize && spec.uv) {
        const aw = this.atlasSize[0];
        const ah = this.atlasSize[1];
        uvRect = [spec.uv[0] / aw, spec.uv[1] / ah, spec.uv[2] / aw, spec.uv[3] / ah];
      }

      return {
        spec,
        tex,
        mesh,
        posBuf,
        uvBuf,
        triBuf,
        wireBuf,
        effectType,
        uvRect,
        visible: spec.visible,
        userVisible: spec.visible,
        parallaxOffset: [0, 0],
        layerScale: 1.0,
        opacity: 1.0,
      };
    }

    _setLayers(results) {
      results.sort((a, b) => a.spec.zIndex - b.spec.zIndex);
      this.layers = results;
      this.layerMap.clear();
      for (const l of results) {
        this.layerMap.set(l.spec.id, l);
      }
      this.render();
    }

    async loadManifest(manifest, onProgress) {
      const gl = this.gl;

      if (manifest.atlas) {
        const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        if (manifest.atlas.width > maxTex || manifest.atlas.height > maxTex) {
          throw new Error(
            "Atlas " + manifest.atlas.width + "x" + manifest.atlas.height +
            " exceeds MAX_TEXTURE_SIZE " + maxTex
          );
        }
        const img = await loadImage(manifest.atlas.src);
        this.atlasTex = this._createTexture(img);
        this.atlasSize = [manifest.atlas.width, manifest.atlas.height];
        const total = manifest.layers.length;
        let loaded = 0;
        const results = manifest.layers.map((spec) => {
          const layer = this._createLayer(spec, null);
          loaded++;
          if (onProgress) onProgress(loaded, total);
          return layer;
        });
        this._setLayers(results);
        return manifest;
      }

      this.atlasTex = null;
      this.atlasSize = null;
      const total = manifest.layers.length;
      let loaded = 0;
      const loadOne = (spec) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const tex = this._createTexture(img);
            const layer = this._createLayer(spec, tex);
            loaded++;
            if (onProgress) onProgress(loaded, total);
            resolve(layer);
          };
          img.onerror = () => reject(new Error("Failed to load layer texture: " + spec.id));
          img.src = manifest.data[spec.id];
        });

      const results = await Promise.all(manifest.layers.map(loadOne));
      this._setLayers(results);
      return manifest;
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.dpr = dpr;
      this.gl.viewport(0, 0, w, h);
    }

    setPointer(normX, normY) {
      this.pointerTargetX = clamp(normX, -1, 1);
      this.pointerTargetY = clamp(normY, -1, 1);
      this.pointerActive = true;
      this.lastPointerTs = this.time;
    }

    releasePointer() {
      this.pointerActive=false;
      this.pointerTargetX=this.pointerTargetY=this.gazeX=this.gazeY=0;
      this.lookX.x=this.lookX.v=this.lookY.x=this.lookY.v=0;
    }

    addOrbitDelta(dx, dy) {
      this.orbitTargetYaw = clamp(this.orbitTargetYaw + dx * 0.006, -0.82, 0.82);
      this.orbitTargetPitch = clamp(this.orbitTargetPitch + dy * 0.005, -0.35, 0.35);
    }

    triggerBlink(doubleBlink = false) {
      this.blinkPhase = 0;
      this.blinkDuration = 0.265;
      this.blinkDouble = doubleBlink;
    }

    triggerAfterflarePulse() {
      this.pulseEnergy = 1.0;
      this.triggerBlink(false);
      // Burst extra golden/cyan energy into nearby particles
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.vy = -32 - Math.random() * 16;
        p.vx += (Math.random() - 0.5) * 28;
      }
    }

    setLayerVisible(id, visible) {
      const l = this.layerMap.get(id);
      if (l) {
        l.userVisible = visible;
        l.visible = visible;
      }
    }

    start() {
      if (this._rafId) return;
      this.lastTs = performance.now();
      let lastUpdate = this.lastTs;
      const tick = (now) => {
        this._rafId = requestAnimationFrame(tick);
        const interval = 1000 / this.params.fps;
        if (this.params.paused || now - this.lastTs < interval - 0.5) return;
        this.lastTs += interval * Math.max(1, Math.floor((now - this.lastTs + 0.5) / interval));
        const dt = clamp((now - lastUpdate) / 1000, 0.001, 0.125);
        lastUpdate = now;
        this.update(dt);
        this.render();
      };
      this._rafId = requestAnimationFrame(tick);
    }

    stop() {
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = 0;
      }
    }

    update(dt) {
      const motionScale = this.params.reducedMotion ? 0.15 : 1.0;
      this.time += dt * motionScale;
      const t = this.time;

      // Decay AfterFlare burst pulse smoothly
      this.pulseEnergy = Math.max(0, this.pulseEnergy - dt * 0.85);

      // Smoothly transition between stage view and 3D exploded view
      const explodeGoal = this.params.explodedMode ? 1.0 : 0.0;
      this.explodeLerp += (explodeGoal - this.explodeLerp) * Math.min(1, dt * 6.5);
      this.orbitYaw += (this.orbitTargetYaw - this.orbitYaw) * Math.min(1, dt * 7.5);
      this.orbitPitch += (this.orbitTargetPitch - this.orbitPitch) * Math.min(1, dt * 7.5);

      // Autonomous gentle camera drift when pointer is idle
      let targetX = this.pointerTargetX;
      let targetY = this.pointerTargetY;
      if (this.params.autoMotion) {
        const idle = this.pointerActive ? smoothstep(3.2,4.55,t-this.lastPointerTs) : 1;
        targetX += idle*(Math.sin(t*0.42)*0.42 + Math.sin(t*0.19)*0.18 - targetX);
        targetY += idle*(Math.cos(t*0.34)*0.28 - targetY);
      }

      const lx = this.lookX.step(targetX, dt);
      const ly = this.lookY.step(targetY, dt);
      const hairLag = this.hairSway.step(-this.lookX.v * 0.25 + Math.sin(t * 1.15) * 0.35, dt);
      const wingLag = this.wingSway.step(this.pulseEnergy * 0.9 - this.lookY.v * 0.12, dt);

      // Natural Blink State Machine
      if (this.params.breath === 0 && this.params.manualBlink === 0) {
        this.blinkValue = 0;
      } else if (this.params.manualBlink > 0.005) {
        this.blinkValue = this.params.manualBlink;
      } else {
        if (this.blinkPhase >= 0) {
          this.blinkPhase += dt / this.blinkDuration;
          if (this.blinkPhase >= 1) {
            if (this.blinkDouble) {
              this.blinkDouble = false;
              this.blinkPhase = 0;
              this.blinkDuration = 0.2;
            } else {
              this.blinkPhase = -1;
              this.blinkValue = 0;
            }
          } else {
            // Fast close (0..0.38), soft hold, smooth open (0.45..1.0)
            const p = this.blinkPhase;
            if (p < 0.38) this.blinkValue = smoothstep(0, 0.38, p);
            else if (p < 0.5) this.blinkValue = 1.0;
            else this.blinkValue = 1.0 - smoothstep(0.5, 1.0, p);
          }
        } else {
          this.blinkTimer -= dt;
          if (this.blinkTimer <= 0) {
            this.triggerBlink(Math.random() < 0.22);
            this.blinkTimer = 2.8 + Math.random() * 3.4;
          }
          this.blinkValue = 0;
        }
      }

      const closed=this.layerMap.get("10_char_head_blink")?.userVisible;
      const half=this.layerMap.get("10a_char_head_half")?.userVisible;
      this.lid=closed?1:half ? 0.5 : clamp(this.blinkValue,0,1);
      // The waist, thighs and ground share a fixed origin. Adjacent pieces
      // use identical vertices along joints, including both eyelid frames.
      const breath = this.params.breath * motionScale;
      const windAmp = this.params.wind * motionScale;
      const follow = this.params.parallax * motionScale;
      const turn = this.params.autoMotion ? headTurn(t) : 0;
      const drag = this.params.autoMotion ? headTurn(t-0.38)-turn : 0;
      const phase = t*1.29+0.18*Math.sin(0.57*t);
      const inhale = (Math.sin(phase)+0.09*Math.sin(2*phase-0.6))*breath;
      const settle = Math.sin(phase-0.24)*breath;
      // A small change of posture from the waist. The neck follows the
      // shoulders a fraction later, with its own pivot just under the ear.
      const lean = -0.0065*inhale + 0.002*turn*breath;
      const neckX = -0.42*settle + 0.76*lx*follow + 0.3*turn*breath;
      const neckY = -0.97*settle + 0.38*ly*follow;
      const angle = clamp(0.017*lx*follow + 0.006*ly*follow + 0.048*turn*breath,-0.095,0.095);
      const roll = Math.sin(angle), tilt = Math.cos(angle)-1;
      // The irises settle before the neck. Short fixations at rest avoid
      // continuous eye drift. Use a time-based response even at low FPS.
      const idle=this.pointerActive ? (this.params.autoMotion?smoothstep(3.2,4.55,t-this.lastPointerTs):0) : 1;
      const beatTime=t%12.8;
      const glance=(s,d)=>smoothstep(s,s+.11,beatTime)-smoothstep(s+d,s+d+.16,beatTime);
      const auto=this.params.autoMotion ? idle : 0;
      const sx=auto*(.34*glance(1.1,1.08)-.39*glance(4.7,1.3)+.21*glance(9,1.65));
      const sy=auto*(-.19*glance(1.1,1.08)+.12*glance(4.7,1.3)+.27*glance(9,1.65));
      const tracking=clamp(this.params.gaze*follow,0,1.24);
      const response=1-Math.exp(-dt*23);
      this.gazeX+=response*(this.pointerTargetX*(1-idle)+sx-this.gazeX);
      this.gazeY+=response*(this.pointerTargetY*(1-idle)+sy-this.gazeY);
      if(!tracking) this.gazeX=this.gazeY=0;
      // Map screen direction into the tilted eye sockets. Limit each pair
      // on one ellipse so looking into a corner cannot double its travel.
      const phi=51*Math.PI/180+angle, co=Math.cos(phi), sn=Math.sin(phi);
      const reach=tracking/Math.max(1,Math.hypot(this.gazeX,this.gazeY)*tracking/1.13);
      const horizontal=reach*(co*this.gazeX+sn*this.gazeY);
      const vertical=reach*(co*this.gazeY-sn*this.gazeX);
      const pulse = this.pulseEnergy;
      const gust = clamp(hairLag,-0.8,0.8);
      const beat = clamp(wingLag,-0.6,1);
      const swing = this.charmSwing.step(0.19*Math.sin(t*2.25-0.5)+0.065*Math.sin(t*3.46)
        + 0.11*gust - 0.16*pulse,dt);
      const pendulum = clamp(swing*windAmp,-0.35,0.35);
      const windTime = t*1.72 + 0.25*Math.sin(t*0.83);
      const wingTime = t*1.37 + 0.26*Math.sin(t*0.57);
      for (const layer of this.layers) {
        const {id,group} = layer.spec;
        // The hidden PSD expressions are pose controls. Only the continuous
        // upper/lower pair draws at runtime, never a second set of lashes.
        if(group==="blink") {layer.visible=false;continue;}
        const eye=layer.spec.eye;
        if(eye) {
          layer.visible=layer.userVisible && this.layerMap.get('09_char_head').visible;
          if(eye.side) {
            const far=eye.side==='far', glint=eye.role==='glint';
            // Distances in native 2K pixels. The far iris is foreshortened.
            const w=far?1.32:2.82, h=far?1.42:1.93;
            const shine=glint?1-.19*tracking:1;
            const u=horizontal*w*shine;
            const v=vertical*h*shine;
            if(eye.role!=='white') {
              layer.parallaxOffset[0]=(co*u-sn*v)/2.5;
              layer.parallaxOffset[1]=(sn*u+co*v)/2.5;
            }
            layer.opacity=(1-smoothstep(.89,.985,this.lid))*
              (glint ? 1-tracking*(.075+.063*Math.sin(t*2.54+horizontal*1.5)) : 1);
          }
        }
        if (id === "02_bg_planet_rainbow") {
          layer.parallaxOffset[0]=follow*(-2.4*lx+1.45*Math.sin(t*0.39));
          layer.parallaxOffset[1]=follow*(-1.4*ly+1.05*Math.cos(t*0.45));
        }
        if (!layer.visible || !["wing","char","blink"].includes(group)) continue;
        const {basePos:base,curPos:cur} = layer.mesh;
        const isStreamer = id === "05b_char_ribbon";
        const backHair = id === "05_char_hair_back";
        const upper = id === "03_vfx_wings", inner = id === "03c_vfx_inner_wing";
        const highLock = id === "05c_char_hair_top";
        const sideLock = id === "09b_char_side_lock";
        const butterfly = id === "09c_char_butterfly";
        const charm = id === "06b_char_charm";
        const arm = id === "06_char_right_arm" || charm;
        const skirtLayer = id === "07b_char_skirt";
        const lowerBody = id === "07_char_lower_body";
        for (let i=0;i<base.length;i+=2) {
          const x=base[i], y=base[i+1];
          if (group === "wing") {
            // Each wing bends from the root. The upper edge meets the printed
            // icon and the long streamer fades back to rest at the frame edge.
            const span = smoothstep(451,225,x);
            const tail = smoothstep(292,442,y);
            const tip = upper ? smoothstep(112,209,x) : inner ? smoothstep(231,290,x) : smoothstep(576,473,y);
            const free = windAmp*span*tip;
            // The two membranes fan apart. Bending and torsion arrive at
            // the tips later, especially on the long lower tail.
            // The dark point passes under the sweeping ribbon. Carry both
            // surfaces together at the overlap, leaving their outer spans free.
            const seam = inner ? smoothstep(210,276,y) : 0;
            const phase = wingTime - (441-x)*0.005 - (y-245)*0.007 - (upper?0:inner?0.62+0.51*seam:1.13);
            const fan = Math.sin(phase) + 0.17*Math.sin(phase*2.0-0.6);
            const twist = Math.cos(phase*1.55 + (x-300)*0.014 + (y-261)*0.012);
            const spread = upper ? -13.6 : inner ? -5.5+14.3*seam : 8.8+tail*5.2;
            const reach = upper ? -6.2 : inner ? -3.2-1.3*seam : -4.5-tail*5.3;
            cur[i] = x + free*(reach*fan + (upper?3.3:3.8+tail*3.1)*twist + 2.0*gust);
            cur[i+1] = y + free*(spread*(fan+0.25*beat)+3.2*twist-3.8*beat);
            continue;
          }
          // The hand spans the head and torso textures. Use the same chest
          // transform on both and taper only below the brooch, into the belt.
          const beam = smoothstep(14,43,Math.abs(x-(593-0.353*y)));
          const ribs = smoothstep(214,clamp(193+0.3*(x-580),180,196),y);
          let dx = ribs*lean*clamp(210-y,0,74);
          let dy = ribs*(-0.92*inhale + lean*clamp(x-554,-32,58));
          // Preserve the face, both lids and jaw as one rigid shape. Blend
          // along the sloping collar and stop before the fingers.
          const head = smoothstep(558,587,x)*smoothstep(176,156,y-clamp((x-601)*0.28,-5,6));
          dx += head*(neckX + (x-592)*tilt - (y-143)*roll - dx);
          dy += head*(neckY + (x-592)*roll + (y-143)*tilt - dy);
          if (arm) {
            const hand = smoothstep(520,496,x);
            dx += hand*(-0.22*settle - dx);
            dy += hand*(-0.55*settle - dy);
          }
          // Fine hair bends behind the turn. Leave the lash line and the
          // contact points at the temple and the scarf on the common mesh.
          if (sideLock) {
            const end = smoothstep(133,164,y)*smoothstep(634,645,x);
            const trail = 1.82*Math.sin(t*2.31-y*0.043) + 0.42*gust - 2.45*drag;
            dx += windAmp*end*Math.max(-1.92,trail);
            dy += windAmp*end*(0.62*Math.sin(t*2.31-0.8)+0.24*trail);
          } else if (butterfly) {
            const free = smoothstep(612.5,623,x)*smoothstep(166.5,175,y);
            dx += free*windAmp*(1.25*Math.sin(t*2.65-1.1)-1.6*drag);
            dy += free*windAmp*(1.25*Math.sin(t*2.17-0.4)+1.0*drag);
          } else if (charm) {
            const ca = Math.cos(pendulum)-1, sa = Math.sin(pendulum);
            dx += ca*(x-483.4)-sa*(y-164.8);
            dy += sa*(x-483.4)+ca*(y-164.8);
          }
          // Only loose strands and the white ribbon receive hair wind.
          // The entire palm, cuff and pendant attachment follow the shoulder.
          let hair = backHair || highLock || isStreamer ?
            smoothstep(533,375,x)*(1-smoothstep(110,220,y)*smoothstep(386,463,x)) : 0;
          if (backHair) hair *= 1-smoothstep(162,182,y)*smoothstep(430,451,x);
          const ph = windTime+(x-530)*0.016+(y-122)*0.007;
          const loose = isStreamer ? smoothstep(475,390,x) : 0;
          const curl = highLock ? smoothstep(89,40,y) : 0;
          const flutter=ph-0.82*loose+0.47*curl;
          dx += windAmp*hair*((3.85+2.5*loose+1.8*curl)*Math.cos(flutter)+2.4*gust);
          dy += windAmp*hair*((12.7+2.65*loose+2.3*curl)*Math.sin(flutter)
            + 3.18*Math.sin(flutter*1.62-0.45)+1.6*gust);
          if (isStreamer) {
            // Project a travelling twist across the two faces of the loop.
            // The ribbon passes behind the fingertips on its own mesh.
            const fold = t*2.34 + (x-476)*0.037 - 0.75;
            const cross = Math.tanh((y-115)/33);
            dx += windAmp*loose*(2.65*cross*Math.sin(fold)-2.1*drag);
            dy += windAmp*loose*(4.25*Math.sin(fold)+2.25*cross*Math.cos(fold));
          } else if (backHair) {
            const end = smoothstep(149,192,y)*smoothstep(440,392,x);
            dx += windAmp*end*(4.9*Math.sin(t*2.28-1.2)+2.3*gust);
            dy += windAmp*end*3.1*Math.cos(t*2.18+(x-397)*0.05);
          }
          const skirt = skirtLayer || lowerBody ? smoothstep(496,411,x)*smoothstep(255,209,y) : 0;
          dy += skirt*windAmp*(8.35*Math.sin(windTime+(x-486)*0.025-0.83)+1.7*Math.sin(t*2.56));
          dx += skirt*windAmp*2.5*Math.cos(windTime+(x-486)*0.025);
          // Only the free boot swings. Keep the inner boot against the glass.
          const boot = smoothstep(315,430,y)*smoothstep(604,627,x);
          dx += boot*2.2*breath*Math.sin(t*1.19-0.45);
          cur[i] = x + dx*beam;
          cur[i+1] = y + dy*beam;
        }
      }

      // Update Firefly & Golden Ember Particles
      if (!this.params.particles || this.params.vfx === 0) return;
      const pCount = this.particles.length;
      const pointerCanvasX = (lx * 0.5 + 0.5) * CANVAS_W;
      const pointerCanvasY = (ly * 0.5 + 0.5) * CANVAS_H;

      for (let i = 0; i < pCount; i++) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.lifeMax || p.y < -30 || p.x < -40 || p.x > CANVAS_W + 40) {
          this.particles[i] = this._spawnParticle(false);
          this.pAlphaArr[i] = 0;
          continue;
        }
        // Gentle swirl + pointer breeze repulsion
        const swirlX = Math.sin(t * p.freq + p.phase) * 16.0 * windAmp;
        const dx = p.x - pointerCanvasX;
        const dy = p.y - pointerCanvasY;
        const dist2 = dx * dx + dy * dy + 2200;
        const push = (this.pointerActive ? 14000 / dist2 : 0) * dt;

        p.x += (p.vx + swirlX) * dt + dx * push * 0.04;
        p.y += p.vy * dt + dy * push * 0.04;
        // Gently damp burst velocity back to calm drift
        p.vy += (-16 - p.vy) * dt * 0.7;

        const lifeRatio = p.age / p.lifeMax;
        const fade = Math.sin(lifeRatio * Math.PI);
        const twinkle = 0.55 + 0.45 * Math.sin(t * (p.freq * 2.1) + p.phase);

        this.pPosArr[i * 2] = p.x;
        this.pPosArr[i * 2 + 1] = p.y;
        this.pSizeArr[i] = p.size * (0.8 + 0.4 * twinkle + this.pulseEnergy * 0.45);
        this.pAlphaArr[i] = fade * twinkle * 0.43 * this.params.vfx * smoothstep(35,73,Math.hypot(p.x-609,p.y-135)) * (1.0 - this.explodeLerp * 0.85);
        this.pHueArr[i] = p.hue;
      }
    }

    render() {
      const gl = this.gl;
      gl.clearColor(0.02, 0.032, 0.072, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const vpW = this.canvas.width;
      const vpH = this.canvas.height;
      const spacing = this.params.explodeSpacing;

      // 1. Draw layers in exact bottom-to-top Z order
      gl.useProgram(this.layerProg);
      gl.uniform2f(this.locLayer.uCanvasSize, CANVAS_W, CANVAS_H);
      gl.uniform2f(this.locLayer.uViewportSize, vpW, vpH);
      gl.uniform1f(this.locLayer.uFill, this.params.fill ? 1 : 0);
      gl.uniform1f(this.locLayer.uEyeView,this.params.eyeView?1:0);
      gl.uniform1f(this.locLayer.uExplode, this.explodeLerp);
      gl.uniform2f(this.locLayer.uCamOrbit, this.orbitYaw, this.orbitPitch);
      gl.uniform1f(this.locLayer.uTime, this.time);
      gl.uniform1f(this.locLayer.uVfxStrength, this.params.vfx);
      gl.uniform1f(this.locLayer.uPulse, this.pulseEnergy);

      gl.activeTexture(gl.TEXTURE0);
      if (this.atlasTex) {
        gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      }

      const totalLayers = this.layers.length;
      for (let i = 0; i < totalLayers; i++) {
        const layer = this.layers[i];
        if (!layer.visible || layer.opacity <= 0.005) continue;

        const zNorm = ((i / Math.max(1, totalLayers - 1)) - 0.5) * 1.9 * spacing;

        gl.bindBuffer(gl.ARRAY_BUFFER, layer.posBuf);
        if (["wing","char","blink"].includes(layer.spec.group)) gl.bufferSubData(gl.ARRAY_BUFFER, 0, layer.mesh.curPos);
        gl.enableVertexAttribArray(this.locLayer.aPos);
        gl.vertexAttribPointer(this.locLayer.aPos, 2, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, layer.uvBuf);
        gl.enableVertexAttribArray(this.locLayer.aUv);
        gl.vertexAttribPointer(this.locLayer.aUv, 2, gl.FLOAT, false, 0, 0);

        gl.activeTexture(gl.TEXTURE0);
        if (!this.atlasTex) {
          gl.bindTexture(gl.TEXTURE_2D, layer.tex);
        }
        gl.uniform1i(this.locLayer.uTex, 0);

        const r = layer.uvRect;
        gl.uniform4f(this.locLayer.uUvRect, r[0], r[1], r[2], r[3]);

        gl.uniform2f(this.locLayer.uParallaxOffset, layer.parallaxOffset[0], layer.parallaxOffset[1]);
        gl.uniform1f(this.locLayer.uLayerZ, zNorm);
        gl.uniform1f(this.locLayer.uLayerScale, layer.layerScale);
        gl.uniform1f(this.locLayer.uOpacity, layer.opacity);
        gl.uniform1i(this.locLayer.uEffectType, layer.effectType);
        const grid=layer.spec.eye?.grid || 1;
        gl.uniform2f(this.locLayer.uLid,grid,this.lid*(grid*grid-1));
        const b = layer.mesh.bboxUv;
        gl.uniform4f(this.locLayer.uBboxUv, b[0], b[1], b[2], b[3]);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, layer.triBuf);
        gl.drawElements(gl.TRIANGLES, layer.mesh.triIndices.length, gl.UNSIGNED_SHORT, 0);
      }

      // 2. Optional Live2D ArtMesh Wireframe Overlay
      if (this.params.wireframe) {
        gl.useProgram(this.wireProg);
        gl.uniform2f(this.locWire.uCanvasSize, CANVAS_W, CANVAS_H);
        gl.uniform2f(this.locWire.uViewportSize, vpW, vpH);
        gl.uniform1f(this.locWire.uFill, this.params.fill ? 1 : 0);
        gl.uniform1f(this.locWire.uEyeView,this.params.eyeView?1:0);
        gl.uniform1f(this.locWire.uExplode, this.explodeLerp);
        gl.uniform2f(this.locWire.uCamOrbit, this.orbitYaw, this.orbitPitch);

        for (let i = 0; i < totalLayers; i++) {
          const layer = this.layers[i];
          if (!layer.visible || layer.opacity <= 0.01) continue;
          if (!["char", "wing", "vfx"].includes(layer.spec.group)) continue;

          const zNorm = ((i / Math.max(1, totalLayers - 1)) - 0.5) * 1.9 * spacing;
          gl.bindBuffer(gl.ARRAY_BUFFER, layer.posBuf);
          gl.enableVertexAttribArray(this.locWire.aPos);
          gl.vertexAttribPointer(this.locWire.aPos, 2, gl.FLOAT, false, 0, 0);

          gl.uniform2f(this.locWire.uParallaxOffset, layer.parallaxOffset[0], layer.parallaxOffset[1]);
          gl.uniform1f(this.locWire.uLayerZ, zNorm);
          gl.uniform1f(this.locWire.uLayerScale, layer.layerScale);
          if (layer.spec.group === "char") {
            gl.uniform4f(this.locWire.uColor, 0.37, 0.92, 0.83, 0.42);
          } else {
            gl.uniform4f(this.locWire.uColor, 0.96, 0.83, 0.53, 0.34);
          }

          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, layer.wireBuf);
          gl.drawElements(gl.LINES, layer.mesh.wireIndices.length, gl.UNSIGNED_SHORT, 0);
        }
      }

      // 3. Bioluminescent Firefly & Ember Particles (Additive Glow)
      if (this.params.particles && this.params.vfx > 0.02 && this.explodeLerp < 0.88) {
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(this.particleProg);
        gl.uniform2f(this.locParticle.uCanvasSize, CANVAS_W, CANVAS_H);
        gl.uniform2f(this.locParticle.uViewportSize, vpW, vpH);
        gl.uniform1f(this.locParticle.uFill, this.params.fill ? 1 : 0);
        gl.uniform1f(this.locParticle.uEyeView,this.params.eyeView?1:0);
        gl.uniform1f(this.locParticle.uDpr, vpH / CANVAS_H);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.particlePosBuf);
        gl.bufferData(gl.ARRAY_BUFFER, this.pPosArr, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(this.locParticle.aPos);
        gl.vertexAttribPointer(this.locParticle.aPos, 2, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.particleSizeBuf);
        gl.bufferData(gl.ARRAY_BUFFER, this.pSizeArr, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(this.locParticle.aSize);
        gl.vertexAttribPointer(this.locParticle.aSize, 1, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.particleAlphaBuf);
        gl.bufferData(gl.ARRAY_BUFFER, this.pAlphaArr, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(this.locParticle.aAlpha);
        gl.vertexAttribPointer(this.locParticle.aAlpha, 1, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.particleHueBuf);
        gl.bufferData(gl.ARRAY_BUFFER, this.pHueArr, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(this.locParticle.aHue);
        gl.vertexAttribPointer(this.locParticle.aHue, 1, gl.FLOAT, false, 0, 0);

        gl.drawArrays(gl.POINTS, 0, this.particles.length);
      }
    }
  }

  global.FireflyLive2DEngine = FireflyLive2DEngine;
})(window);
