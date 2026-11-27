import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ================= CONFIG ================= */
const MAP_URL = 'assets/map.glb';
const R = s => new RegExp('^' + s + '_\\d+$');             // nomes de osso terminam com _número
const mmd = (S) => ({ spine:[R('UpperBody'),R('UpperBody2')], head:R('Head'),
  armL:[R('Arm_L'),R('Elbow_L'),R('Wrist_L')], armR:[R('Arm_R'),R('Elbow_R'),R('Wrist_R')],
  legL:[R('LegD_L'),R('KneeD_L'),R('AnkleD_L')], legR:[R('LegD_R'),R('KneeD_R'),R('AnkleD_R')], stride:S });
const CHARS = [
  { id:'sonic',   name:'Sonic',   file:'sonic',   color:'#2563eb', rig:{ spine:[R('Spine'),R('Spine1')], head:R('Head'),
      armL:[R('UpperArm_L'),R('ForeArm_L'),R('Hand_L')], armR:[R('UpperArm_R'),R('ForeArm_R'),R('Hand_R')],
      legL:[R('Thigh_L'),R('Calf_L'),R('Foot_L')], legR:[R('Thigh_R'),R('Calf_R'),R('Foot_R')], stride:1 } },
  { id:'niko',    name:'Niko Bellic', file:'niko', color:'#475569', rig:{ idx:true, spine:[3,4,5], head:55,
      armL:[7,8,9], armR:[31,32,33], legL:[143,144,145], legR:[148,149,150], stride:1 } },
  { id:'cj',      name:'CJ',      file:'cj',      color:'#16a34a', rig:{ spine:[R('spine_lower'),R('spine_middle'),R('spine_upper')], head:R('head_neck_upper'),
      armL:[R('arm_left_shoulder_2'),R('arm_left_elbow'),R('arm_left_wrist')], armR:[R('arm_right_shoulder_2'),R('arm_right_elbow'),R('arm_right_wrist')],
      legL:[R('leg_left_thigh'),R('leg_left_knee'),R('leg_left_ankle')], legR:[R('leg_right_thigh'),R('leg_right_knee'),R('leg_right_ankle')], stride:1 } },
  { id:'monika',  name:'Monika',  file:'monika',  color:'#16a34a', rig:mmd(0.8) },
  { id:'natsuki', name:'Natsuki', file:'natsuki', color:'#ec4899', rig:mmd(0.8) },
  { id:'sayori',  name:'Sayori',  file:'sayori',  color:'#f87171', rig:mmd(0.8) },
  { id:'yuri',    name:'Yuri',    file:'yuri',    color:'#6d28d9', rig:mmd(0.8) },
];

/* ================= RENDER ================= */
const $ = id => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ad8ff);
const camera = new THREE.PerspectiveCamera(65, innerWidth/innerHeight, 0.1, 6000);
scene.add(new THREE.HemisphereLight(0xffffff, 0x557766, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.3); sun.position.set(300,600,200); scene.add(sun);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix(); });
const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || /touch=1/.test(location.search);
if (isTouch) document.body.classList.add('touch');

/* ================= MAPA ================= */
const groundMeshes = [], wallMeshes = [], streetMeshes = [];
function classify(mesh){
  const n = mesh.name, mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (/InvisibleWall/i.test(n)) { mesh.visible = false; mats.forEach(m=>m.side=THREE.DoubleSide); wallMeshes.push(mesh); return; }
  if (/Sea|Waves|Transparent/i.test(n)) return;
  mats.forEach(m=>m.side=THREE.DoubleSide);
  groundMeshes.push(mesh);
  if (/Street/i.test(n)) streetMeshes.push(mesh);
  if (/Buildings|Opaque|Misc|Pool/i.test(n)) wallMeshes.push(mesh);
}
function loadMap(){
  return new Promise((res, rej) => {
    new GLTFLoader().load(MAP_URL, g => {
      scene.add(g.scene); g.scene.updateMatrixWorld(true);
      g.scene.traverse(o => { if (o.isMesh) classify(o); });
      res();
    }, e => { if (e.total) $('barfill').style.width = (e.loaded/e.total*100)+'%'; }, rej);
  });
}

/* ================= RIG PROCEDURAL ================= */
const AX = new THREE.Vector3(1,0,0);
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qObj = new THREE.Quaternion(), qpw = new THREE.Quaternion();
const lerp = (a,b,t) => a + (b-a)*t;
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));

class Rig {
  constructor(obj, cfg){
    this.obj = obj; this.cfg = cfg; this.ok = false;
    let bones = null;
    obj.traverse(o => { if (o.isSkinnedMesh){ o.frustumCulled = false; if (!bones) bones = o.skeleton.bones; } });
    if (!bones) return;
    const get = key => cfg.idx ? bones[key] : bones.find(b => key.test(b.name));
    const chain = arr => arr.map(get);
    this.spine = chain(cfg.spine); this.head = get(cfg.head);
    this.arm = [chain(cfg.armL), chain(cfg.armR)]; this.leg = [chain(cfg.legL), chain(cfg.legR)];
    const all = [...this.spine, this.head, ...this.arm[0], ...this.arm[1], ...this.leg[0], ...this.leg[1]];
    this.missing = all.filter(b => !b).length;
    if (this.missing) { console.warn('Rig incompleto', cfg, all); }
    obj.updateMatrixWorld(true);
    obj.getWorldQuaternion(qObj); const inv = qObj.clone().invert();
    this.rest = new Map(); this.pos = new Map();
    for (const b of all){ if (!b) continue;
      this.rest.set(b, b.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv));
      this.pos.set(b, obj.worldToLocal(b.getWorldPosition(new THREE.Vector3()))); }
    // direção de repouso do braço (ombro->cotovelo) e lado
    this.armDir = [0,1].map(i => { const [u,f] = this.arm[i]; return u && f ? this.pos.get(f).clone().sub(this.pos.get(u)).normalize() : new THREE.Vector3(1,0,0); });
    this.armSide = [0,1].map(i => { const u = this.arm[i][0]; return u && this.pos.get(u).x < 0 ? -1 : 1; });
    if (this.armSide[0] === this.armSide[1]) this.armSide = [1,-1];
    const t = this.leg[0][0], a = this.leg[0][2];
    this.legLen = t && a ? this.pos.get(t).distanceTo(this.pos.get(a)) : 0.5;
    this.ok = this.missing === 0;
  }
  set(bone, delta){
    if (!bone) return;
    qb.copy(delta).multiply(this.rest.get(bone));
    bone.parent.getWorldQuaternion(qpw).invert();
    bone.quaternion.copy(qpw.multiply(qObj.clone().multiply(qb)));
  }
  apply(P){
    if (!this.ok) return;
    this.obj.getWorldQuaternion(qObj);
    const n = this.spine.length;
    this.spine.forEach((b,i) => this.set(b, qa.setFromAxisAngle(AX, P.lean*(i+1)/n + P.breath)));
    this.set(this.head, qa.setFromAxisAngle(AX, P.lean*0.35 + P.headTilt));
    for (let i=0;i<2;i++){
      const [u,f,h] = this.arm[i], side = this.armSide[i];
      const phi = 0.12 + P.abd[i]*1.35;
      const hang = new THREE.Quaternion().setFromUnitVectors(this.armDir[i], new THREE.Vector3(side*Math.sin(phi), -Math.cos(phi), 0));
      const du = new THREE.Quaternion().setFromAxisAngle(AX, P.arm[i]).multiply(hang);
      const df = new THREE.Quaternion().setFromAxisAngle(AX, P.arm[i] - P.bend[i]).multiply(hang);
      this.set(u, du); this.set(f, df); this.set(h, df);
      const [t,k,a] = this.leg[i];
      this.set(t, qa.setFromAxisAngle(AX, P.thigh[i]));
      this.set(k, qa.setFromAxisAngle(AX, P.thigh[i] + P.knee[i]));
      this.set(a, qa.setFromAxisAngle(AX, P.foot[i]));
    }
  }
}

/* ================= PERSONAGENS (carga sob demanda) ================= */
const loader = new GLTFLoader();
const cache = {};
async function getChar(c){
  if (cache[c.id]) return cache[c.id];
  const gltf = await loader.loadAsync(`assets/chars/${c.file}.glb`);
  const obj = gltf.scene;
  const junk = [];
  obj.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && /^Plane/i.test(o.name)) junk.push(o); });   // retângulo branco com texto
  junk.forEach(o => o.parent.remove(o));
  obj.updateMatrixWorld(true);
  const rig = new Rig(obj, c.rig);                       // captura a pose de repouso antes de escalar
  const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3());
  const k = 1 / (size.y || 1);
  const holder = new THREE.Group(), pivot = new THREE.Group();   // pivot: ragdoll/agachar; holder: escala
  obj.scale.setScalar(k); obj.position.y = -box.min.y * k;
  pivot.add(obj); holder.add(pivot);
  rig.legLen *= k;
  return cache[c.id] = { holder, pivot, rig, baseY: obj.position.y, obj };
}

/* ================= JOGADOR ================= */
const player = new THREE.Group(); scene.add(player);
let current = null, cur = null;
let H = 2, speedMul = 1;
const st = { vy:0, grounded:false, yaw:0, t:0, coyote:0, safeT:0 };
const vel = new THREE.Vector3();
const spawn = new THREE.Vector3(), lastSafe = new THREE.Vector3();
const newPose = () => ({ lean:0, breath:0, headTilt:0, arm:[0,0], bend:[0,0], abd:[0,0], thigh:[0,0], knee:[0,0], foot:[0,0] });
const A = { phase:0, move:0, run:0, air:0, crouch:0 };                 // misturas suaves
const rag = { on:false, t:0, w:0, pitch:0, pv:0, target:0, sim:newPose(), simv:newPose() };

const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0,-1,0);
function findSpawn(){
  for (const m of (streetMeshes.length ? streetMeshes : groundMeshes)){
    const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3());
    ray.set(new THREE.Vector3(c.x, b.max.y+50, c.z), DOWN); ray.far = 1000;
    const h = ray.intersectObject(m, false); if (h.length) return h[0].point.clone();
  }
  return new THREE.Vector3(0,100,0);
}
function respawn(toSafe){ player.position.copy(toSafe ? lastSafe : spawn); player.position.y += 2; st.vy = 0; vel.set(0,0,0); endRagdoll(true); }

let loadingId = 0;
async function setChar(c){
  const id = ++loadingId;
  document.querySelectorAll('.card').forEach((el,i)=> el.classList.toggle('sel', CHARS[i]===c));
  if (!cache[c.id]) $('toast').style.display = 'block';
  let data;
  try { data = await getChar(c); } catch(e){ console.error(e); $('toast').textContent = 'Erro ao carregar ' + c.name; return; }
  $('toast').style.display = 'none';
  if (id !== loadingId) return;
  if (cur) player.remove(cur.holder);
  current = c; cur = data; player.add(cur.holder);
  $('hname').textContent = c.name + (cur.rig.ok ? '' : '  (rig incompleto)');
  if (DEBUG){ if (dbgHelper) scene.remove(dbgHelper); dbgHelper = new THREE.SkeletonHelper(cur.obj); scene.add(dbgHelper); $('hname').textContent += `  [debug: ossos faltando ${cur.rig.missing}]`; }
}

/* ================= INPUT ================= */
const keys = {};
const inp = { jump:false, crouchT:false, rag:false };
let camYaw = 0, camPitch = .25, camDist = 2.6, camD = 2.6*2, menuOpen = false, crouchToggle = false;
const DEBUG = /debug=1/.test(location.search); let dbgHelper = null;
const CAMS = [{ d:2.6, p:.25, sh:.38, name:'perto' }, { d:5.5, p:.4, sh:.12, name:'longe' }]; let camMode = 0;
function cycleCam(){ camMode = (camMode+1)%CAMS.length; camDist = CAMS[camMode].d; camPitch = CAMS[camMode].p; $('camBtn').textContent = 'Câmera: ' + CAMS[camMode].name; }
addEventListener('keydown', e => {
  if (e.repeat) return; keys[e.code] = true;
  if (e.code==='Space'){ inp.jump = true; e.preventDefault(); }
  if (e.code==='Tab'){ toggleMenu(); e.preventDefault(); }
  if (e.code==='Escape' && menuOpen) toggleMenu(false);
  if (e.code==='KeyR') respawn(false);
  if (e.code==='KeyG') inp.rag = true;
  if (e.code==='KeyV') cycleCam();
  if (/^Digit[1-7]$/.test(e.code)) setChar(CHARS[+e.code.slice(5)-1]);
});
addEventListener('keyup', e => { keys[e.code] = false; });
let drag = null; const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => { drag = { id:e.pointerId, x:e.clientX, y:e.clientY }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => { if (!drag || drag.id!==e.pointerId) return;
  camYaw -= (e.clientX-drag.x)*0.006; camPitch = clamp(camPitch + (e.clientY-drag.y)*0.005, .05, 1.3); drag.x = e.clientX; drag.y = e.clientY; });
const endDrag = e => { if (drag && drag.id===e.pointerId) drag = null; };
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('wheel', e => { camDist = clamp(camDist + e.deltaY*0.004, 1.2, 10); }, { passive:true });

const stick = $('stick'), knob = $('knob'); let stickId = null, sx = 0, sy = 0;
function stickMove(e){ const r = stick.getBoundingClientRect(), Rr = r.width/2;
  let dx = e.clientX-(r.left+Rr), dy = e.clientY-(r.top+Rr); const d = Math.hypot(dx,dy); if (d > Rr){ dx *= Rr/d; dy *= Rr/d; }
  sx = dx/Rr; sy = dy/Rr; knob.style.transform = `translate(${dx}px,${dy}px)`; }
stick.addEventListener('pointerdown', e => { stickId = e.pointerId; stick.setPointerCapture(e.pointerId); stickMove(e); e.stopPropagation(); });
stick.addEventListener('pointermove', e => { if (e.pointerId===stickId) stickMove(e); });
const stickEnd = e => { if (e.pointerId===stickId){ stickId=null; sx=sy=0; knob.style.transform=''; } };
stick.addEventListener('pointerup', stickEnd); stick.addEventListener('pointercancel', stickEnd);
const tap = (id, fn) => $(id).addEventListener('pointerdown', e => { fn(); e.stopPropagation(); e.preventDefault(); });
tap('bJump', () => inp.jump = true);
tap('bCrouch', () => { crouchToggle = !crouchToggle; $('bCrouch').style.background = crouchToggle ? '#4ade8088' : ''; });
tap('bRag', () => inp.rag = true);

let padPrev = {};
function pollPad(){
  const p = (navigator.getGamepads?.() || []).find(Boolean); if (!p) return { x:0, y:0, crouch:false };
  const dz = v => Math.abs(v) < .15 ? 0 : v;
  const press = i => { const d = p.buttons[i]?.pressed; const r = d && !padPrev[i]; padPrev[i] = d; return r; };
  if (press(0)) inp.jump = true; if (press(3)) inp.rag = true;
  if (press(4)) setChar(CHARS[(CHARS.indexOf(current)+CHARS.length-1)%CHARS.length]);
  if (press(5)) setChar(CHARS[(CHARS.indexOf(current)+1)%CHARS.length]);
  if (press(9)) toggleMenu();
  camYaw -= dz(p.axes[2]||0)*0.04; camPitch = clamp(camPitch + dz(p.axes[3]||0)*0.03, .05, 1.3);
  return { x:dz(p.axes[0]), y:-dz(p.axes[1]), crouch:!!p.buttons[1]?.pressed };
}

/* ================= MENU ================= */
const menu = $('menu'), cardsEl = $('cards');
function toggleMenu(v){ menuOpen = v===undefined ? !menuOpen : v; menu.classList.toggle('open', menuOpen); }
CHARS.forEach(c => {
  const el = document.createElement('div'); el.className = 'card';
  el.innerHTML = `<div class="dot" style="background:${c.color}"></div><div><b>${c.name}</b></div>`;
  el.addEventListener('click', () => { setChar(c); toggleMenu(false); });
  cardsEl.appendChild(el);
});
$('menuBtn').addEventListener('click', () => toggleMenu());
$('camBtn').addEventListener('click', cycleCam);
$('closeBtn').addEventListener('click', () => toggleMenu(false));
$('resetBtn').addEventListener('click', () => { respawn(false); toggleMenu(false); });
$('sizeR').addEventListener('input', e => { H = +e.target.value; });
$('spdR').addEventListener('input', e => { speedMul = +e.target.value; });

/* ================= RAGDOLL LEVE ================= */
function startRagdoll(){
  if (rag.on || !cur) return;
  rag.on = true; rag.t = 0;
  const fwdMove = vel.x*Math.sin(st.yaw) + vel.z*Math.cos(st.yaw);
  rag.target = (fwdMove >= -H*0.2 && vel.length() > H*1.0) ? 1.45 : -1.45;   // cai de cara se vinha correndo, senão de costas
  rag.pv = 0;
  for (const k of ['arm','bend','abd','thigh','knee']) for (let i=0;i<2;i++){ rag.sim[k][i] = lastPose[k][i]; rag.simv[k][i] = (Math.random()-.5)*8; }
  rag.sim.lean = lastPose.lean; rag.simv.lean = (Math.random()-.5)*3;
  vel.multiplyScalar(0.9);
}
function endRagdoll(force){ rag.on = false; if (force){ rag.w = 0; rag.pitch = 0; rag.pv = 0; } }
function stepRagdoll(dt){
  rag.t += dt;
  if (rag.on && rag.t > 2.0) rag.on = false;                       // levanta
  rag.w = clamp(rag.w + (rag.on ? 8 : -1.8)*dt, 0, 1);
  const tgt = rag.on ? rag.target : 0;
  rag.pv += (70*(tgt - rag.pitch) - 7*rag.pv)*dt; rag.pitch += rag.pv*dt;
  const limp = { arm:[-0.3,0.5], bend:[0.5,0.9], abd:[0.65,0.55], thigh:[-0.2,0.25], knee:[0.35,0.15] };
  for (const k in limp) for (let i=0;i<2;i++){
    const s = rag.sim, v = rag.simv;
    v[k][i] += (45*(limp[k][i] - s[k][i]) - 3.5*v[k][i])*dt; s[k][i] += v[k][i]*dt;
    s[k][i] = clamp(s[k][i], k==='abd' ? 0 : -2.2, k==='abd' ? 1.2 : 2.2);
  }
  rag.simv.lean += (30*(0.1 - rag.sim.lean) - 3*rag.simv.lean)*dt; rag.sim.lean += rag.simv.lean*dt;
  // impacto no chão: balança os membros quando o corpo bate
  if (rag.on && Math.abs(rag.pitch) > 1.4 && Math.abs(rag.pv) > 1.2 && !rag.hit){ rag.hit = true;
    for (const k of ['arm','bend','thigh','knee']) for (let i=0;i<2;i++) rag.simv[k][i] += (Math.random()-.5)*10; }
  if (Math.abs(rag.pv) < 0.4) rag.hit = false;
}

/* ================= FÍSICA / LOOP ================= */
const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), rgt = new THREE.Vector3(), nrm = new THREE.Vector3();
let lastPose = newPose();
function wallSlide(dv, Rr){
  const len = dv.length(); if (len < 1e-4 || !wallMeshes.length) return;
  const dir = dv.clone().normalize();
  for (const hy of [H*0.7, H*1.2]){
    ray.set(tmp.set(player.position.x, player.position.y + hy, player.position.z), dir); ray.far = len + Rr;
    const hit = ray.intersectObjects(wallMeshes, false)[0]; if (!hit) continue;
    if (hit.face){ nrm.copy(hit.face.normal).transformDirection(hit.object.matrixWorld); nrm.y = 0; if (nrm.lengthSq() < 1e-6) nrm.copy(dir).negate(); nrm.normalize(); } else nrm.copy(dir).negate();
    if (nrm.dot(dir) > 0) nrm.negate();
    const into = dv.dot(nrm); if (into < 0) dv.addScaledVector(nrm, -into);
  }
}
const ease = (cur, tgt, k, dt) => cur + (tgt - cur)*(1 - Math.exp(-k*dt));

function update(dt){
  st.t += dt;
  const pad = pollPad();
  if (keys.ArrowLeft) camYaw += 1.8*dt; if (keys.ArrowRight) camYaw -= 1.8*dt;
  if (keys.ArrowUp) camPitch = Math.min(1.3, camPitch+1.2*dt); if (keys.ArrowDown) camPitch = Math.max(.05, camPitch-1.2*dt);
  if (menuOpen || !cur){ inp.jump = inp.rag = false; }
  const dirIn = new THREE.Vector3();
  fwd.set(-Math.sin(camYaw),0,-Math.cos(camYaw)); rgt.set(Math.cos(camYaw),0,-Math.sin(camYaw));
  dirIn.addScaledVector(fwd, (keys.KeyW?1:0)-(keys.KeyS?1:0) - sy + pad.y).addScaledVector(rgt, (keys.KeyD?1:0)-(keys.KeyA?1:0) + sx + pad.x);
  if (menuOpen || !cur) dirIn.set(0,0,0);
  const inMag = Math.min(1, dirIn.length()); if (dirIn.lengthSq() > 1) dirIn.normalize();

  const wantCrouch = !rag.on && (keys.KeyC || keys.ControlLeft || crouchToggle || pad.crouch);
  const wantRun = (keys.ShiftLeft || keys.ShiftRight || inMag > 0.75) && !wantCrouch;
  const g = H*30, jumpV = Math.sqrt(2*g*H*1.5);

  if (inp.rag){ startRagdoll(); inp.rag = false; }
  const control = !rag.on && rag.w < 0.3;
  if (inp.jump && control && (st.grounded || st.coyote>0)){ st.vy = jumpV; st.grounded = false; st.coyote = 0; crouchToggle = false; $('bCrouch').style.background = ''; }
  inp.jump = false;

  // velocidade horizontal (suavizada)
  const base = wantCrouch ? H*1.3 : (wantRun ? H*5.5 : H*2.4);
  const wantV = control ? dirIn.clone().multiplyScalar(base * (wantRun ? 1 : Math.max(0.35, inMag/0.75 > 1 ? 1 : inMag/0.75)) * speedMul) : new THREE.Vector3();
  if (control) vel.lerp(wantV, 1 - Math.exp(-(st.grounded ? 12 : 4)*dt));
  else vel.multiplyScalar(Math.exp(-(st.grounded ? 3 : 0.3)*dt));
  const spd = Math.hypot(vel.x, vel.z);
  if (control && spd > H*0.4){ const ty = Math.atan2(vel.x, vel.z); let d = ty - st.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); st.yaw += d*Math.min(1, dt*12); }
  const dv = new THREE.Vector3(vel.x*dt, 0, vel.z*dt);
  wallSlide(dv, H*0.3); player.position.add(dv);

  // vertical
  const prevY = player.position.y, impact = st.vy;
  st.vy -= g*dt; player.position.y += st.vy*dt;
  const stepUp = H*0.6, snap = st.grounded ? H*0.5 : 0;
  const oy = Math.max(prevY, player.position.y) + stepUp;
  ray.set(tmp.set(player.position.x, oy, player.position.z), DOWN);
  ray.far = oy - (Math.min(prevY, player.position.y) - snap) + 0.5;
  const gh = ray.intersectObjects(groundMeshes, false)[0], was = st.grounded;
  if (gh && st.vy <= 0 && player.position.y <= gh.point.y + snap + 0.01){
    player.position.y = gh.point.y; st.vy = 0; st.grounded = true; st.coyote = 0.12;
    if (!was && impact < -H*24) startRagdoll();                  // queda alta -> tombo
    if (st.t - st.safeT > 0.5){ lastSafe.copy(player.position); st.safeT = st.t; }
  } else { st.grounded = false; st.coyote = was ? 0.12 : Math.max(0, st.coyote - dt); }
  if (player.position.y < spawn.y - 900) respawn(true);

  // ----- animação -----
  player.rotation.y = st.yaw; player.scale.setScalar(H);
  A.move   = ease(A.move,   clamp(spd/(H*0.8), 0, 1), 10, dt);
  A.run    = ease(A.run,    clamp((spd - H*2.6)/(H*2.2), 0, 1), 8, dt);
  A.air    = ease(A.air,    st.grounded ? 0 : 1, st.grounded ? 14 : 9, dt);
  A.crouch = ease(A.crouch, wantCrouch ? 1 : 0, 10, dt);
  A.phase += dt * Math.PI*2 * spd / (H*2.6);
  stepRagdoll(dt);

  if (cur){
    const S = cur.rig.cfg.stride, P = newPose(), m = A.move*(1 - A.air);
    const amp = lerp(0.5, 0.95, A.run) * m * S * (1 - 0.45*A.crouch);
    const rising = clamp(st.vy/(H*14), -1, 1);                      // + subindo, - caindo
    for (let i=0;i<2;i++){
      const p = A.phase + (i ? Math.PI : 0), s = Math.sin(p), c = Math.cos(p);
      let thigh = -amp*s - 0.9*A.crouch, knee = lerp(0.7,1.5,A.run)*m*Math.max(0,c)*S + 1.8*A.crouch + 0.05;
      let arm = lerp(0.5,0.95,A.run)*m*s*(1 - 0.5*A.crouch), bend = 0.12 + m*lerp(0.25,1.0,A.run)*(0.5 - 0.5*s) + 0.25*A.crouch;
      let abd = 0.02 + 0.1*A.crouch;
      // pose no ar
      const aThigh = i ? 0.2 : -0.55 - 0.2*rising, aKnee = i ? 0.5 : 0.9, aArm = -0.8 - 0.5*rising, aAbd = 0.15 + 0.35*(1-rising)*0.5;
      thigh = lerp(thigh, aThigh, A.air); knee = lerp(knee, aKnee, A.air); arm = lerp(arm, aArm, A.air); bend = lerp(bend, 0.5, A.air); abd = lerp(abd, aAbd, A.air);
      P.thigh[i] = thigh; P.knee[i] = knee; P.arm[i] = arm; P.bend[i] = bend; P.abd[i] = abd;
      P.foot[i] = (thigh + knee)*0.4*(1 - A.crouch)*(1 - A.air);
    }
    P.lean = (0.04 + 0.2*A.run)*A.move + 0.38*A.crouch + 0.05*A.air;
    P.breath = Math.sin(st.t*2.1)*0.012*(1 - A.move);
    P.headTilt = -0.06*A.crouch;
    lastPose = P;
    // mistura com o ragdoll
    const w = rag.w, F = newPose();
    for (const k of ['thigh','knee','arm','bend','abd']) for (let i=0;i<2;i++) F[k][i] = lerp(P[k][i], clamp(rag.sim[k][i], k==='abd'?0:-2.2, 2.2), w);
    for (let i=0;i<2;i++) F.foot[i] = lerp(P.foot[i], 0, w);
    F.lean = lerp(P.lean, rag.sim.lean, w); F.breath = P.breath*(1-w); F.headTilt = P.headTilt*(1-w) + w*Math.sin(st.t*7)*0.02*(rag.on?1:0);
    cur.rig.apply(F);
    // corpo: agachar abaixa o quadril; ragdoll tomba o corpo todo
    const drop = cur.rig.legLen*(1 - Math.cos(0.9))*A.crouch*(1 - w);
    cur.pivot.rotation.x = rag.pitch;
    cur.pivot.position.y = -drop + (Math.abs(rag.pitch)/1.45)*0.11;
    $('hstate').textContent = rag.on ? 'ragdoll' : !st.grounded ? 'no ar' : wantCrouch ? 'agachado' : spd > H*3 ? 'correndo' : spd > H*0.4 ? 'andando' : '';
  }

  // câmera (ombro, estilo GTA / Fortnite) com colisão
  const C = CAMS[camMode], sh = camDist < 4 ? C.sh : 0.12;
  const pivot = new THREE.Vector3(player.position.x, player.position.y + H*(0.85 + 0.6*(1 - A.crouch*0.35)), player.position.z).addScaledVector(rgt, H*sh);
  const dirCam = new THREE.Vector3(Math.sin(camYaw)*Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw)*Math.cos(camPitch));
  let D = H*camDist;
  ray.set(pivot, dirCam); ray.far = D;
  const ch = ray.intersectObjects(groundMeshes, false)[0];
  if (ch) D = Math.max(H*0.5, ch.distance - H*0.25);
  camD = D < camD ? D : camD + (D - camD)*Math.min(1, dt*4);
  const cp = pivot.clone().addScaledVector(dirCam, camD);
  camera.position.lerp(cp, Math.min(1, dt*20)); camera.lookAt(pivot);
}

let last = performance.now();
function loop(now){
  const dt = Math.min(0.05, (now-last)/1000); last = now;
  update(dt); renderer.render(scene, camera); requestAnimationFrame(loop);
}

/* ================= START ================= */
(async () => {
  try { await loadMap(); }
  catch(e){ $('loadtxt').innerHTML = 'Erro ao carregar o mapa.<br>Abra por um servidor local (veja o LEIA-ME).'; console.error(e); return; }
  Object.assign(spawn, findSpawn()); lastSafe.copy(spawn);
  player.position.copy(spawn); player.position.y += 2;
  camera.position.copy(spawn).add(new THREE.Vector3(0, H*4, H*6));
  $('loadtxt').textContent = 'Carregando personagem…';
  await setChar(CHARS[0]);
  $('loading').style.display = 'none';
  requestAnimationFrame(t => { last = t; loop(t); });
})();
