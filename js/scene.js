// 3D kura sahnesi (three.js): cam fanuslar, zıplayan toplar, açılan kapsül ve isim kartı.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BOWL_R = 0.95; // fanus yarıçapı
const BALL_R = 0.2; // top yarıçapı
const OPEN = 0.5; // fanus ağzının açısı (radyan)
const CARD_W = 3.2;
const CARD_H = 0.96;
const REVEAL_SCALE = 2.4;
const FLOOR_Y = 0.2;
const TOP_Y = 9.5;
const AXIS_X = new THREE.Vector3(1, 0, 0);
const GREY = new THREE.Color(0x55525e);

const ease = {
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  outBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  linear: (t) => t,
};

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/* ---------------------------- doku yardımcıları ---------------------------- */

function hexA(hex, a) {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function canvasTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function radialTexture(inner, outer, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return canvasTexture(c);
}

function pillarTexture() {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 256, 0, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.9)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 8, 256);
  return canvasTexture(c);
}

function labelTexture(text, color) {
  const W = 512;
  const H = 136;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  roundRect(g, 6, 6, W - 12, H - 12, (H - 12) / 2);
  g.fillStyle = 'rgba(16,13,24,0.88)';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = color;
  g.stroke();
  g.fillStyle = color;
  g.font = '700 62px Oswald, "Arial Narrow", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = '6px';
  g.fillText(text, W / 2 + 3, H / 2 + 3);
  return canvasTexture(c);
}

function cardTexture(name, label, color) {
  const W = 1280;
  const H = 384;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const r = 46;
  roundRect(g, 6, 6, W - 12, H - 12, r);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2e2a3b');
  bg.addColorStop(1, '#15121c');
  g.fillStyle = bg;
  g.fill();
  g.save();
  roundRect(g, 6, 6, W - 12, H - 12, r);
  g.clip();
  const gl = g.createRadialGradient(W / 2, -60, 10, W / 2, -60, W * 0.62);
  gl.addColorStop(0, hexA(color, 0.42));
  gl.addColorStop(1, hexA(color, 0));
  g.fillStyle = gl;
  g.fillRect(0, 0, W, H);
  g.fillStyle = color;
  g.fillRect(0, 0, 26, H);
  g.fillRect(W - 26, 0, 26, H);
  g.restore();
  roundRect(g, 6, 6, W - 12, H - 12, r);
  g.lineWidth = 7;
  g.strokeStyle = color;
  g.stroke();

  g.textAlign = 'center';
  g.fillStyle = color;
  g.font = '600 46px Inter, system-ui, sans-serif';
  if ('letterSpacing' in g) g.letterSpacing = '10px';
  g.textBaseline = 'alphabetic';
  g.fillText(label, W / 2 + 5, 96);
  if ('letterSpacing' in g) g.letterSpacing = '2px';

  const maxW = W - 170;
  let size = 172;
  const font = (s) => `700 ${s}px Oswald, "Arial Narrow", Impact, sans-serif`;
  g.font = font(size);
  while (g.measureText(name).width > maxW && size > 84) {
    size -= 6;
    g.font = font(size);
  }
  const w = g.measureText(name).width;
  g.save();
  g.translate(W / 2, 250);
  if (w > maxW) g.scale(maxW / w, 1);
  g.textBaseline = 'middle';
  g.shadowColor = hexA(color, 0.7);
  g.shadowBlur = 30;
  g.fillStyle = '#ffffff';
  g.fillText(name, 0, 0);
  g.restore();
  return canvasTexture(c);
}

function coneMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: color.clone().lerp(new THREE.Color(0xffffff), 0.45) },
      uOpacity: { value: 0.12 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
        float g = smoothstep(0.0, 0.3, vUv.y) * (0.3 + 0.7 * vUv.y);
        gl_FragColor = vec4(uColor, f * g * uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/* --------------------------------- sahne --------------------------------- */

export class DrawScene {
  constructor(canvas) {
    this.canvas = canvas;
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d0b13);
    this.scene.fog = new THREE.Fog(0x0d0b13, 18, 42);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
    this.camTarget = new THREE.Vector3(0, 2, 0);
    this.camBase = new THREE.Vector3(0, 4, 12);
    this.viewMid = 0; // içerik penceresinin dikey ortası (NDC)

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.85;
    pmrem.dispose();

    this.timeScale = 1;
    this.tweens = [];
    this.bowls = [];
    this.balls = new Map();
    this.cards = new Map();
    this.effects = [];
    this.time = 0;
    this.clock = new THREE.Clock();
    this.padding = { top: 72, bottom: 78, side: 14 };

    this._shared();
    this._buildWorld();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    renderer.setAnimationLoop(() => this._tick());
  }

  _shared() {
    this.geo = {
      top: new THREE.SphereGeometry(BALL_R, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      bottom: new THREE.SphereGeometry(BALL_R, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      seam: new THREE.TorusGeometry(BALL_R * 1.003, BALL_R * 0.075, 8, 40),
      glass: new THREE.SphereGeometry(BOWL_R, 56, 36, 0, Math.PI * 2, OPEN, Math.PI - OPEN),
      rim: new THREE.TorusGeometry(BOWL_R * Math.sin(OPEN), 0.04, 14, 64),
      cup: new THREE.CylinderGeometry(0.34, 0.46, 0.26, 40),
      ring: new THREE.TorusGeometry(0.48, 0.022, 8, 64),
      pedTop: new THREE.CylinderGeometry(0.6, 0.6, 0.06, 40),
      ped: new THREE.CylinderGeometry(0.36, 0.52, 1, 40),
      cone: new THREE.CylinderGeometry(0.08, 1.35, 1, 40, 1, true),
      card: new THREE.PlaneGeometry(CARD_W, CARD_H),
    };
    this.mat = {
      glass: new THREE.MeshPhysicalMaterial({
        color: 0xb9b4d6,
        roughness: 0.05,
        metalness: 0,
        transparent: true,
        opacity: 0.045,
        side: THREE.DoubleSide,
        depthWrite: false,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.4,
      }),
      metal: new THREE.MeshStandardMaterial({ color: 0x2c2936, roughness: 0.26, metalness: 0.9 }),
      ped: new THREE.MeshStandardMaterial({ color: 0x1c1a24, roughness: 0.34, metalness: 0.75 }),
      seam: new THREE.MeshStandardMaterial({ color: 0x1a1820, roughness: 0.4, metalness: 0.6 }),
    };
    // cam etkisi: kenarlara doğru (fresnel) daha görünür
    this.mat.glass.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        float fres = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);
        gl_FragColor.a = clamp(gl_FragColor.a + fres * 0.42, 0.0, 1.0);`,
      );
    };
    this.flashTex = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 128);
  }

  _buildWorld() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xc4b8ff, 0x120f18, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.7);
    key.position.set(4, 10, 8);
    s.add(key);
    const l1 = new THREE.PointLight(0x9a7bff, 70, 32, 2);
    l1.position.set(-7, 5, -1);
    s.add(l1);
    const l2 = new THREE.PointLight(0x3fd6e6, 55, 32, 2);
    l2.position.set(7, 5, -1);
    s.add(l2);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(45, 72),
      new THREE.MeshStandardMaterial({ color: 0x0c0a11, roughness: 0.85, metalness: 0.2, envMapIntensity: 0.12 }),
    );
    floor.rotation.x = -Math.PI / 2;
    s.add(floor);

    const plat = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.5, FLOOR_Y, 96),
      new THREE.MeshStandardMaterial({ color: 0x15121b, roughness: 0.55, metalness: 0.35, envMapIntensity: 0.15 }),
    );
    plat.position.y = FLOOR_Y / 2;
    s.add(plat);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(7.22, 0.03, 8, 160), new THREE.MeshBasicMaterial({ color: 0xa98bff }));
    edge.rotation.x = Math.PI / 2;
    edge.position.y = FLOOR_Y;
    s.add(edge);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshBasicMaterial({
        map: radialTexture('rgba(150,110,255,0.5)', 'rgba(150,110,255,0)'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = FLOOR_Y + 0.006;
    s.add(glow);

    const pillarMat = new THREE.MeshBasicMaterial({
      map: pillarTexture(),
      color: 0x8f6dff,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pg = new THREE.PlaneGeometry(0.16, 10);
    for (let i = 0; i < 19; i++) {
      const a = THREE.MathUtils.lerp(-1.3, 1.3, i / 18);
      const m = new THREE.Mesh(pg, pillarMat);
      m.position.set(Math.sin(a) * 14, 5, -Math.cos(a) * 14 + 1);
      m.lookAt(0, 5, 1);
      s.add(m);
    }
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 20),
      new THREE.MeshBasicMaterial({
        map: radialTexture('rgba(110,70,230,0.32)', 'rgba(110,70,230,0)'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    back.position.set(0, 6, -13);
    s.add(back);

    // havada süzülen toz parçacıkları
    const N = 260;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = THREE.MathUtils.randFloatSpread(26);
      pos[i * 3 + 1] = THREE.MathUtils.randFloat(0.3, 10);
      pos[i * 3 + 2] = THREE.MathUtils.randFloat(-11, 7);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(
      dg,
      new THREE.PointsMaterial({
        size: 0.06,
        map: this.flashTex,
        color: 0xcbb7ff,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    s.add(this.dust);
  }

  /* ------------------------------ kurulum ------------------------------ */

  /** pots: [{ label, color, teams: [{ id, name }] }] */
  setup(pots) {
    for (const b of this.bowls) {
      this.scene.remove(b.group);
      b.dispose();
    }
    for (const c of this.cards.values()) {
      this.scene.remove(c);
      c.material.map.dispose();
      c.material.dispose();
    }
    this.bowls = [];
    this.balls.clear();
    this.cards.clear();
    pots.forEach((pot, i) => {
      const bowl = this._makeBowl(pot, i);
      this.bowls.push(bowl);
      this.scene.add(bowl.group);
      pot.teams.forEach((team, k) => {
        const ball = this._makeBall(team.id, i, bowl.color, k, pot.teams.length);
        bowl.balls.push(ball);
        bowl.group.add(ball.group);
        this.balls.set(team.id, ball);
        const card = new THREE.Mesh(
          this.geo.card,
          new THREE.MeshBasicMaterial({
            map: cardTexture(team.name, pot.label, pot.color),
            transparent: true,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
            fog: false,
          }),
        );
        card.visible = false;
        card.renderOrder = 30;
        this.cards.set(team.id, card);
        this.scene.add(card);
      });
    });
    this._layout();
  }

  _makeBowl(pot, index) {
    const color = new THREE.Color(pot.color);
    const group = new THREE.Group();
    const shell = new THREE.Group();
    group.add(shell);
    const glass = new THREE.Mesh(this.geo.glass, this.mat.glass);
    glass.renderOrder = 3;
    shell.add(glass);
    const rimMat = new THREE.MeshStandardMaterial({ color, metalness: 0.8, roughness: 0.25, emissive: color, emissiveIntensity: 0.4 });
    const rim = new THREE.Mesh(this.geo.rim, rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = BOWL_R * Math.cos(OPEN);
    shell.add(rim);
    const cup = new THREE.Mesh(this.geo.cup, this.mat.metal);
    cup.position.y = -BOWL_R - 0.07;
    group.add(cup);
    const ringMat = new THREE.MeshBasicMaterial({ color });
    const ring = new THREE.Mesh(this.geo.ring, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -BOWL_R - 0.19;
    group.add(ring);
    const pedTop = new THREE.Mesh(this.geo.pedTop, this.mat.metal);
    pedTop.position.y = -BOWL_R - 0.22;
    group.add(pedTop);
    const ped = new THREE.Mesh(this.geo.ped, this.mat.ped);
    group.add(ped);
    const labelMat = new THREE.SpriteMaterial({ map: labelTexture(pot.label, pot.color), depthTest: false, transparent: true });
    const label = new THREE.Sprite(labelMat);
    label.scale.set(1.2, 0.32, 1);
    label.renderOrder = 20;
    group.add(label);
    const coneMat = coneMaterial(color);
    const cone = new THREE.Mesh(this.geo.cone, coneMat);
    cone.renderOrder = 1;
    group.add(cone);
    const balls = [];
    return {
      index,
      color,
      group,
      shell,
      ped,
      label,
      cone,
      balls,
      mixing: false,
      mixAmt: 0,
      pedH: 1,
      dispose() {
        rimMat.dispose();
        ringMat.dispose();
        labelMat.map.dispose();
        labelMat.dispose();
        coneMat.dispose();
        for (const b of balls) {
          b.topMat.dispose();
          b.botMat.dispose();
        }
      },
    };
  }

  _makeBall(teamId, potIndex, color, k, n) {
    const group = new THREE.Group();
    const topMat = new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.22,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      emissive: color,
      emissiveIntensity: 0,
      side: THREE.DoubleSide,
    });
    const botMat = new THREE.MeshPhysicalMaterial({
      color: 0xf3f1f8,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      side: THREE.DoubleSide,
    });
    const top = new THREE.Mesh(this.geo.top, topMat);
    const bottom = new THREE.Mesh(this.geo.bottom, botMat);
    const seam = new THREE.Mesh(this.geo.seam, this.mat.seam);
    seam.rotation.x = Math.PI / 2;
    bottom.add(seam);
    group.add(top, bottom);
    const a = (k / n) * Math.PI * 2;
    const pos = new THREE.Vector3(Math.cos(a) * 0.3, -0.4 + (k % 2) * 0.3, Math.sin(a) * 0.3);
    group.position.copy(pos);
    group.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    return {
      team: teamId,
      pot: potIndex,
      group,
      top,
      bottom,
      topMat,
      botMat,
      base: color.clone(),
      pos,
      vel: new THREE.Vector3(),
      state: 'bowl',
      glow: 0,
      glowTarget: 0,
      done: false,
      ready: Promise.resolve(),
    };
  }

  /* ------------------------------ yerleşim ------------------------------ */

  setPadding(p) {
    Object.assign(this.padding, p);
    this._layout();
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._layout();
  }

  _arrange(row) {
    const n = this.bowls.length;
    const items = [];
    if (row) {
      const sp = 2.3;
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * sp;
        items.push({ x, z: 0.4 - Math.abs(x) * 0.18, pedH: 0.85 });
      }
    } else {
      const cols = 2;
      const rows = Math.ceil(n / cols);
      for (let i = 0; i < n; i++) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const inRow = Math.min(cols, n - r * cols);
        // arka sıralar sahne basamağının (riser) üstünde durur; uzun ayaklar öndeki camların içinden görünmesin
        items.push({ x: (c - (inRow - 1) / 2) * 2.4, z: -1.1 + r * 2.3, pedH: 0.3, base: (rows - 1 - r) * 2.45 });
      }
    }
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const it of items) {
      const cy = FLOOR_Y + (it.base || 0) + it.pedH + 0.25 + BOWL_R;
      box.expandByPoint(v.set(it.x - BOWL_R - 0.05, cy + BOWL_R + 0.12, it.z - BOWL_R));
      box.expandByPoint(v.set(it.x + BOWL_R + 0.05, cy - BOWL_R - 0.55, it.z + BOWL_R));
    }
    box.expandByPoint(v.set(box.min.x, Math.min(box.min.y, FLOOR_Y + 0.25), box.max.z));
    const center = box.getCenter(new THREE.Vector3());
    const dir = new THREE.Vector3(0, row ? 0.3 : 0.17, 1).normalize();
    const corners = [];
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));

    const H = this.canvas.clientHeight || 1;
    const W = this.canvas.clientWidth || 1;
    const top = 1 - (2 * this.padding.top) / H;
    const bottom = -1 + (2 * this.padding.bottom) / H;
    const half = Math.max(0.2, (top - bottom) / 2);
    const sideLim = 1 - (2 * this.padding.side) / W;
    const cam = this.camera;
    const q = new THREE.Vector3();
    const fits = (d) => {
      cam.position.copy(center).addScaledVector(dir, d);
      cam.lookAt(center);
      cam.updateMatrixWorld();
      for (const p of corners) {
        q.copy(p).project(cam);
        if (q.z > 1 || Math.abs(q.x) > sideLim || Math.abs(q.y) > half) return false;
      }
      return true;
    };
    let lo = 2;
    let hi = 80;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      if (fits(m)) hi = m;
      else lo = m;
    }
    return { items, center, dir, dist: hi, mid: (top + bottom) / 2 };
  }

  /** 2×2 düzende arka sıranın durduğu basamaklar. */
  _placeRisers(items) {
    if (!this.risers) {
      this.risers = [];
      this.riserGeo = new THREE.BoxGeometry(1, 1, 1);
      this.riserMat = new THREE.MeshStandardMaterial({ color: 0x16131d, roughness: 0.45, metalness: 0.55, envMapIntensity: 0.3 });
      this.riserEdgeMat = new THREE.MeshBasicMaterial({ color: 0xa98bff });
    }
    const rows = new Map();
    for (const it of items) {
      if (!it.base) continue;
      const r = rows.get(it.base) || { base: it.base, z: it.z, minX: Infinity, maxX: -Infinity };
      r.minX = Math.min(r.minX, it.x);
      r.maxX = Math.max(r.maxX, it.x);
      rows.set(it.base, r);
    }
    let k = 0;
    for (const r of rows.values()) {
      if (!this.risers[k]) {
        const mesh = new THREE.Mesh(this.riserGeo, this.riserMat);
        const edge = new THREE.Mesh(this.riserGeo, this.riserEdgeMat);
        this.scene.add(mesh, edge);
        this.risers[k] = { mesh, edge };
      }
      const { mesh, edge } = this.risers[k++];
      const w = r.maxX - r.minX + 2 * BOWL_R + 0.9;
      const d = 2.1;
      mesh.visible = edge.visible = true;
      mesh.scale.set(w, r.base, d);
      mesh.position.set((r.minX + r.maxX) / 2, FLOOR_Y + r.base / 2, r.z);
      edge.scale.set(w, 0.035, 0.035);
      edge.position.set(mesh.position.x, FLOOR_Y + r.base, r.z + d / 2);
    }
    for (; k < this.risers.length; k++) this.risers[k].mesh.visible = this.risers[k].edge.visible = false;
  }

  _layout() {
    if (!this.bowls.length) return;
    // tek sıra mı 2×2 mi? Topları daha büyük gösteren düzen seçilir (tek sıra hafif öncelikli).
    const rowA = this._arrange(true);
    const gridA = this.bowls.length > 2 ? this._arrange(false) : null;
    const L = gridA && gridA.dist < rowA.dist * 0.97 ? gridA : rowA;
    this._placeRisers(L.items);
    L.items.forEach((it, i) => {
      const b = this.bowls[i];
      b.pedH = it.pedH;
      b.group.position.set(it.x, FLOOR_Y + (it.base || 0) + it.pedH + 0.25 + BOWL_R, it.z);
      b.ped.scale.set(1, it.pedH, 1);
      b.ped.position.y = -BOWL_R - 0.25 - it.pedH / 2;
      b.label.position.set(0, -BOWL_R - 0.34, 0.66);
      const h = TOP_Y - (b.group.position.y - 0.2);
      b.cone.scale.set(1, h, 1);
      b.cone.position.y = -0.2 + h / 2;
    });
    // içeriği üst/alt menüler arasındaki boşluğa ortala
    const cam = this.camera;
    cam.position.copy(L.center).addScaledVector(L.dir, L.dist);
    cam.lookAt(L.center);
    cam.updateMatrixWorld();
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const shift = -L.mid * tanV * L.dist;
    this.viewMid = L.mid;
    this.camTarget.copy(L.center).addScaledVector(up, shift);
    this.camBase.copy(L.center).addScaledVector(L.dir, L.dist).addScaledVector(up, shift);
    cam.position.copy(this.camBase);
    cam.lookAt(this.camTarget);
    cam.updateMatrixWorld();
  }

  /** Kartın ve topun açıldığı nokta: kameranın önünde, ekranın ortasında. */
  _revealFrame() {
    const cam = this.camera;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const tanH = tanV * cam.aspect;
    const frac = cam.aspect < 1 ? 0.86 : 0.6;
    const dW = CARD_W / (frac * 2 * tanH);
    const dH = CARD_H / (0.26 * 2 * tanV);
    const cardDist = Math.max(dW, dH, 2.5);
    const at = (dist, ndcY = this.viewMid) => cam.position.clone().addScaledVector(fwd, dist).addScaledVector(up, ndcY * tanV * dist);
    return { fwd, up, right, tanV, tanH, cardDist, ballDist: cardDist + 0.7, at };
  }

  screenToWorld(px, py, dist) {
    const fr = this._revealFrame();
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((px - rect.left) / rect.width) * 2 - 1;
    const ny = -((py - rect.top) / rect.height) * 2 + 1;
    return this.camera.position
      .clone()
      .addScaledVector(fr.fwd, dist)
      .addScaledVector(fr.right, nx * fr.tanH * dist)
      .addScaledVector(fr.up, ny * fr.tanV * dist);
  }

  /* ---------------------------- animasyon araçları ---------------------------- */

  tween(d, fn, easeFn = ease.inOut) {
    return new Promise((resolve) => this.tweens.push({ t: 0, d: Math.max(d, 1e-4), fn, ease: easeFn, resolve }));
  }

  wait(d) {
    return this.tween(d, null, ease.linear);
  }

  /** Süren tüm animasyonları anında bitirir. */
  async settle() {
    const prev = this.timeScale;
    this.timeScale = 1e5;
    let guard = 0;
    while (this.tweens.length && guard++ < 600) await new Promise((r) => setTimeout(r, 16));
    this.timeScale = prev;
  }

  highlight(ids, on = true) {
    const set = new Set(ids);
    for (const b of this.balls.values()) b.glowTarget = on && set.has(b.team) ? 1 : 0;
  }

  setDone(teamId, done) {
    const b = this.balls.get(teamId);
    if (!b) return;
    b.done = done;
    if (done) {
      b.topMat.color.copy(b.base).lerp(GREY, 0.72);
      b.botMat.color.setHex(0x8e8b96);
      b.topMat.clearcoat = 0.3;
    } else {
      b.topMat.color.copy(b.base);
      b.botMat.color.setHex(0xf3f1f8);
      b.topMat.clearcoat = 1;
    }
  }

  resetBalls() {
    for (const b of this.balls.values()) {
      this.setDone(b.team, false);
      b.glowTarget = 0;
    }
  }

  /**
   * Bir topu fanustan çeker, açar, kartı gösterir ve kartı `targetEl`
   * (HTML'deki yuva) yönüne uçurur. Kart vardığında `onArrive` çağrılır.
   */
  async drawBall(teamId, { candidates = [], targetEl = null, onArrive } = {}) {
    const ball = this.balls.get(teamId);
    if (!ball) {
      onArrive && onArrive();
      return;
    }
    const bowl = this.bowls[ball.pot];
    await ball.ready;

    // 1) karıştır — uygun toplar parlar
    this.highlight(candidates.length ? candidates : [teamId], true);
    bowl.mixing = true;
    await this.wait(candidates.length > 1 ? 1.0 : 0.45);
    bowl.mixing = false;
    await this.wait(0.12);
    this.highlight([teamId], true);

    // 2) top fanustan çıkıp ekranın ortasına gelir
    ball.state = 'flying';
    this.scene.attach(ball.group);
    const fr = this._revealFrame();
    const p0 = ball.group.position.clone();
    const exit = bowl.group.localToWorld(new THREE.Vector3(0, BOWL_R * Math.cos(OPEN) + 0.3, 0));
    const p2 = fr.at(fr.ballDist);
    const ctrl = exit.clone().lerp(p2, 0.5).add(new THREE.Vector3(0, 1.1, 0));
    const q0 = ball.group.quaternion.clone();
    const q1 = this.camera.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_X, 0.5));
    const tmp = new THREE.Vector3();
    await this.tween(1.05, (e) => {
      if (e < 0.28) {
        ball.group.position.lerpVectors(p0, exit, ease.out(e / 0.28));
      } else {
        const k = (e - 0.28) / 0.72;
        const a = (1 - k) * (1 - k);
        const b = 2 * (1 - k) * k;
        const c = k * k;
        tmp.copy(exit).multiplyScalar(a).addScaledVector(ctrl, b).addScaledVector(p2, c);
        ball.group.position.copy(tmp);
      }
      ball.group.quaternion.slerpQuaternions(q0, q1, Math.min(1, e * 1.2));
      ball.group.scale.setScalar(1 + (REVEAL_SCALE - 1) * e);
    });

    // 3) kapsül açılır, kart çıkar
    const card = this.cards.get(teamId);
    const c0 = p2.clone();
    const c1 = fr.at(fr.cardDist);
    card.visible = true;
    card.material.opacity = 1;
    card.quaternion.copy(this.camera.quaternion);
    card.scale.setScalar(0.001);
    card.position.copy(c0);
    this._flash(c1, ball.base);
    await this.tween(
      0.5,
      (e) => {
        ball.top.position.set(0, BALL_R * 0.9 * e, -BALL_R * 0.6 * e);
        ball.top.rotation.x = -1.3 * e;
        ball.bottom.position.y = -BALL_R * 0.7 * e;
        card.scale.setScalar(Math.max(0.001, e));
        card.position.lerpVectors(c0, c1, e);
      },
      ease.out,
    );

    // 4) kart ekranda kalır
    await this.tween(0.85, (e) => {
      card.position.copy(c1).addScaledVector(fr.up, Math.sin(e * Math.PI) * 0.04);
    }, ease.linear);

    // 5) kart HTML'deki yuvaya uçar
    let target = c1.clone().addScaledVector(fr.up, -0.5);
    let tScale = 0.12;
    if (targetEl) {
      const r = targetEl.getBoundingClientRect();
      if (r.width > 0) {
        target = this.screenToWorld(r.left + r.width / 2, r.top + r.height / 2, fr.cardDist);
        const worldPerPx = (2 * fr.tanH * fr.cardDist) / this.canvas.getBoundingClientRect().width;
        tScale = THREE.MathUtils.clamp((r.width * worldPerPx) / CARD_W, 0.06, 1);
      }
    }
    const bs = ball.group.scale.x;
    await this.tween(0.6, (e, raw) => {
      card.position.lerpVectors(c1, target, e);
      card.scale.setScalar(1 + (tScale - 1) * e);
      card.material.opacity = raw > 0.72 ? 1 - (raw - 0.72) / 0.28 : 1;
      ball.group.scale.setScalar(Math.max(0.001, bs * (1 - e)));
    });
    card.visible = false;
    onArrive && onArrive();
    ball.ready = this._respawn(ball);
  }

  async _respawn(ball) {
    const bowl = this.bowls[ball.pot];
    ball.top.position.set(0, 0, 0);
    ball.top.rotation.set(0, 0, 0);
    ball.bottom.position.set(0, 0, 0);
    ball.glowTarget = 0;
    bowl.group.add(ball.group);
    ball.group.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    ball.pos.set((Math.random() - 0.5) * 0.25, BOWL_R * 0.45, (Math.random() - 0.5) * 0.25);
    ball.vel.set(0, -0.6, 0);
    ball.group.position.copy(ball.pos);
    ball.group.scale.setScalar(0.001);
    ball.state = 'bowl';
    await this.tween(0.35, (e) => ball.group.scale.setScalar(Math.max(0.001, e)), ease.outBack);
  }

  _flash(pos, color) {
    const mat = new THREE.SpriteMaterial({
      map: this.flashTex,
      color,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.renderOrder = 25;
    this.scene.add(sp);
    this.tween(
      0.7,
      (e) => {
        sp.scale.setScalar(0.4 + e * 5);
        mat.opacity = 1 - e;
      },
      ease.out,
    ).then(() => {
      this.scene.remove(sp);
      mat.dispose();
    });
  }

  /** Kura bitince konfeti. */
  celebrate(colors = []) {
    const N = 420;
    const geo = new THREE.PlaneGeometry(0.07, 0.12);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.InstancedMesh(geo, mat, N);
    mesh.frustumCulled = false;
    const palette = [...colors, '#ffffff', '#cbb7ff'].map((c) => new THREE.Color(c));
    const fr = this._revealFrame();
    const center = fr.at(fr.cardDist + 2);
    const w = 2 * fr.tanH * (fr.cardDist + 2);
    const parts = [];
    for (let i = 0; i < N; i++) {
      parts.push({
        p: new THREE.Vector3(
          center.x + THREE.MathUtils.randFloatSpread(w * 1.1),
          center.y + THREE.MathUtils.randFloat(2, 9),
          center.z + THREE.MathUtils.randFloatSpread(3),
        ),
        v: new THREE.Vector3(THREE.MathUtils.randFloatSpread(0.6), THREE.MathUtils.randFloat(-1.4, -0.4), THREE.MathUtils.randFloatSpread(0.6)),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rv: new THREE.Vector3(THREE.MathUtils.randFloatSpread(8), THREE.MathUtils.randFloatSpread(8), THREE.MathUtils.randFloatSpread(8)),
        ph: Math.random() * 6,
      });
      mesh.setColorAt(i, palette[i % palette.length]);
    }
    mesh.renderOrder = 40;
    this.scene.add(mesh);
    this.effects.push({ mesh, parts, life: 0, max: 9 });
  }

  /* --------------------------------- döngü --------------------------------- */

  _physics(dt) {
    const SUB = 3;
    const h = dt / SUB;
    const maxD = BOWL_R - BALL_R - 0.03;
    const minD = BALL_R * 2;
    const n = new THREE.Vector3();
    const d = new THREE.Vector3();
    const axis = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (const bowl of this.bowls) {
      const list = bowl.balls.filter((b) => b.state === 'bowl');
      const mix = bowl.mixing;
      for (let s = 0; s < SUB; s++) {
        for (const b of list) {
          const v = b.vel;
          if (mix) {
            v.x += (Math.random() * 2 - 1) * 95 * h;
            v.y += (Math.random() * 2 - 0.85) * 95 * h;
            v.z += (Math.random() * 2 - 1) * 95 * h;
          } else {
            v.y -= 9.8 * h;
          }
          v.multiplyScalar(1 - 0.6 * h);
          b.pos.addScaledVector(v, h);
          const len = b.pos.length();
          if (len > maxD) {
            n.copy(b.pos).divideScalar(len);
            b.pos.copy(n).multiplyScalar(maxD);
            const vn = v.dot(n);
            if (vn > 0) v.addScaledVector(n, -vn * 1.5);
            v.multiplyScalar(mix ? 0.995 : 0.98);
          }
        }
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            const a = list[i];
            const c = list[j];
            d.subVectors(c.pos, a.pos);
            const dist = d.length();
            if (dist < minD && dist > 1e-6) {
              d.divideScalar(dist);
              const push = (minD - dist) / 2;
              a.pos.addScaledVector(d, -push);
              c.pos.addScaledVector(d, push);
              const rel = (c.vel.x - a.vel.x) * d.x + (c.vel.y - a.vel.y) * d.y + (c.vel.z - a.vel.z) * d.z;
              if (rel < 0) {
                const imp = -rel * 0.9;
                a.vel.addScaledVector(d, -imp);
                c.vel.addScaledVector(d, imp);
              }
            }
          }
        }
      }
      for (const b of list) {
        const sp = b.vel.length();
        if (sp > 5.5) b.vel.multiplyScalar(5.5 / sp);
        b.group.position.copy(b.pos);
        if (sp > 0.03) {
          axis.set(b.vel.z, 0, -b.vel.x);
          const al = axis.length();
          if (al > 1e-4) {
            q.setFromAxisAngle(axis.divideScalar(al), (sp * dt) / BALL_R * 0.7);
            b.group.quaternion.premultiply(q);
          }
        }
      }
    }
  }

  _tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    const sdt = dt * this.timeScale;
    if (this.tweens.length) {
      for (const tw of this.tweens.slice()) {
        tw.t = Math.min(1, tw.t + sdt / tw.d);
        if (tw.fn) tw.fn(tw.ease(tw.t), tw.t);
        if (tw.t >= 1) {
          this.tweens.splice(this.tweens.indexOf(tw), 1);
          tw.resolve();
        }
      }
    }
    if (this.timeScale > 0) this._physics(dt);

    for (const b of this.bowls) {
      b.mixAmt += ((b.mixing ? 1 : 0) - b.mixAmt) * Math.min(1, dt * 6);
      b.shell.rotation.z = Math.sin(this.time * 31) * 0.035 * b.mixAmt;
      b.shell.rotation.x = Math.cos(this.time * 27) * 0.03 * b.mixAmt;
      b.cone.material.uniforms.uOpacity.value = 0.12 + 0.32 * b.mixAmt;
    }
    const pulse = 0.65 + 0.35 * Math.sin(this.time * 10);
    for (const b of this.balls.values()) {
      b.glow += (b.glowTarget - b.glow) * Math.min(1, dt * 10);
      b.topMat.emissiveIntensity = b.glow * pulse * 0.95;
    }

    // toz
    const arr = this.dust.geometry.attributes.position.array;
    for (let i = 1; i < arr.length; i += 3) {
      arr[i] += dt * 0.12;
      if (arr[i] > 10) arr[i] = 0.3;
    }
    this.dust.geometry.attributes.position.needsUpdate = true;

    // konfeti
    if (this.effects.length) {
      const m4 = new THREE.Matrix4();
      const quat = new THREE.Quaternion();
      const one = new THREE.Vector3(1, 1, 1);
      for (const fx of this.effects.slice()) {
        fx.life += dt;
        fx.parts.forEach((p, i) => {
          p.v.y = Math.max(p.v.y - 0.8 * dt, -1.5);
          p.p.addScaledVector(p.v, dt);
          p.p.x += Math.sin(this.time * 2 + p.ph) * 0.006;
          p.r.x += p.rv.x * dt;
          p.r.y += p.rv.y * dt;
          p.r.z += p.rv.z * dt;
          quat.setFromEuler(p.r);
          m4.compose(p.p, quat, one);
          fx.mesh.setMatrixAt(i, m4);
        });
        fx.mesh.instanceMatrix.needsUpdate = true;
        if (fx.life > fx.max) {
          this.scene.remove(fx.mesh);
          fx.mesh.geometry.dispose();
          fx.mesh.material.dispose();
          fx.mesh.dispose();
          this.effects.splice(this.effects.indexOf(fx), 1);
        }
      }
    }

    this.camera.position.set(
      this.camBase.x + Math.sin(this.time * 0.31) * 0.06,
      this.camBase.y + Math.sin(this.time * 0.23) * 0.04,
      this.camBase.z,
    );
    this.camera.lookAt(this.camTarget);
    this.renderer.render(this.scene, this.camera);
  }
}
