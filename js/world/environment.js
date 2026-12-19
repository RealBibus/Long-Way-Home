// Окружение: небо, звёзды, светила, свет, пул фонарных ламп, частицы и материалы мира.
// Всё, что зависит от сцены (темы), настраивается в applyTheme().
import * as THREE from 'three';
import { glowTex, flakeTex, RoadTextureCache } from '../core/textures.js';
import { buildTreeGeometry } from './trees.js';
import { clamp } from '../core/utils.js';

const SKY_VERT = `
  varying vec3 vDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vDir = wp.xyz - cameraPosition;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const SKY_FRAG = `
  uniform vec3 topColor;
  uniform vec3 midColor;
  uniform vec3 bottomColor;
  varying vec3 vDir;
  void main() {
    float h = normalize(vDir).y;
    vec3 col = mix(bottomColor, midColor, smoothstep(-0.03, 0.14, h));
    col = mix(col, topColor, smoothstep(0.12, 0.72, h));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const LAMP_POOL = 4;

export class Environment {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.theme = null;
    this.roadTextures = new RoadTextureCache(renderer.capabilities.getMaxAnisotropy());

    /* ---------- небо ---------- */
    this.skyGroup = new THREE.Group();
    scene.add(this.skyGroup);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x03060c) },
        midColor: { value: new THREE.Color(0x0c1526) },
        bottomColor: { value: new THREE.Color(0x0b0f18) }
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), this.skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.skyGroup.add(sky);

    /* ---------- звёзды ---------- */
    {
      const COUNT = 800;
      const pos = new Float32Array(COUNT * 3);
      const col = new Float32Array(COUNT * 3);
      for (let i = 0; i < COUNT; i++) {
        const r = 880;
        const theta = Math.random() * Math.PI * 2;
        const y = 0.06 + Math.random() * 0.94;
        const rxz = Math.sqrt(Math.max(0, 1 - y * y));
        pos[i * 3] = r * rxz * Math.cos(theta);
        pos[i * 3 + 1] = r * y;
        pos[i * 3 + 2] = r * rxz * Math.sin(theta);
        const b = 0.35 + Math.random() * 0.65;
        col[i * 3] = b * (0.8 + Math.random() * 0.2);
        col[i * 3 + 1] = b * 0.9;
        col[i * 3 + 2] = b;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.starMat = new THREE.PointsMaterial({
        size: 1.7, sizeAttenuation: false, vertexColors: true,
        transparent: true, opacity: 0.8, fog: false, depthWrite: false
      });
      this.stars = new THREE.Points(g, this.starMat);
      this.stars.frustumCulled = false;
      this.skyGroup.add(this.stars);
    }

    /* ---------- солнце / луна ---------- */
    this.celestialGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xff9a4a, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    this.celestialCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffffff, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    this.celestialGlow.renderOrder = -9;
    this.celestialCore.renderOrder = -8;
    this.skyGroup.add(this.celestialGlow, this.celestialCore);

    /* ---------- свет ---------- */
    this.hemi = new THREE.HemisphereLight(0x2d3f5e, 0x0b0d12, 1.15);
    scene.add(this.hemi);

    this.ambient = new THREE.AmbientLight(0x243349, 0.35);
    scene.add(this.ambient);

    this.sun = new THREE.DirectionalLight(0x9db6e0, 1.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -52;
    this.sun.shadow.camera.right = 52;
    this.sun.shadow.camera.top = 52;
    this.sun.shadow.camera.bottom = -52;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 340;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.sunDir = new THREE.Vector3(-60, 55, -90);

    /* ---------- пул тёплых ламп под фонарями ---------- */
    this.lampLights = [];
    for (let i = 0; i < LAMP_POOL; i++) {
      const l = new THREE.PointLight(0xffb45e, 0, 38, 2);
      scene.add(l);
      this.lampLights.push(l);
    }
    this._lampCandidates = [];

    /* ---------- материалы мира (мутируются при смене сцены) ---------- */
    this.mats = {
      roadMat: new THREE.MeshStandardMaterial({
        map: this.roadTextures.get(1, false), roughness: 0.72, metalness: 0.08, color: 0xffffff
      }),
      roadBrokenMat: new THREE.MeshStandardMaterial({
        map: this.roadTextures.get(1, true), roughness: 0.88, metalness: 0.04, color: 0xffffff
      }),
      terrainMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
      shoulderMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, metalness: 0 }),
      markingMat: new THREE.MeshBasicMaterial({
        vertexColors: true, toneMapped: false,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
      }),
      potholeMat: new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      }),
      lampPoleMat: new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.7, metalness: 0.5 }),
      lampBulbMat: new THREE.MeshBasicMaterial({ color: 0xffdca8 }),
      lampGlowMat: new THREE.SpriteMaterial({
        map: glowTex, color: 0xffc27a, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false
      }),
      lampGlowPointsMat: new THREE.PointsMaterial({
        map: glowTex, color: 0xffc27a, size: 3.1, sizeAttenuation: true,
        transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
        depthWrite: false, fog: false
      }),
      treeMat: new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true
      }),
      treeGeo: null
    };

    this.particles = null;
  }

  /* ================== применение сцены ================== */
  applyTheme(theme) {
    this.theme = theme;

    // небо и туман
    const u = this.skyMat.uniforms;
    u.topColor.value.set(theme.sky.top);
    u.midColor.value.set(theme.sky.mid);
    u.bottomColor.value.set(theme.sky.bottom);
    this.scene.fog.color.set(theme.fog.color);
    this.scene.fog.density = theme.fog.density;
    this.renderer.toneMappingExposure = theme.exposure;

    // свет
    this.hemi.color.set(theme.hemi.sky);
    this.hemi.groundColor.set(theme.hemi.ground);
    this.hemi.intensity = theme.hemi.intensity;
    this.ambient.color.set(theme.ambient.color);
    this.ambient.intensity = theme.ambient.intensity;
    this.sun.color.set(theme.sun.color);
    this.sun.intensity = theme.sun.intensity;
    this.sunDir.set(theme.sun.offset[0], theme.sun.offset[1], theme.sun.offset[2]);

    // звёзды и светило
    this.starMat.opacity = theme.stars;
    this.stars.visible = theme.stars > 0.01;
    const dir = this.sunDir.clone().normalize().multiplyScalar(900);
    this.celestialGlow.position.copy(dir);
    this.celestialCore.position.copy(dir);
    const cel = theme.celestial;
    this.celestialGlow.scale.setScalar(cel.glowSize);
    this.celestialGlow.material.color.set(cel.glow);
    this.celestialGlow.material.opacity = cel.glowOpacity;
    this.celestialCore.scale.setScalar(cel.coreSize);
    this.celestialCore.material.color.set(cel.core);
    this.celestialCore.material.opacity = cel.coreOpacity;

    // материалы мира
    const M = this.mats;
    M.roadMat.map = this.roadTextures.get(theme.road.snow, false);
    M.roadMat.roughness = theme.road.roughness;
    M.roadMat.metalness = theme.road.metalness;
    M.roadMat.needsUpdate = true;
    M.roadBrokenMat.map = this.roadTextures.get(theme.road.snow, true);
    M.roadBrokenMat.roughness = Math.min(0.97, theme.road.roughness + 0.14);
    M.roadBrokenMat.metalness = Math.max(0, theme.road.metalness - 0.04);
    M.roadBrokenMat.needsUpdate = true;
    M.lampBulbMat.color.set(theme.lamps.bulb);
    M.lampGlowMat.color.set(theme.lamps.glow);
    M.lampGlowMat.opacity = theme.lamps.glowOpacity;
    M.lampGlowPointsMat.color.set(theme.lamps.glow);
    M.lampGlowPointsMat.opacity = theme.lamps.glowOpacity;
    M.lampGlowPointsMat.size = theme.id === 'sunset' ? 2.4 : 3.1;
    for (const l of this.lampLights) l.color.set(theme.lamps.light);
    if (M.treeGeo) M.treeGeo.dispose();
    M.treeGeo = buildTreeGeometry(theme.tree);

    // частицы
    this.buildParticles(theme.particles);
  }

  /* ================== частицы ================== */
  buildParticles(params) {
    if (this.particles) {
      this.scene.remove(this.particles.points);
      this.particles.geo.dispose();
      this.particles.mat.dispose();
      this.particles = null;
    }
    const count = params.count;
    const box = params.box;
    const top = params.top;
    const cam = this.camera.position;
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const k = i * 3;
      pos[k] = cam.x + (Math.random() - 0.5) * box * 2;
      pos[k + 1] = cam.y + Math.random() * top - 3;
      pos[k + 2] = cam.z + (Math.random() - 0.5) * box * 2;
      vel[k] = (Math.random() - 0.5) * 2 * params.lateral;
      vel[k + 1] = -(params.fall[0] + Math.random() * (params.fall[1] - params.fall[0]));
      vel[k + 2] = (Math.random() - 0.5) * params.lateral;
    }
    const isLines = params.kind === 'rain';
    const linePos = isLines ? new Float32Array(count * 2 * 3) : null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(isLines ? linePos : pos, 3));
    const mat = isLines
      ? new THREE.LineBasicMaterial({ color: params.color, transparent: true, opacity: params.opacity, depthWrite: false, fog: false })
      : new THREE.PointsMaterial({
        color: params.color, size: params.size, map: flakeTex,
        transparent: true, opacity: params.opacity, depthWrite: false,
        blending: params.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        sizeAttenuation: true, fog: false
      });
    const points = isLines ? new THREE.LineSegments(geo, mat) : new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
    this.particles = { points, geo, mat, pos, vel, count, params, box, top, isLines, linePos };
    if (isLines) this.updateParticleLines(this.particles);
  }

  updateParticleLines(P) {
    if (!P.isLines) return;
    const p = P.pos, v = P.vel, out = P.linePos;
    const length = P.params.lineLength || 1.1;
    for (let i = 0; i < P.count; i++) {
      const k = i * 3, j = i * 6;
      const speed = Math.hypot(v[k], v[k + 1], v[k + 2]) || 1;
      out[j] = p[k]; out[j + 1] = p[k + 1]; out[j + 2] = p[k + 2];
      out[j + 3] = p[k] - v[k] / speed * length;
      out[j + 4] = p[k + 1] - v[k + 1] / speed * length;
      out[j + 5] = p[k + 2] - v[k + 2] / speed * length;
    }
    P.geo.attributes.position.needsUpdate = true;
  }

  updateParticles(dt, time, camPos, enabled) {
    const P = this.particles;
    if (!P) return;
    if (!enabled) { P.points.visible = false; return; }
    P.points.visible = true;

    const p = P.pos, v = P.vel;
    const { count, box, top, params } = P;
    const wind = params.drift * (1 + Math.sin(time * 0.4) * 0.6);
    const minY = camPos.y - 8;
    const maxY = camPos.y + top + 4;

    for (let i = 0; i < count; i++) {
      const k = i * 3;
      p[k] += (v[k] + wind) * dt;
      p[k + 1] += v[k + 1] * dt;
      p[k + 2] += v[k + 2] * dt;

      if (p[k] - camPos.x > box) p[k] -= box * 2;
      else if (p[k] - camPos.x < -box) p[k] += box * 2;
      if (p[k + 2] - camPos.z > box) p[k + 2] -= box * 2;
      else if (p[k + 2] - camPos.z < -box) p[k + 2] += box * 2;

      if (p[k + 1] < minY) {
        p[k + 1] = camPos.y + top * (0.6 + Math.random() * 0.4);
        p[k] = camPos.x + (Math.random() - 0.5) * box * 2;
        p[k + 2] = camPos.z + (Math.random() - 0.5) * box * 2;
      } else if (p[k + 1] > maxY) {
        p[k + 1] = camPos.y + Math.random() * 6 - 3;
      }
    }
    if (P.isLines) this.updateParticleLines(P);
    else P.geo.attributes.position.needsUpdate = true;
  }

  updateWeather(dt) {
    const theme = this.theme;
    if (!theme) return;
    if (!theme.lightning) {
      this.lightningFlash = 0;
      this.sun.intensity = theme.sun.intensity;
      this.hemi.intensity = theme.hemi.intensity;
      this.ambient.intensity = theme.ambient.intensity;
      return;
    }
    if (this.lightningTimer === undefined) this.lightningTimer = 2 + Math.random() * 4;
    if (this.lightningFlash === undefined) this.lightningFlash = 0;
    if (dt <= 0) {
      this.sun.intensity = theme.sun.intensity;
      this.hemi.intensity = theme.hemi.intensity;
      this.ambient.intensity = theme.ambient.intensity;
      return;
    }
    if (dt > 0) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 0.22;
        this.lightningTimer = 4 + Math.random() * 7;
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt);
    }
    const flash = this.lightningFlash > 0 ? Math.sin(this.lightningFlash / 0.22 * Math.PI) : 0;
    this.sun.intensity = theme.sun.intensity + flash * 4;
    this.hemi.intensity = theme.hemi.intensity + flash * 1.2;
    this.ambient.intensity = theme.ambient.intensity + flash * 0.5;
  }

  /* ================== свет и фонари ================== */
  updateSun(fx, fy, fz) {
    const o = this.theme.sun.offset;
    this.sun.position.set(fx + o[0], fy + o[1], fz + o[2]);
    this.sun.target.position.set(fx, fy, fz - 8);
    this.sun.target.updateMatrixWorld();
  }

  follow(camera) {
    this.skyGroup.position.copy(camera.position);
  }

  updateLampLights(world, fx, fz, time) {
    const L = this.theme.lamps;
    const cand = this._lampCandidates;
    cand.length = 0;
    if (L.on && L.intensity > 0) {
      world.forEachLamp(lp => {
        const dx = lp.x - fx, dz = lp.z - fz;
        const d = Math.hypot(dx, dz);
        if (d < 120) cand.push({ lp, d });
      });
      cand.sort((a, b) => a.d - b.d);
    }
    for (let i = 0; i < this.lampLights.length; i++) {
      const l = this.lampLights[i];
      const item = cand[i];
      if (item) {
        l.position.copy(item.lp);
        l.intensity = L.intensity * (0.92 + 0.08 * Math.sin(time * 21 + i * 2.3));
        l.distance = L.distance;
      } else {
        l.intensity = 0;
      }
    }
  }
}
