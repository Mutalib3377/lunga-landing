/*
 * Lunga landing page: the 3D orb (Three.js with custom GLSL) and the scroll animation (GSAP).
 * Build: see landing-src/README.md. The page works without this file; it only adds motion.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, IcosahedronGeometry, Mesh, PerspectiveCamera, Points, Scene, ShaderMaterial, WebGLRenderer } from "three";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 760px)").matches;

/* ------------------------------------------------------------------ the orb */

// 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT).
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const orbVertex = /* glsl */ `
uniform float uTime; uniform float uDistort;
varying vec3 vNormal; varying vec3 vView; varying float vNoise;
${NOISE}
void main(){
  float n = snoise(normal * 1.05 + vec3(uTime * 0.18));
  float n2 = snoise(normal * 2.2 - vec3(uTime * 0.12)) * 0.25;
  float d = (n + n2) * uDistort;
  vNoise = d;
  vec3 pos = position + normal * d;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vView = normalize(-mv.xyz);
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}`;

const orbFragment = /* glsl */ `
uniform float uTime; uniform float uOpacity;
varying vec3 vNormal; varying vec3 vView; varying float vNoise;
void main(){
  float fres = pow(1.0 - max(dot(vNormal, vView), 0.0), 2.2);
  vec3 deep = vec3(0.020, 0.150, 0.090);
  vec3 leaf = vec3(0.137, 0.522, 0.310);
  vec3 mint = vec3(0.624, 0.941, 0.741);
  vec3 col = mix(deep, leaf, smoothstep(-0.25, 0.35, vNoise));
  col = mix(col, mint, fres * 0.95);
  // a soft band of light that drifts across the surface
  float band = smoothstep(0.55, 1.0, sin(vNoise * 9.0 + uTime * 0.6) * 0.5 + 0.5) * 0.18;
  col += mint * band;
  gl_FragColor = vec4(col, uOpacity);
}`;

const dotsVertex = /* glsl */ `
uniform float uTime; uniform float uPixel; uniform float uSpread;
attribute float aSeed;
varying float vAlpha;
void main(){
  vec3 p = position * (1.0 + uSpread * (0.4 + aSeed));
  float a = uTime * (0.05 + aSeed * 0.08);
  mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
  p.xz = r * p.xz;
  p.y += sin(uTime * 0.6 + aSeed * 20.0) * 0.04;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = (2.0 + aSeed * 5.0) * uPixel * (3.2 / -mv.z);
  vAlpha = 0.35 + aSeed * 0.65;
  gl_Position = projectionMatrix * mv;
}`;

const dotsFragment = /* glsl */ `
uniform float uOpacity;
varying float vAlpha;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vec3(0.68, 0.96, 0.78), a * vAlpha * uOpacity);
}`;

function startOrb(canvas) {
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, 0.1, 50);
  camera.position.set(0, 0, 7.5);

  const group = new Group();
  scene.add(group);

  const orbU = { uTime: { value: 0 }, uDistort: { value: 0.12 }, uOpacity: { value: 1 } };
  const orb = new Mesh(
    new IcosahedronGeometry(1.15, small ? 40 : 64),
    new ShaderMaterial({ vertexShader: orbVertex, fragmentShader: orbFragment, uniforms: orbU, transparent: true }),
  );
  group.add(orb);

  const N = small ? 900 : 1800;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = 1.7 + Math.random() * 1.3;
    const s = Math.sqrt(1 - u * u);
    pos.set([r * s * Math.cos(t), r * u * 0.75, r * s * Math.sin(t)], i * 3);
    seed[i] = Math.random();
  }
  const dotsGeo = new BufferGeometry();
  dotsGeo.setAttribute("position", new BufferAttribute(pos, 3));
  dotsGeo.setAttribute("aSeed", new BufferAttribute(seed, 1));
  const dotsU = { uTime: { value: 0 }, uPixel: { value: renderer.getPixelRatio() }, uSpread: { value: 0 }, uOpacity: { value: 1 } };
  const dots = new Points(dotsGeo, new ShaderMaterial({
    vertexShader: dotsVertex, fragmentShader: dotsFragment, uniforms: dotsU, transparent: true, depthWrite: false, blending: AdditiveBlending,
  }));
  group.add(dots);

  // What the page animates: where the orb sits, how big, how wild, how visible.
  // The load animation plays on `intro`; where the orb sits comes from the scroll position, every frame.
  const intro = { scale: 1, spread: 0, opacity: 1 };
  const home = { x: small ? 0.2 : 1.9, y: small ? 1.0 : 0.1, scale: small ? 0.85 : 1 };
  const state = { x: home.x, y: home.y, scale: home.scale, distort: 0.12, spread: 0, opacity: 1 };
  const hero = document.querySelector(".hero"), trust = document.querySelector(".trust");
  const clamp = (v) => Math.min(1, Math.max(0, v)), ease = (v) => v * v * (3 - 2 * v), mix = (a, b, k) => a + (b - a) * k;
  function place() {
    const vh = innerHeight;
    const h = hero.getBoundingClientRect();
    const out = ease(clamp(-h.top / (h.height * 0.9)));
    const r = trust.getBoundingClientRect();
    const back = ease(clamp(1 - Math.abs(r.top + r.height / 2 - vh / 2) / (vh * 0.75)));
    if (back > 0) {
      state.x = 0; state.y = mix(-0.6, 0, back); state.scale = mix(0.6, small ? 0.9 : 1.15, back);
      state.opacity = back; state.distort = mix(0.3, 0.14, back); state.spread = mix(0.6, 0, back);
    } else {
      state.x = home.x; state.y = home.y + out * 1.2; state.scale = mix(home.scale, home.scale * 0.6, out);
      state.opacity = 1 - out; state.distort = mix(0.12, 0.3, out); state.spread = out * 0.6;
    }
    state.scale *= intro.scale; state.opacity *= intro.opacity; state.spread += intro.spread;
  }
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener("pointermove", (e) => { pointer.tx = e.clientX / innerWidth - 0.5; pointer.ty = e.clientY / innerHeight - 0.5; });

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener("resize", resize);

  const t0 = performance.now();
  let running = true;
  document.addEventListener("visibilitychange", () => { running = !document.hidden; });

  function frame() {
    place();
    const t = reduce ? 2 : (performance.now() - t0) / 1000;
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    group.position.set(state.x + pointer.x * 0.25, state.y - pointer.y * 0.2, 0);
    group.scale.setScalar(state.scale);
    group.rotation.y = t * 0.08 + pointer.x * 0.5;
    group.rotation.x = pointer.y * 0.35;
    orbU.uTime.value = t; orbU.uDistort.value = state.distort; orbU.uOpacity.value = state.opacity;
    dotsU.uTime.value = t; dotsU.uSpread.value = state.spread; dotsU.uOpacity.value = state.opacity;
    canvas.style.opacity = state.opacity > 0.01 ? "1" : "0";
    if (state.opacity > 0.01) renderer.render(scene, camera);
  }

  if (reduce) {
    frame();
    addEventListener("resize", frame);
    addEventListener("scroll", frame, { passive: true });
  } else {
    gsap.ticker.add(() => { if (running) frame(); });
  }
  window.__orb = state;
  return intro;
}

/* ------------------------------------------------------------------ the page */

const orb = startOrb(document.getElementById("orb"));
document.documentElement.classList.add(orb ? "has-orb" : "no-orb");

if (!reduce) {
  // The one load moment: the orb blooms and the headline rises.
  const head = SplitText.create(".hero h1", { type: "chars,words", mask: "words" });
  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  if (orb) tl.from(orb, { scale: 0.2, spread: 1.4, opacity: 0, duration: 2.2 }, 0);
  tl.from(head.chars, { yPercent: 110, duration: 1.1, stagger: 0.025 }, 0.25)
    .from(".hero .sub, .hero .actions, .nav", { y: 16, opacity: 0, duration: 1, stagger: 0.1 }, 0.75);

  // The manifesto fills in, word by word, as it is read.
  const words = SplitText.create(".manifesto p", { type: "words" });
  gsap.fromTo(words.words, { opacity: 0.14 }, {
    opacity: 1, stagger: 0.1, ease: "none",
    scrollTrigger: { trigger: ".manifesto", start: "top 75%", end: "bottom 60%", scrub: true },
  });

  // The five things, one at a time. Pinned on wide screens; a simple reveal on phones.
  const mm = gsap.matchMedia();
  mm.add("(min-width: 900px)", () => {
    const items = gsap.utils.toArray(".feat-item");
    const shots = gsap.utils.toArray(".feat-shot");
    const bar = document.querySelector(".feat-bar i");
    let current = -1;
    const show = (i) => {
      if (i === current) return;
      current = i;
      items.forEach((el, k) => el.classList.toggle("on", k === i));
      shots.forEach((el, k) => gsap.to(el, { opacity: k === i ? 1 : 0, scale: k === i ? 1 : 0.94, y: k === i ? 0 : (k < i ? -30 : 30), duration: 0.7, ease: "power3.out", overwrite: true }));
    };
    show(0);
    ScrollTrigger.create({
      trigger: ".features", start: "top top", end: () => "+=" + innerHeight * (items.length - 0.4), pin: ".feat-stage", scrub: true,
      onUpdate: (st) => {
        bar.style.transform = `scaleX(${st.progress})`;
        show(Math.min(items.length - 1, Math.floor(st.progress * items.length)));
      },
    });
    return () => { current = -1; };
  });
  mm.add("(max-width: 899px)", () => {
    gsap.utils.toArray(".feat-item").forEach((el) => {
      gsap.from(el, { y: 40, opacity: 0, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 85%" } });
    });
  });

  // Big lines rise in as they arrive.
  gsap.utils.toArray("[data-rise]").forEach((el) => {
    const s = SplitText.create(el, { type: "lines", mask: "lines" });
    gsap.from(s.lines, { yPercent: 100, duration: 1.1, ease: "expo.out", stagger: 0.08, scrollTrigger: { trigger: el, start: "top 85%" } });
  });

  // The names roll past.
  gsap.utils.toArray(".who li").forEach((el, i) => {
    gsap.from(el, { opacity: 0, x: i % 2 ? 60 : -60, duration: 1, ease: "expo.out", scrollTrigger: { trigger: el, start: "top 90%" } });
  });

  // The chip rows speed up while you scroll, then settle back.
  const rows = [...document.querySelectorAll(".marquee")].flatMap((el) => el.getAnimations());
  if (rows.length) {
    let boost = 1;
    ScrollTrigger.create({ trigger: ".plate", start: "top bottom", end: "bottom top",
      onUpdate: (st) => { boost = Math.max(boost, 1 + Math.min(Math.abs(st.getVelocity()) / 400, 6)); } });
    gsap.ticker.add(() => { boost += (1 - boost) * 0.06; rows.forEach((a) => { a.playbackRate = boost; }); });
  }

  // Chatbot vs Lunga, one row at a time.
  gsap.utils.toArray(".vs-row:not(.vs-head)").forEach((el) => {
    gsap.from(el.children[0], { opacity: 0, x: -30, duration: 0.8, ease: "expo.out", scrollTrigger: { trigger: el, start: "top 88%" } });
    gsap.from(el.children[1], { opacity: 0, x: 40, duration: 1, delay: 0.12, ease: "expo.out", scrollTrigger: { trigger: el, start: "top 88%" } });
  });

  // The menu turns dark over the light sections.
  const nav = document.querySelector(".nav");
  ScrollTrigger.create({ start: 40, end: "max", toggleClass: { targets: nav, className: "scrolled" } });
  gsap.utils.toArray(".manifesto, .plate, .features, .register").forEach((el) => {
    ScrollTrigger.create({ trigger: el, start: "top 40px", end: "bottom 40px", toggleClass: { targets: nav, className: "light" } });
  });

  // Buttons lean towards the pointer a little.
  document.querySelectorAll(".magnet").forEach((el) => {
    const xTo = gsap.quickTo(el, "x", { duration: 0.5, ease: "power3" }), yTo = gsap.quickTo(el, "y", { duration: 0.5, ease: "power3" });
    el.addEventListener("pointermove", (e) => { const r = el.getBoundingClientRect(); xTo((e.clientX - r.left - r.width / 2) * 0.25); yTo((e.clientY - r.top - r.height / 2) * 0.35); });
    el.addEventListener("pointerleave", () => { xTo(0); yTo(0); });
  });
}
