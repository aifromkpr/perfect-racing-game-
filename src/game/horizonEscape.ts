import * as THREE from 'three';
import { TimeOfDay } from './types';
import { createBoostPadTexture, createCheckpointBannerTexture } from './textures';

export const CHECKPOINT_INTERVAL_M = 1500;
const LANE_CENTERS = [-5.4, -1.85, 1.85, 5.4];

interface StormPalette {
  coreHex: number;
  edgeHex: number;
  dustHex: number;
  lightHex: number;
}

const STORM_PALETTES: Record<TimeOfDay, StormPalette> = {
  dusk: {
    coreHex: 0xff3b6b,
    edgeHex: 0xff9f43,
    dustHex: 0xff7b54,
    lightHex: 0xff4b6e,
  },
  day: {
    coreHex: 0xf97316,
    edgeHex: 0xfacc15,
    dustHex: 0xf59e0b,
    lightHex: 0xff8c1a,
  },
  night: {
    coreHex: 0xd946ef,
    edgeHex: 0x38bdf8,
    dustHex: 0xe879f9,
    lightHex: 0xc026d3,
  },
};

export interface StormWallSystem {
  group: THREE.Group;
  setLightingMode: (mode: TimeOfDay) => void;
  update: (
    dt: number,
    elapsedSec: number,
    carX: number,
    carY: number,
    carZ: number,
    stormDistM: number,
    closeRatio: number,
    visible: boolean,
  ) => void;
  dispose: () => void;
}

export function createStormWallSystem(): StormWallSystem {
  const group = new THREE.Group();
  const palette = STORM_PALETTES.dusk;

  // Towering curved neon/dust storm wall sweeping across the horizon behind the player
  const wallGeo = new THREE.PlaneGeometry(240, 96, 28, 12);
  const wPos = wallGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wPos.count; i++) {
    const x = wPos.getX(i);
    const y = wPos.getY(i);
    // Curve the flanks forward gently so it wraps menacingly around the highway corridor
    const curveZ = -Math.pow(Math.abs(x) / 120, 2) * 32;
    wPos.setZ(i, curveZ);
    wPos.setY(i, y + 40);
  }
  wallGeo.computeVertexNormals();

  const wallMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(palette.coreHex) },
      uEdgeColor: { value: new THREE.Color(palette.edgeHex) },
      uIntensity: { value: 0.72 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      uniform float uIntensity;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = vUv;
        float sideFade = smoothstep(0.0, 0.14, uv.x) * smoothstep(1.0, 0.86, uv.x);
        float topFade = smoothstep(1.0, 0.18, uv.y);
        float groundBand = exp(-uv.y * 4.5);

        float swirl = fbm(vec2(uv.x * 7.5 + uTime * 0.24, uv.y * 3.8 - uTime * 0.42));
        float ribs = pow(max(0.0, sin(uv.x * 38.0 + swirl * 5.0 + uTime * 2.2)), 4.0);
        float scan = 0.65 + 0.35 * sin(uv.y * 26.0 - uTime * 6.0);

        vec3 col = mix(uEdgeColor, uCoreColor, clamp(groundBand * 0.75 + swirl * 0.55, 0.0, 1.0));
        col += uEdgeColor * ribs * 0.65 * (0.35 + groundBand);
        col += uCoreColor * groundBand * 1.15;

        float alpha = sideFade * topFade * (0.28 + swirl * 0.58 + ribs * 0.22 + groundBand * 0.42) * scan * uIntensity;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  });

  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.frustumCulled = false;
  group.add(wallMesh);

  // Subtle flanking neon/dust corridor wisps that rush forward alongside the car when the storm gets close
  const wispGeo = new THREE.PlaneGeometry(58, 12);
  wispGeo.rotateY(Math.PI / 2);
  const wispMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(palette.coreHex) },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float xFade = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.0, vUv.x);
        float yFade = smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
        float streak = 0.55 + 0.45 * sin(vUv.x * 16.0 - uTime * 9.0 + vUv.y * 5.0);
        float a = xFade * yFade * streak * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const leftWisp = new THREE.Mesh(wispGeo, wispMat);
  leftWisp.position.set(-10.5, 4.2, -16);
  const rightWisp = new THREE.Mesh(wispGeo, wispMat);
  rightWisp.position.set(10.5, 4.2, -16);
  const wispsGroup = new THREE.Group();
  wispsGroup.add(leftWisp, rightWisp);

  // Swirling dust & ember particles riding the leading edge of the storm wall
  const dustCount = 84;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustSeeds[i * 3 + 0] = (Math.random() - 0.5) * 44;
    dustSeeds[i * 3 + 1] = Math.random() * 14;
    dustSeeds[i * 3 + 2] = Math.random() * Math.PI * 2;
    dustPositions[i * 3 + 0] = dustSeeds[i * 3 + 0];
    dustPositions[i * 3 + 1] = dustSeeds[i * 3 + 1];
    dustPositions[i * 3 + 2] = 0;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: palette.dustHex,
    size: 0.75,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  group.add(dustPoints);

  // Trailing storm glow PointLight that washes the car's rear bodywork & wet asphalt
  const stormLight = new THREE.PointLight(palette.lightHex, 0, 95, 1.5);
  stormLight.position.set(0, 4.5, 0);

  const root = new THREE.Group();
  root.add(group, wispsGroup, stormLight);

  const setLightingMode = (mode: TimeOfDay) => {
    const p = STORM_PALETTES[mode];
    wallMat.uniforms.uCoreColor.value.setHex(p.coreHex);
    wallMat.uniforms.uEdgeColor.value.setHex(p.edgeHex);
    wispMat.uniforms.uColor.value.setHex(p.coreHex);
    dustMat.color.setHex(p.dustHex);
    stormLight.color.setHex(p.lightHex);
  };

  const update = (
    dt: number,
    elapsedSec: number,
    carX: number,
    carY: number,
    carZ: number,
    stormDistM: number,
    closeRatio: number,
    visible: boolean,
  ) => {
    root.visible = visible;
    if (!visible) {
      stormLight.intensity = 0;
      return;
    }

    void dt;
    wallMat.uniforms.uTime.value = elapsedSec;
    wallMat.uniforms.uIntensity.value = 0.62 + closeRatio * 0.45;
    wispMat.uniforms.uTime.value = elapsedSec;
    wispMat.uniforms.uOpacity.value = Math.max(0, (closeRatio - 0.25) / 0.75) * 0.38;

    const wallZ = carZ + Math.max(-2, stormDistM);
    group.position.set(carX * 0.3, carY - 2, wallZ);
    wispsGroup.position.set(carX * 0.4, carY, carZ + Math.min(20, stormDistM * 0.2));

    // Animate swirling dust particles along front edge of wall
    for (let i = 0; i < dustCount; i++) {
      const baseX = dustSeeds[i * 3 + 0];
      const baseY = dustSeeds[i * 3 + 1];
      const phase = dustSeeds[i * 3 + 2];
      dustPositions[i * 3 + 0] = baseX + Math.sin(elapsedSec * 1.4 + phase) * 3.8;
      dustPositions[i * 3 + 1] = ((baseY + elapsedSec * 3.2) % 16) + 0.3;
      dustPositions[i * 3 + 2] = Math.cos(elapsedSec * 1.8 + phase) * 2.5;
    }
    dustGeo.attributes.position.needsUpdate = true;

    // Wash the rear of the car and wet road with pulsing storm light when closing in
    stormLight.position.set(carX, carY + 3.8, carZ + 8.5 + (1 - closeRatio) * 14);
    stormLight.intensity = closeRatio * (18 + Math.sin(elapsedSec * 7.5) * 4);
  };

  const dispose = () => {
    wallGeo.dispose();
    wallMat.dispose();
    wispGeo.dispose();
    wispMat.dispose();
    dustGeo.dispose();
    dustMat.dispose();
  };

  return {
    group: root,
    setLightingMode,
    update,
    dispose,
  };
}

export interface CheckpointArchSystem {
  group: THREE.Group;
  update: (
    elapsedSec: number,
    carZ: number,
    distanceM: number,
    getHeightAt: (z: number) => number,
    onCrossCheckpoint: (index: number) => void,
  ) => void;
  reset: (getHeightAt: (z: number) => number) => void;
  dispose: () => void;
}

export function createCheckpointArchSystem(): CheckpointArchSystem {
  const group = new THREE.Group();
  let nextIndex = 1;
  let bannerTex: THREE.CanvasTexture | null = null;
  let pulseBoost = 0;

  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.75,
    roughness: 0.3,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0x2dd4bf,
    transparent: true,
    opacity: 0.95,
  });
  const curtainMat = new THREE.MeshBasicMaterial({
    color: 0x14b8a6,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const signMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });
  const roadStripMat = new THREE.MeshBasicMaterial({
    color: 0x5eead4,
    transparent: true,
    opacity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const pylonGeo = new THREE.BoxGeometry(1.15, 11.2, 1.3);
  const stripVGeo = new THREE.BoxGeometry(0.28, 10.6, 1.45);
  const beamGeo = new THREE.BoxGeometry(19.6, 1.15, 1.5);
  const beamGlowGeo = new THREE.BoxGeometry(18.6, 0.28, 1.68);
  const signGeo = new THREE.PlaneGeometry(11.6, 2.2);
  const curtainGeo = new THREE.PlaneGeometry(16.6, 9.8);
  const roadStripGeo = new THREE.PlaneGeometry(16.4, 1.1);
  roadStripGeo.rotateX(-Math.PI / 2);

  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(pylonGeo, pylonMat);
    pylon.position.set(side * 9.0, 5.4, 0);
    group.add(pylon);

    const strip = new THREE.Mesh(stripVGeo, glowMat);
    strip.position.set(side * 8.42, 5.4, 0);
    group.add(strip);
  }

  const beam = new THREE.Mesh(beamGeo, pylonMat);
  beam.position.set(0, 10.6, 0);
  group.add(beam);

  const beamGlowBottom = new THREE.Mesh(beamGlowGeo, glowMat);
  beamGlowBottom.position.set(0, 9.95, 0);
  group.add(beamGlowBottom);

  const beamGlowTop = new THREE.Mesh(beamGlowGeo, glowMat);
  beamGlowTop.position.set(0, 11.25, 0);
  group.add(beamGlowTop);

  const signMesh = new THREE.Mesh(signGeo, signMat);
  signMesh.position.set(0, 10.6, 0.82);
  group.add(signMesh);

  const curtain = new THREE.Mesh(curtainGeo, curtainMat);
  curtain.position.set(0, 5.0, 0);
  group.add(curtain);

  const roadStrip = new THREE.Mesh(roadStripGeo, roadStripMat);
  roadStrip.position.set(0, 0.06, 0);
  group.add(roadStrip);

  const checkpointLight = new THREE.PointLight(0x2dd4bf, 18, 52, 1.4);
  checkpointLight.position.set(0, 6.5, 2.2);
  group.add(checkpointLight);

  const positionArchForIndex = (idx: number, getHeightAt: (z: number) => number) => {
    const z = -idx * CHECKPOINT_INTERVAL_M;
    const y = getHeightAt(z);
    group.position.set(0, y, z);

    bannerTex?.dispose();
    const label = `CHECKPOINT ${idx}  ·  ${(idx * CHECKPOINT_INTERVAL_M).toLocaleString()} m`;
    bannerTex = createCheckpointBannerTexture(label);
    signMat.map = bannerTex;
    signMat.needsUpdate = true;
  };

  const reset = (getHeightAt: (z: number) => number) => {
    nextIndex = 1;
    pulseBoost = 0;
    positionArchForIndex(nextIndex, getHeightAt);
  };

  const update = (
    elapsedSec: number,
    carZ: number,
    distanceM: number,
    getHeightAt: (z: number) => number,
    onCrossCheckpoint: (index: number) => void,
  ) => {
    const targetDist = nextIndex * CHECKPOINT_INTERVAL_M;
    if (distanceM >= targetDist) {
      const crossedIdx = nextIndex;
      nextIndex++;
      pulseBoost = 1;
      onCrossCheckpoint(crossedIdx);
      positionArchForIndex(nextIndex, getHeightAt);
    }

    // Gentle energetic pulse so the arch reads clearly from far down the straight
    const pulse = 0.82 + Math.sin(elapsedSec * 5.0) * 0.18;
    glowMat.opacity = pulse;
    curtainMat.opacity = 0.11 + Math.sin(elapsedSec * 3.8) * 0.05 + pulseBoost * 0.25;
    roadStripMat.opacity = 0.72 + Math.sin(elapsedSec * 6.0) * 0.2;
    checkpointLight.intensity = 15 + Math.sin(elapsedSec * 4.5) * 4;
    if (pulseBoost > 0) {
      pulseBoost = Math.max(0, pulseBoost - 0.04);
    }
    void carZ;
  };

  const dispose = () => {
    bannerTex?.dispose();
    pylonMat.dispose();
    glowMat.dispose();
    curtainMat.dispose();
    signMat.dispose();
    roadStripMat.dispose();
    pylonGeo.dispose();
    stripVGeo.dispose();
    beamGeo.dispose();
    beamGlowGeo.dispose();
    signGeo.dispose();
    curtainGeo.dispose();
    roadStripGeo.dispose();
  };

  return {
    group,
    update,
    reset,
    dispose,
  };
}

interface TrafficCarEntry {
  group: THREE.Group;
  lane: number;
  x: number;
  z: number;
  speedMs: number;
  nearMissed: boolean;
  hitCooldown: number;
  wheels: THREE.Mesh[];
  bodyMat: THREE.MeshStandardMaterial;
}

const TRAFFIC_COLORS = [0xe2e8f0, 0x334155, 0xb91c1c, 0x1d4ed8, 0xd97706, 0x0f766e];

export interface TrafficSystem {
  group: THREE.Group;
  update: (
    dt: number,
    carX: number,
    carY: number,
    carZ: number,
    carSpeedMs: number,
    active: boolean,
    getHeightAt: (z: number) => number,
    onNearMiss: (pan: number) => void,
    onCrash: (dirX: number, intensity: number, hitX: number, hitY: number, hitZ: number) => void,
  ) => void;
  reset: (getHeightAt: (z: number) => number) => void;
  dispose: () => void;
}

export function createTrafficSystem(): TrafficSystem {
  const group = new THREE.Group();
  const cars: TrafficCarEntry[] = [];

  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.7,
    roughness: 0.16,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.85,
  });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a3c });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });

  const bodyGeo = new THREE.BoxGeometry(1.92, 0.68, 4.35);
  const cabinGeo = new THREE.BoxGeometry(1.64, 0.56, 2.2);
  const hoodGeo = new THREE.BoxGeometry(1.86, 0.18, 1.35);
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const lightGeo = new THREE.BoxGeometry(0.42, 0.12, 0.08);
  const bumperGeo = new THREE.BoxGeometry(1.94, 0.22, 0.2);

  const buildTrafficMesh = (colorHex: number): {
    meshGroup: THREE.Group;
    wheels: THREE.Mesh[];
    bodyMat: THREE.MeshStandardMaterial;
  } => {
    const mg = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      metalness: 0.72,
      roughness: 0.26,
    });

    const chassis = new THREE.Mesh(bodyGeo, bodyMat);
    chassis.position.set(0, 0.64, 0);
    chassis.castShadow = true;
    mg.add(chassis);

    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.set(0, 1.18, 0.22);
    mg.add(cabin);

    const hood = new THREE.Mesh(hoodGeo, bodyMat);
    hood.position.set(0, 0.96, -1.25);
    mg.add(hood);

    const bumperF = new THREE.Mesh(bumperGeo, trimMat);
    bumperF.position.set(0, 0.38, -2.18);
    const bumperR = new THREE.Mesh(bumperGeo, trimMat);
    bumperR.position.set(0, 0.38, 2.18);
    mg.add(bumperF, bumperR);

    for (const sx of [-0.66, 0.66]) {
      const tail = new THREE.Mesh(lightGeo, tailMat);
      tail.position.set(sx, 0.72, 2.19);
      const head = new THREE.Mesh(lightGeo, headMat);
      head.position.set(sx, 0.66, -2.19);
      mg.add(tail, head);
    }

    const wheels: THREE.Mesh[] = [];
    const wheelCoords: [number, number, number][] = [
      [-0.94, 0.32, -1.32],
      [0.94, 0.32, -1.32],
      [-0.94, 0.32, 1.32],
      [0.94, 0.32, 1.32],
    ];
    for (const [wx, wy, wz] of wheelCoords) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, wy, wz);
      mg.add(w);
      wheels.push(w);
    }

    return { meshGroup: mg, wheels, bodyMat };
  };

  const pickSpawnLane = (avoidLane: number): number => {
    const candidates = [0, 1, 2, 3].filter((l) => l !== avoidLane);
    return candidates[Math.floor(Math.random() * candidates.length)];
  };

  for (let i = 0; i < 6; i++) {
    const color = TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
    const { meshGroup, wheels, bodyMat } = buildTrafficMesh(color);
    group.add(meshGroup);
    const lane = i % LANE_CENTERS.length;
    cars.push({
      group: meshGroup,
      lane,
      x: LANE_CENTERS[lane],
      z: -(140 + i * 95),
      speedMs: 26 + (i % 3) * 6,
      nearMissed: false,
      hitCooldown: 0,
      wheels,
      bodyMat,
    });
  }

  const reset = (getHeightAt: (z: number) => number) => {
    cars.forEach((c, i) => {
      c.lane = (i * 3) % LANE_CENTERS.length;
      c.x = LANE_CENTERS[c.lane];
      c.z = -(155 + i * 92 + (i % 2) * 28);
      c.speedMs = 25 + (i % 3) * 7;
      c.nearMissed = false;
      c.hitCooldown = 0;
      c.group.position.set(c.x, getHeightAt(c.z), c.z);
    });
  };

  const update = (
    dt: number,
    carX: number,
    carY: number,
    carZ: number,
    carSpeedMs: number,
    active: boolean,
    getHeightAt: (z: number) => number,
    onNearMiss: (pan: number) => void,
    onCrash: (dirX: number, intensity: number, hitX: number, hitY: number, hitZ: number) => void,
  ) => {
    group.visible = active;
    if (!active) return;

    let farthestZ = carZ - 260;
    for (const c of cars) {
      if (c.z < farthestZ) farthestZ = c.z;
    }

    for (const c of cars) {
      c.z -= c.speedMs * dt;
      if (c.hitCooldown > 0) c.hitCooldown -= dt;

      // Spin wheels
      const spin = (c.speedMs / 0.32) * dt;
      for (const w of c.wheels) {
        w.rotation.x -= spin;
      }

      // Recycle cars once passed well behind camera
      if (c.z > carZ + 32) {
        const lane = pickSpawnLane(c.lane);
        c.lane = lane;
        c.x = LANE_CENTERS[lane];
        c.z = Math.min(farthestZ, carZ - 220) - (78 + Math.random() * 68);
        farthestZ = c.z;
        c.speedMs = 24 + Math.random() * 14;
        c.nearMissed = false;
        c.hitCooldown = 0;
      }

      const ty = getHeightAt(c.z);
      c.group.position.set(c.x, ty, c.z);

      const dx = carX - c.x;
      const dz = carZ - c.z;
      const absDx = Math.abs(dx);
      const absDz = Math.abs(dz);

      // Physical collision check
      if (c.hitCooldown <= 0 && absDx < 1.92 && absDz < 4.15) {
        c.hitCooldown = 0.85;
        c.nearMissed = true;
        const dirX = dx >= 0 ? 1 : -1;
        const relSpeed = Math.max(8, Math.abs(carSpeedMs - c.speedMs));
        const intensity = Math.min(1, 0.55 + relSpeed / 55);
        onCrash(dirX, intensity, c.x + dirX * 0.9, Math.max(carY, ty) + 0.55, c.z);
      } else if (
        !c.nearMissed &&
        carSpeedMs > 30 &&
        absDz < 4.8 &&
        absDx >= 1.92 &&
        absDx < 3.6
      ) {
        c.nearMissed = true;
        const pan = Math.max(-1, Math.min(1, -dx / 3.2));
        onNearMiss(pan);
      }
    }
  };

  const dispose = () => {
    cabinMat.dispose();
    wheelMat.dispose();
    tailMat.dispose();
    headMat.dispose();
    trimMat.dispose();
    bodyGeo.dispose();
    cabinGeo.dispose();
    hoodGeo.dispose();
    wheelGeo.dispose();
    lightGeo.dispose();
    bumperGeo.dispose();
    for (const c of cars) {
      c.bodyMat.dispose();
    }
  };

  return {
    group,
    update,
    reset,
    dispose,
  };
}

interface BoostPadEntry {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  triggered: boolean;
}

export interface BoostPadSystem {
  group: THREE.Group;
  update: (
    dt: number,
    carX: number,
    carZ: number,
    active: boolean,
    getHeightAt: (z: number) => number,
    onHitBoostPad: () => void,
  ) => void;
  reset: (getHeightAt: (z: number) => number) => void;
  dispose: () => void;
}

export function createBoostPadSystem(maxAnisotropy: number): BoostPadSystem {
  const group = new THREE.Group();
  const texture = createBoostPadTexture(maxAnisotropy);
  const padMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const padGeo = new THREE.PlaneGeometry(3.2, 13.5);
  padGeo.rotateX(-Math.PI / 2);

  const pads: BoostPadEntry[] = [];
  for (let i = 0; i < 3; i++) {
    const lane = (i * 2 + 1) % LANE_CENTERS.length;
    const mesh = new THREE.Mesh(padGeo, padMat);
    const x = LANE_CENTERS[lane];
    const z = -(190 + i * 280);
    mesh.position.set(x, 0.08, z);
    group.add(mesh);
    pads.push({ mesh, x, z, triggered: false });
  }

  const reset = (getHeightAt: (z: number) => number) => {
    pads.forEach((p, i) => {
      const lane = (i * 2 + 1) % LANE_CENTERS.length;
      p.x = LANE_CENTERS[lane];
      p.z = -(190 + i * 280);
      p.triggered = false;
      p.mesh.position.set(p.x, getHeightAt(p.z) + 0.08, p.z);
      p.mesh.rotation.x = 0;
    });
  };

  const update = (
    dt: number,
    carX: number,
    carZ: number,
    active: boolean,
    getHeightAt: (z: number) => number,
    onHitBoostPad: () => void,
  ) => {
    group.visible = active;
    if (!active) return;

    // Scroll glowing chevrons forward smoothly
    texture.offset.y -= dt * 2.2;

    let farthestZ = carZ - 320;
    for (const p of pads) {
      if (p.z < farthestZ) farthestZ = p.z;
    }

    for (const p of pads) {
      if (p.z > carZ + 24) {
        const lane = Math.floor(Math.random() * LANE_CENTERS.length);
        p.x = LANE_CENTERS[lane];
        p.z = Math.min(farthestZ, carZ - 260) - (250 + Math.random() * 140);
        farthestZ = p.z;
        p.triggered = false;
        const y0 = getHeightAt(p.z);
        const yAhead = getHeightAt(p.z - 6);
        p.mesh.position.set(p.x, y0 + 0.08, p.z);
        p.mesh.rotation.x = Math.atan2(yAhead - y0, 6);
      }

      if (!p.triggered && Math.abs(carX - p.x) < 2.2 && Math.abs(carZ - p.z) < 7.2) {
        p.triggered = true;
        onHitBoostPad();
      }
    }
  };

  const dispose = () => {
    texture.dispose();
    padMat.dispose();
    padGeo.dispose();
  };

  return {
    group,
    update,
    reset,
    dispose,
  };
}
