import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  CameraMode,
  CAR_PAINTS,
  CarPaintOption,
  GraphicsQuality,
  HudSnapshot,
  InputState,
  PHYSICS_CONFIG,
  TimeOfDay,
  VehicleId,
} from './types';
import { CarRig, createCarRig } from './carBuilder';
import { createRoadSystem, RoadSystem } from './roadBuilder';
import { GameAudio } from './audio';
import {
  BoostPadSystem,
  CHECKPOINT_INTERVAL_M,
  CheckpointArchSystem,
  createBoostPadSystem,
  createCheckpointArchSystem,
  createStormWallSystem,
  createTrafficSystem,
  StormWallSystem,
  TrafficSystem,
} from './horizonEscape';

// Reusable math helpers outside render loop (zero per-frame GC)
const _rayOrigin = new THREE.Vector3();
const _rayDown = new THREE.Vector3(0, -1, 0);
const _camDesired = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _tempVec = new THREE.Vector3();

const STORAGE_BEST_SPEED_KEY = 'apex_straight_best_speed_v1';
const STORAGE_BEST_1K_KEY = 'apex_straight_best_1k_v1';

interface SkyTheme {
  top: number;
  mid: number;
  horizon: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
  poleLightColor: number;
  poleLightIntensity: number;
}

const SKY_THEMES: Record<TimeOfDay, SkyTheme> = {
  dusk: {
    top: 0x0f1a33,
    mid: 0x3a2e4c,
    horizon: 0xd97b43,
    fogColor: 0x5c3e45,
    fogDensity: 0.0024,
    sunColor: 0xffb36b,
    sunIntensity: 2.3,
    sunPos: [40, 26, -120],
    hemiSky: 0x6f85b8,
    hemiGround: 0x3a2c24,
    hemiIntensity: 1.05,
    rimColor: 0x7cb3ff,
    rimIntensity: 0.9,
    exposure: 1.15,
    poleLightColor: 0xffa45b,
    poleLightIntensity: 26,
  },
  day: {
    top: 0x1d5ca8,
    mid: 0x5b9bd5,
    horizon: 0xcbe2f5,
    fogColor: 0xb7d4ec,
    fogDensity: 0.0018,
    sunColor: 0xfff3dc,
    sunIntensity: 2.8,
    sunPos: [65, 95, -60],
    hemiSky: 0xb4d7f7,
    hemiGround: 0x5b5447,
    hemiIntensity: 1.15,
    rimColor: 0x99ccff,
    rimIntensity: 0.55,
    exposure: 1.08,
    poleLightColor: 0xbae6fd,
    poleLightIntensity: 12,
  },
  night: {
    top: 0x0b152a,
    mid: 0x162646,
    horizon: 0x2e456e,
    fogColor: 0x1d2b47,
    fogDensity: 0.0018,
    sunColor: 0xb6d2ff,
    sunIntensity: 1.48,
    sunPos: [-40, 58, -100],
    hemiSky: 0x5c7db8,
    hemiGround: 0x253042,
    hemiIntensity: 1.38,
    rimColor: 0x60c5ff,
    rimIntensity: 1.42,
    exposure: 1.34,
    poleLightColor: 0x38bdf8,
    poleLightIntensity: 62,
  },
};

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class HighwayRaceEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private audio = new GameAudio();

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private skyMat: THREE.ShaderMaterial;
  private skyDome: THREE.Mesh;
  private fog: THREE.FogExp2;

  private car: CarRig;
  private road: RoadSystem;
  private stormWall: StormWallSystem;
  private checkpointArch: CheckpointArchSystem;
  private traffic: TrafficSystem;
  private boostPads: BoostPadSystem;
  private poleLightLeft: THREE.PointLight;
  private poleLightRight: THREE.PointLight;
  private gltfLoader = new GLTFLoader();
  private raycaster = new THREE.Raycaster();

  // Speed streaks particle system (active at high speed / nitro)
  private streakLines: THREE.LineSegments;
  private streakPositions: Float32Array;
  private streakMeta: Float32Array; // per-line offset x, y, z, length

  // Spark particle burst for guardrail impacts & drift
  private sparkPoints: THREE.Points;
  private sparkPositions: Float32Array;
  private sparkVelocities: Float32Array;
  private sparkLives: Float32Array;
  private sparkCursor = 0;

  // Game & vehicle physics state
  private started = false;
  private timeOfDay: TimeOfDay = 'dusk';
  private cameraMode: CameraMode = 'chase';
  private speedMs = 0;
  private carX = 0;
  private carY = 0;
  private carZ = 0;
  private lateralVel = 0;
  private carYaw = 0;
  private steerAngle = 0;
  private bodyRoll = 0;
  private bodyPitch = 0;
  private roadPitch = 0;
  private driftFactor = 0;
  private nitro = 100;
  private nitroVisual = 0;
  private nitroActive = false;
  private guardrailFlash = 0;
  private cameraShake = 0;
  private distanceM = 0;
  private runTimeSec = 0;
  private bestSpeedKmh = 0;
  private best1kTimeSec: number | null = null;
  private crossed1k = false;
  private customCarName: string | null = null;
  private customRoadName: string | null = null;
  private glbError: string | null = null;
  private inputPaused = false;
  private paused = false;
  private graphicsQuality: GraphicsQuality = 'high';
  private continuousNitroSec = 0;
  private cleanDistanceM = 0;
  private runStartBestSpeed = 0;
  private beatPeakSpeed = false;

  // Outrun the Horizon state
  private stormDistanceM = 145;
  private readonly maxStormDistM = 240;
  private stormCaught = false;
  private checkpointsCleared = 0;
  private checkpointFlash = 0;
  private boostPadFlash = 0;
  private bonusTimeSec = 0;
  private nearMissCount = 0;
  private lastEventLabel: string | null = null;
  private lastEventSeq = 0;
  private eventLabelTimer = 0;

  private input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    nitro: false,
    handbrake: false,
  };
  private touchInput: Partial<InputState> = {};

  private clock = new THREE.Clock();
  private elapsedSec = 0;
  private frameId = 0;
  private isDisposed = false;
  private lastHudPush = 0;
  private contextLostHandler: (e: Event) => void;
  private contextRestoredHandler: () => void;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    initialVehicleId: VehicleId = 'apex_gt',
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();

    // Load persisted bests safely
    try {
      const savedSpeed = Number(localStorage.getItem(STORAGE_BEST_SPEED_KEY) || '0');
      if (Number.isFinite(savedSpeed)) this.bestSpeedKmh = savedSpeed;
      const saved1k = Number(localStorage.getItem(STORAGE_BEST_1K_KEY) || '0');
      if (Number.isFinite(saved1k) && saved1k > 0) this.best1kTimeSec = saved1k;
    } catch {
      // Ignore storage restrictions
    }

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = SKY_THEMES.dusk.exposure;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // WebGL context loss safety
    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.contextRestoredHandler = () => {
      this.clock.getDelta();
      this.scheduleNextFrame();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.contextRestoredHandler);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(SKY_THEMES.dusk.fogColor, SKY_THEMES.dusk.fogDensity);
    this.scene.fog = this.fog;

    // Studio environment reflections (PMREM) on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera
    this.camera = new THREE.PerspectiveCamera(PHYSICS_CONFIG.baseFov, width / height, 0.2, 1200);
    this.camera.position.set(0, 3.2, 7.6);
    this.camera.lookAt(0, 1.0, -8);

    // Sky gradient dome
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(SKY_THEMES.dusk.top) },
        uMid: { value: new THREE.Color(SKY_THEMES.dusk.mid) },
        uHorizon: { value: new THREE.Color(SKY_THEMES.dusk.horizon) },
        uSunDir: { value: new THREE.Vector3(0.28, 0.16, -0.94).normalize() },
        uSunColor: { value: new THREE.Color(SKY_THEMES.dusk.sunColor) },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uTop, smoothstep(0.24, 0.88, h));
          float sunDot = max(dot(normalize(vWorldDir), uSunDir), 0.0);
          col += uSunColor * pow(sunDot, 220.0) * 1.15;
          col += uSunColor * pow(sunDot, 14.0) * 0.28;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), this.skyMat);
    this.scene.add(this.skyDome);

    // 3-point balanced warm/cool lighting rig
    this.hemiLight = new THREE.HemisphereLight(
      SKY_THEMES.dusk.hemiSky,
      SKY_THEMES.dusk.hemiGround,
      SKY_THEMES.dusk.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(SKY_THEMES.dusk.sunColor, SKY_THEMES.dusk.sunIntensity);
    this.sunLight.position.set(...SKY_THEMES.dusk.sunPos);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const d = 24;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(SKY_THEMES.dusk.rimColor, SKY_THEMES.dusk.rimIntensity);
    this.rimLight.position.set(-20, 14, 30);
    this.scene.add(this.rimLight);

    // Dedicated raycaster restricted to ground layer (layer 1)
    this.raycaster.layers.set(PHYSICS_CONFIG.groundLayer);

    // Build road & car
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.road = createRoadSystem(maxAniso);
    this.scene.add(this.road.group);

    // Outrun the Horizon atmosphere & gameplay systems
    this.stormWall = createStormWallSystem();
    this.scene.add(this.stormWall.group);

    this.checkpointArch = createCheckpointArchSystem();
    this.checkpointArch.reset((z) => this.road.getHeightAt(z));
    this.scene.add(this.checkpointArch.group);

    this.traffic = createTrafficSystem();
    this.traffic.reset((z) => this.road.getHeightAt(z));
    this.scene.add(this.traffic.group);

    this.boostPads = createBoostPadSystem(maxAniso);
    this.boostPads.reset((z) => this.road.getHeightAt(z));
    this.scene.add(this.boostPads.group);

    // Two pooled rhythmic roadside PointLights matching biome palette
    // cast gliding streaks across the clearcoat car body & wet asphalt
    this.poleLightLeft = new THREE.PointLight(
      SKY_THEMES.dusk.poleLightColor,
      SKY_THEMES.dusk.poleLightIntensity,
      40,
      1.45,
    );
    this.poleLightRight = new THREE.PointLight(
      SKY_THEMES.dusk.poleLightColor,
      SKY_THEMES.dusk.poleLightIntensity,
      40,
      1.45,
    );
    this.scene.add(this.poleLightLeft, this.poleLightRight);

    this.car = createCarRig(CAR_PAINTS[0], initialVehicleId);
    this.audio.setVehicleProfile(initialVehicleId);
    this.carY = this.road.getHeightAt(0);
    this.car.root.position.set(this.carX, this.carY, this.carZ);
    this.scene.add(this.car.root);

    // 3D Nitro / high-speed streak lines
    const streakCount = 46;
    this.streakPositions = new Float32Array(streakCount * 6);
    this.streakMeta = new Float32Array(streakCount * 4);
    for (let i = 0; i < streakCount; i++) {
      this.respawnStreak(i, true);
    }
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.BufferAttribute(this.streakPositions, 3));
    const streakMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(this.car.getNitroColorHex()),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.streakLines = new THREE.LineSegments(streakGeo, streakMat);
    this.streakLines.frustumCulled = false;
    this.scene.add(this.streakLines);

    // Impact / drift spark burst particles
    const sparkCount = 64;
    this.sparkPositions = new Float32Array(sparkCount * 3);
    this.sparkVelocities = new Float32Array(sparkCount * 3);
    this.sparkLives = new Float32Array(sparkCount);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: 0xffc864,
      size: 0.24,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkPoints = new THREE.Points(sparkGeo, sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);

    // Pre-warm shaders once on hardware GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.attachEvents();
    this.applyLightingMode('dusk');
    this.pushHud(true);

    this.clock.getDelta();
    this.tick();
  }

  private respawnStreak(i: number, spread = false): void {
    const angle = Math.random() * Math.PI * 2;
    const radius = 3.2 + Math.random() * 8.5;
    this.streakMeta[i * 4 + 0] = Math.cos(angle) * radius;
    this.streakMeta[i * 4 + 1] = Math.max(0.5, Math.sin(angle) * radius * 0.65 + 2.4);
    this.streakMeta[i * 4 + 2] = spread ? Math.random() * 60 : 52 + Math.random() * 18;
    this.streakMeta[i * 4 + 3] = 3.2 + Math.random() * 6.5;
  }

  private emitSparks(x: number, y: number, z: number, dirX: number, count = 10): void {
    const total = this.sparkLives.length;
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor % total;
      this.sparkCursor++;
      this.sparkPositions[idx * 3 + 0] = x + (Math.random() - 0.5) * 0.4;
      this.sparkPositions[idx * 3 + 1] = y + 0.2 + Math.random() * 0.45;
      this.sparkPositions[idx * 3 + 2] = z + (Math.random() - 0.5) * 1.4;
      this.sparkVelocities[idx * 3 + 0] = dirX * (2.5 + Math.random() * 6.5);
      this.sparkVelocities[idx * 3 + 1] = 2.0 + Math.random() * 4.5;
      this.sparkVelocities[idx * 3 + 2] = this.speedMs * 0.35 + (Math.random() - 0.5) * 4;
      this.sparkLives[idx] = 0.25 + Math.random() * 0.28;
    }
  }

  private handlePointerUnlock = (): void => {
    this.audio.unlock();
  };

  private handleWindowBlur = (): void => {
    this.audio.setHornActive(false);
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.nitro = false;
    this.input.handbrake = false;
    this.input.horn = false;
    this.touchInput = {};
  };

  private attachEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('pointerdown', this.handlePointerUnlock, { passive: true });
  }

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    this.audio.unlock();

    if (this.inputPaused) {
      return;
    }

    if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = true;
    if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = true;
    if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
    if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.nitro = true;
    if (code === 'Space') this.input.handbrake = true;

    if (code === 'KeyC' && !e.repeat) {
      const next: Record<CameraMode, CameraMode> = {
        chase: 'low',
        low: 'hood',
        hood: 'chase',
      };
      this.cameraMode = next[this.cameraMode];
    }
    if (code === 'KeyR' && !e.repeat) {
      this.resetRun();
    }
    if (code === 'KeyE' && !e.repeat && this.car.getVehicleId() === 'interceptor') {
      this.audio.playSirenChirp();
    }
    if (code === 'KeyH') {
      this.input.horn = true;
      this.audio.setHornActive(true);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = false;
    if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = false;
    if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
    if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.nitro = false;
    if (code === 'Space') this.input.handbrake = false;
    if (code === 'KeyH') {
      this.input.horn = false;
      this.audio.setHornActive(Boolean(this.touchInput.horn));
    }
  };

  public setTouchControl(key: keyof InputState, active: boolean): void {
    this.audio.unlock();
    this.touchInput[key] = active;
    if (key === 'horn') {
      this.audio.setHornActive(active || Boolean(this.input.horn));
    }
  }

  public startGame(): void {
    this.audio.unlock();
    this.started = true;
    this.paused = false;
    this.audio.setMusicPaused(false);
    this.resetRun();
  }

  public returnToLobby(): void {
    this.started = false;
    this.paused = false;
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.nitro = false;
    this.input.handbrake = false;
    this.input.horn = false;
    this.touchInput = {};
    this.audio.setHornActive(false);
    this.audio.setMusicPaused(false);
    this.audio.update({
      speedKmh: 0,
      rpmRatio: 0.14,
      throttle: false,
      nitroActive: false,
      drifting: false,
      braking: false,
      active: false,
    });
    this.resetRun();
  }

  public resetRun(): void {
    this.speedMs = 0;
    this.carX = 0;
    this.carZ = 0;
    this.lateralVel = 0;
    this.carYaw = 0;
    this.steerAngle = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.roadPitch = 0;
    this.driftFactor = 0;
    this.nitro = 100;
    this.nitroVisual = 0;
    this.nitroActive = false;
    this.guardrailFlash = 0;
    this.cameraShake = 0;
    this.distanceM = 0;
    this.runTimeSec = 0;
    this.crossed1k = false;
    this.continuousNitroSec = 0;
    this.cleanDistanceM = 0;
    this.runStartBestSpeed = this.bestSpeedKmh;
    this.beatPeakSpeed = false;
    this.stormDistanceM = 145;
    this.stormCaught = false;
    this.checkpointsCleared = 0;
    this.checkpointFlash = 0;
    this.boostPadFlash = 0;
    this.bonusTimeSec = 0;
    this.nearMissCount = 0;
    this.lastEventLabel = null;
    this.eventLabelTimer = 0;
    this.road.reset();
    this.checkpointArch.reset((z) => this.road.getHeightAt(z));
    this.traffic.reset((z) => this.road.getHeightAt(z));
    this.boostPads.reset((z) => this.road.getHeightAt(z));
    this.carY = this.road.getHeightAt(0);
    this.car.root.position.set(this.carX, this.carY, this.carZ);
    this.car.bodyPivot.rotation.set(0, 0, 0);
    this.pushHud(true);
  }

  private triggerEvent(label: string): void {
    this.lastEventLabel = label;
    this.lastEventSeq++;
    this.eventLabelTimer = 1.9;
  }

  public setPaint(paint: CarPaintOption): void {
    this.car.setPaint(paint);
  }

  public setVehicle(id: VehicleId): void {
    this.car.setVehicle(id);
    this.audio.setVehicleProfile(id);
    this.customCarName = null;
    const streakMat = this.streakLines.material as THREE.LineBasicMaterial;
    streakMat.color.set(this.car.getNitroColorHex());
    this.pushHud(true);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public applyLightingMode(mode: TimeOfDay): void {
    const changed = this.timeOfDay !== mode;
    this.timeOfDay = mode;
    const theme = SKY_THEMES[mode];
    this.skyMat.uniforms.uTop.value.setHex(theme.top);
    this.skyMat.uniforms.uMid.value.setHex(theme.mid);
    this.skyMat.uniforms.uHorizon.value.setHex(theme.horizon);
    this.skyMat.uniforms.uSunColor.value.setHex(theme.sunColor);
    this.skyMat.uniforms.uSunDir.value.set(...theme.sunPos).normalize();
    this.fog.color.setHex(theme.fogColor);
    this.fog.density = theme.fogDensity;
    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity;
    this.sunLight.color.setHex(theme.sunColor);
    this.sunLight.intensity = theme.sunIntensity;
    this.rimLight.color.setHex(theme.rimColor);
    this.rimLight.intensity = theme.rimIntensity;
    this.poleLightLeft.color.setHex(theme.poleLightColor);
    this.poleLightRight.color.setHex(theme.poleLightColor);
    this.poleLightLeft.intensity = theme.poleLightIntensity;
    this.poleLightRight.intensity = theme.poleLightIntensity;
    this.renderer.toneMappingExposure = theme.exposure;

    this.car.setLightingMode(mode);
    this.road.setLightingMode(mode);
    this.stormWall.setLightingMode(mode);
    if (changed) {
      this.audio.playZoneTransition();
    }
  }

  public playMissionCompleteSfx(): void {
    this.audio.unlock();
    this.audio.playMissionComplete();
  }

  public playSirenChirp(): void {
    this.audio.unlock();
    this.audio.playSirenChirp();
  }

  public playNearMissSfx(pan = 0): void {
    this.audio.unlock();
    this.audio.playNearMiss(pan);
  }

  public playCrashImpactSfx(intensity = 0.85): void {
    this.audio.unlock();
    this.audio.playCrashImpact(intensity);
  }

  public playPickupChimeSfx(): void {
    this.audio.unlock();
    this.audio.playPickupChime();
  }

  public setMuted(muted: boolean): void {
    this.audio.unlock();
    this.audio.setMuted(muted);
  }

  public setMasterVolume(volume: number): void {
    this.audio.setVolume(volume);
  }

  public setSfxVolume(volume: number): void {
    this.audio.setSfxVolume(volume);
  }

  public setMusicVolume(volume: number): void {
    this.audio.setMusicVolume(volume);
  }

  public setMusicSource(source: import('./types').MusicSource): void {
    this.audio.setMusicSource(source);
  }

  public async importCustomMusic(file: File): Promise<string> {
    return this.audio.importCustomMusic(file);
  }

  public clearCustomMusic(): void {
    this.audio.clearCustomMusic();
  }

  public getCustomMusicName(): string | null {
    return this.audio.getCustomMusicName();
  }

  public setInputPaused(paused: boolean): void {
    this.inputPaused = paused;
    if (paused) {
      this.input.forward = false;
      this.input.backward = false;
      this.input.left = false;
      this.input.right = false;
      this.input.nitro = false;
      this.input.handbrake = false;
      this.input.horn = false;
      this.touchInput = {};
      this.audio.setHornActive(false);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.audio.setMusicPaused(paused);
    if (paused) {
      this.audio.setHornActive(false);
      this.audio.update({
        speedKmh: 0,
        rpmRatio: 0.14,
        throttle: false,
        nitroActive: false,
        drifting: false,
        braking: false,
        active: false,
      });
    } else {
      this.clock.getDelta();
    }
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const baseDpr = window.devicePixelRatio || 1;
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      return;
    }

    if (quality === 'low') {
      this.renderer.setPixelRatio(Math.min(baseDpr, 1));
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(baseDpr, 1.35));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
    } else {
      this.renderer.setPixelRatio(Math.min(baseDpr, 2));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.handleResize();
    void this.graphicsQuality;
  }

  public async loadCustomCarGLB(file: File): Promise<void> {
    this.glbError = null;
    const url = URL.createObjectURL(file);
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      this.car.setCustomModel(gltf.scene);
      this.customCarName = file.name;
      this.pushHud(true);
    } catch {
      this.glbError = 'Could not load car GLB file. Verify it is a valid .glb model.';
      this.pushHud(true);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  public clearCustomCarGLB(): void {
    this.car.setCustomModel(null);
    this.customCarName = null;
    this.glbError = null;
    this.pushHud(true);
  }

  public async loadCustomRoadGLB(file: File): Promise<void> {
    this.glbError = null;
    const url = URL.createObjectURL(file);
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      this.road.setCustomRoad(gltf.scene);
      this.customRoadName = file.name;
      this.resetRun();
      this.pushHud(true);
    } catch {
      this.glbError = 'Could not load road GLB file. Verify it is a valid .glb model.';
      this.pushHud(true);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  public clearCustomRoadGLB(): void {
    this.road.setCustomRoad(null);
    this.customRoadName = null;
    this.glbError = null;
    this.resetRun();
    this.pushHud(true);
  }

  private getEffectiveInput(): InputState {
    if (this.inputPaused) {
      return {
        forward: false,
        backward: false,
        left: false,
        right: false,
        nitro: false,
        handbrake: false,
      };
    }
    return {
      forward: this.input.forward || Boolean(this.touchInput.forward),
      backward: this.input.backward || Boolean(this.touchInput.backward),
      left: this.input.left || Boolean(this.touchInput.left),
      right: this.input.right || Boolean(this.touchInput.right),
      nitro: this.input.nitro || Boolean(this.touchInput.nitro),
      handbrake: this.input.handbrake || Boolean(this.touchInput.handbrake),
    };
  }

  private computeGearAndRpm(speedKmh: number): { gear: number; rpmRatio: number } {
    if (speedKmh <= 1) return { gear: 1, rpmRatio: 0.14 };
    const thresholds = [0, 48, 92, 138, 186, 232, 276, 360];
    let gear = 1;
    for (let g = 1; g < thresholds.length; g++) {
      if (speedKmh >= thresholds[g - 1]) gear = g;
    }
    const low = thresholds[gear - 1];
    const high = thresholds[gear];
    const t = THREE.MathUtils.clamp((speedKmh - low) / Math.max(1, high - low), 0, 1);
    const rpmRatio = gear === 1 ? 0.18 + t * 0.8 : 0.42 + t * 0.56;
    return { gear, rpmRatio };
  }

  private updatePhysics(dt: number): void {
    const inp = this.getEffectiveInput();
    const speedKmh = Math.abs(this.speedMs) * 3.6;

    // Nitro boost logic
    const wantsNitro =
      this.started && !this.stormCaught && inp.nitro && this.nitro > 1 && (inp.forward || this.speedMs > 5);
    this.nitroActive = wantsNitro;

    if (wantsNitro) {
      this.nitro = Math.max(0, this.nitro - PHYSICS_CONFIG.nitroDrainRate * dt);
    } else {
      const regen = inp.handbrake && speedKmh > 40
        ? PHYSICS_CONFIG.nitroDriftBonusRegen
        : PHYSICS_CONFIG.nitroRegenRate;
      this.nitro = Math.min(100, this.nitro + regen * dt);
    }

    const maxSpeedMs = (this.nitroActive ? PHYSICS_CONFIG.nitroMaxSpeedKmh : PHYSICS_CONFIG.maxSpeedKmh) / 3.6;
    const revMaxMs = PHYSICS_CONFIG.reverseMaxKmh / 3.6;

    let longAccel = 0;

    if (this.started && !this.stormCaught) {
      if (inp.forward || this.nitroActive) {
        // Progressive arcade torque curve (strong launch, smooth top-end sweep to 300 km/h)
        const speedRatio = THREE.MathUtils.clamp(this.speedMs / maxSpeedMs, 0, 1);
        const torqueFalloff = 1 - 0.58 * Math.pow(speedRatio, 1.35);
        longAccel = PHYSICS_CONFIG.baseAccel * torqueFalloff;
        if (this.nitroActive) {
          longAccel += PHYSICS_CONFIG.nitroAccelBonus * (1 - 0.35 * speedRatio);
        }
        this.speedMs += longAccel * dt;
      } else if (inp.backward) {
        if (this.speedMs > 0.5) {
          longAccel = -PHYSICS_CONFIG.brakeDecel;
          this.speedMs = Math.max(0, this.speedMs + longAccel * dt);
        } else {
          longAccel = -14;
          this.speedMs = Math.max(-revMaxMs, this.speedMs + longAccel * dt);
        }
      } else {
        // Natural aerodynamic coast decay
        const drag = PHYSICS_CONFIG.coastDecel + this.speedMs * 0.08;
        if (this.speedMs > 0) {
          this.speedMs = Math.max(0, this.speedMs - drag * dt);
        } else if (this.speedMs < 0) {
          this.speedMs = Math.min(0, this.speedMs + drag * dt);
        }
      }

      if (inp.handbrake && this.speedMs > 0) {
        this.speedMs = Math.max(0, this.speedMs - PHYSICS_CONFIG.handbrakeDecel * dt);
      }

      if (this.speedMs > maxSpeedMs) {
        this.speedMs = THREE.MathUtils.damp(this.speedMs, maxSpeedMs, 4.5, dt);
      }
    } else if (this.stormCaught) {
      this.speedMs = Math.max(0, this.speedMs - 28 * dt);
    }

    // Steering with speed-sensitive dampening for high-speed stability on a straight highway
    const steerInput = (inp.left ? -1 : 0) + (inp.right ? 1 : 0);
    const speedNorm = THREE.MathUtils.clamp(speedKmh / 300, 0, 1);
    const maxSteerAngle = THREE.MathUtils.lerp(0.42, 0.14, Math.pow(speedNorm, 0.7));
    const targetWheelSteer = -steerInput * maxSteerAngle;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetWheelSteer, 11, dt);

    const drifting = this.started && inp.handbrake && speedKmh > 35 && Math.abs(steerInput) > 0;
    const targetDrift = drifting ? steerInput : 0;
    this.driftFactor = THREE.MathUtils.damp(this.driftFactor, targetDrift, 6, dt);

    const lateralResponsiveness = THREE.MathUtils.lerp(14.5, 9.2, speedNorm) * (inp.handbrake ? 1.38 : 1.0);
    const forwardMoveFactor = THREE.MathUtils.clamp(Math.abs(this.speedMs) / 8, 0, 1);
    const dirSign = this.speedMs >= -0.05 ? 1 : -1;
    const targetLatVel = steerInput * lateralResponsiveness * forwardMoveFactor * dirSign;
    this.lateralVel = THREE.MathUtils.damp(this.lateralVel, targetLatVel, drifting ? 4.2 : 9.5, dt);

    // Advance car position
    this.carX += this.lateralVel * dt;
    this.carZ -= this.speedMs * dt;

    // Update rolling road segments around car Z
    this.road.update(this.carZ);

    // Soft guardrail corridor bounce collisions
    const maxOffset = Math.max(2.5, this.road.corridorHalfWidth - PHYSICS_CONFIG.carHalfWidth);
    if (this.carX > maxOffset) {
      this.carX = maxOffset;
      const impact = Math.abs(this.lateralVel);
      if (impact > 1.2) {
        this.lateralVel = -impact * 0.42;
        this.speedMs *= 0.94;
        this.guardrailFlash = Math.min(1, 0.45 + impact * 0.05);
        this.cameraShake = Math.min(0.42, 0.14 + impact * 0.02);
        this.cleanDistanceM = 0;
        this.audio.playGuardrailBump(impact / 12);
        this.emitSparks(this.carX + PHYSICS_CONFIG.carHalfWidth, this.carY + 0.45, this.carZ, -1, 14);
      } else {
        this.lateralVel = 0;
      }
    } else if (this.carX < -maxOffset) {
      this.carX = -maxOffset;
      const impact = Math.abs(this.lateralVel);
      if (impact > 1.2) {
        this.lateralVel = impact * 0.42;
        this.speedMs *= 0.94;
        this.guardrailFlash = Math.min(1, 0.45 + impact * 0.05);
        this.cameraShake = Math.min(0.42, 0.14 + impact * 0.02);
        this.cleanDistanceM = 0;
        this.audio.playGuardrailBump(impact / 12);
        this.emitSparks(this.carX - PHYSICS_CONFIG.carHalfWidth, this.carY + 0.45, this.carZ, 1, 14);
      } else {
        this.lateralVel = 0;
      }
    }

    // Subtle visual yaw slip when steering or handbrake drifting
    const targetYaw = -steerInput * THREE.MathUtils.lerp(0.11, 0.04, speedNorm) * forwardMoveFactor - this.driftFactor * 0.18;
    this.carYaw = THREE.MathUtils.damp(this.carYaw, targetYaw, 8.5, dt);

    // Downward Raycast ground height detection + smooth exponential Y lerp
    _rayOrigin.set(this.carX, this.carY + 12, this.carZ);
    this.raycaster.set(_rayOrigin, _rayDown);
    const hits = this.raycaster.intersectObjects(this.road.groundObjects, false);

    let targetGroundY = this.road.getHeightAt(this.carZ);
    let targetSlopePitch = 0;

    if (hits.length > 0) {
      targetGroundY = hits[0].point.y;
      if (hits[0].face) {
        // Sample normal slope along Z axis for smooth crest/dip pitching
        const n = hits[0].face.normal;
        targetSlopePitch = Math.atan2(n.z, Math.max(0.01, n.y)) * -0.85;
      }
    }

    this.carY = THREE.MathUtils.damp(this.carY, targetGroundY, 16, dt);
    this.roadPitch = THREE.MathUtils.damp(this.roadPitch, targetSlopePitch, 9, dt);

    // Suspension body tilt when steering (roll) and braking/accelerating (pitch)
    const braking = this.started && (inp.backward || inp.handbrake) && this.speedMs > 1.2;
    const targetRoll = -steerInput * (0.042 + 0.032 * forwardMoveFactor) - this.driftFactor * 0.035;
    const targetPitch = braking
      ? -0.052
      : (this.nitroActive ? 0.042 : inp.forward ? 0.022 : 0);

    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 9.5, dt);
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 8.5, dt);

    // Apply transforms to car rig
    this.car.root.position.set(this.carX, this.carY, this.carZ);
    this.car.root.rotation.set(0, this.carYaw, 0);
    this.car.bodyPivot.rotation.set(this.roadPitch + this.bodyPitch, 0, this.bodyRoll);

    // Spin wheels & steer front knuckles
    const wheelSpinDelta = (this.speedMs / PHYSICS_CONFIG.wheelRadius) * dt;
    this.car.updateWheels(wheelSpinDelta, this.steerAngle);
    this.car.setBraking(braking, inp.handbrake ? 1.3 : 1.0);

    // Smooth nitro flame & effects
    this.nitroVisual = THREE.MathUtils.damp(this.nitroVisual, this.nitroActive ? 1 : 0, 12, dt);
    this.car.updateNitro(this.nitroVisual, this.elapsedSec);
    this.car.updateSpecialEffects(this.elapsedSec, this.steerAngle);

    // Subtle drift sparks under rear tires
    if (drifting && Math.random() < 0.45) {
      this.emitSparks(this.carX - 0.8, this.carY + 0.08, this.carZ + 1.3, 0.3, 2);
      this.emitSparks(this.carX + 0.8, this.carY + 0.08, this.carZ + 1.3, -0.3, 2);
    }

    // Distance & run timer tracking
    if (this.started && !this.stormCaught) {
      if (this.speedMs > 0) {
        const deltaDist = this.speedMs * dt;
        this.distanceM += deltaDist;
        this.cleanDistanceM += deltaDist;
      }
      if (this.distanceM > 0.2) {
        this.runTimeSec += dt;

        // Escalating storm chase speed (fair and exhilarating: encourages boosting & weaving)
        const stormBaseSpeedMs = Math.min(68, 43 + this.checkpointsCleared * 2.4);
        const relStormDelta = (this.speedMs - stormBaseSpeedMs) * dt;
        this.stormDistanceM = Math.min(this.maxStormDistM, this.stormDistanceM + relStormDelta);
        if (this.stormDistanceM <= 0) {
          this.stormDistanceM = 0;
          this.stormCaught = true;
          this.audio.playCrashImpact(0.9);
          this.cameraShake = 0.55;
        }
      }
      if (this.nitroActive) {
        this.continuousNitroSec += dt;
      } else if (this.speedMs < 2) {
        this.continuousNitroSec = 0;
      }
      if (!this.crossed1k && this.distanceM >= 1000) {
        this.crossed1k = true;
        if (this.best1kTimeSec === null || this.runTimeSec < this.best1kTimeSec) {
          this.best1kTimeSec = this.runTimeSec;
          try {
            localStorage.setItem(STORAGE_BEST_1K_KEY, String(this.best1kTimeSec));
          } catch {
            // ignore
          }
        }
      }
      const roundedKmh = Math.round(this.speedMs * 3.6);
      if (roundedKmh > this.runStartBestSpeed && roundedKmh >= 50) {
        this.beatPeakSpeed = true;
      }
      if (roundedKmh > this.bestSpeedKmh) {
        this.bestSpeedKmh = roundedKmh;
        try {
          localStorage.setItem(STORAGE_BEST_SPEED_KEY, String(this.bestSpeedKmh));
        } catch {
          // ignore
        }
      }
    }

    // Update 1,500m Checkpoint Arch, Traffic weaving, and Boost Pads
    const activeRun = this.started && !this.stormCaught;
    this.checkpointArch.update(
      this.elapsedSec,
      this.carZ,
      this.distanceM,
      (z) => this.road.getHeightAt(z),
      (idx) => {
        this.checkpointsCleared = idx;
        this.nitro = Math.min(100, this.nitro + 35);
        this.bonusTimeSec += 15;
        this.stormDistanceM = Math.min(this.maxStormDistM, this.stormDistanceM + 65);
        this.checkpointFlash = 1.0;
        this.audio.playZoneTransition();
        this.triggerEvent(`Checkpoint ${idx} · +15s · Nitro`);
      },
    );

    this.traffic.update(
      dt,
      this.carX,
      this.carY,
      this.carZ,
      this.speedMs,
      activeRun,
      (z) => this.road.getHeightAt(z),
      (pan) => {
        this.nearMissCount++;
        this.nitro = Math.min(100, this.nitro + 10);
        this.stormDistanceM = Math.min(this.maxStormDistM, this.stormDistanceM + 18);
        this.audio.playNearMiss(pan);
        this.triggerEvent('Near Miss · Storm Pushed Back');
      },
      (dirX, intensity, hitX, hitY, hitZ) => {
        this.speedMs = Math.max(8, this.speedMs * 0.72);
        this.lateralVel = dirX * 10.5;
        this.stormDistanceM = Math.max(0, this.stormDistanceM - 34);
        this.guardrailFlash = Math.min(1, 0.75 + intensity * 0.25);
        this.cameraShake = Math.min(0.55, 0.24 + intensity * 0.22);
        this.cleanDistanceM = 0;
        this.audio.playCrashImpact(intensity);
        this.emitSparks(hitX, hitY, hitZ, dirX, 18);
        this.triggerEvent('Traffic Hit · Storm Closing');
      },
    );

    this.boostPads.update(
      dt,
      this.carX,
      this.carZ,
      activeRun,
      (z) => this.road.getHeightAt(z),
      () => {
        this.nitro = Math.min(100, this.nitro + 32);
        this.stormDistanceM = Math.min(this.maxStormDistM, this.stormDistanceM + 30);
        this.boostPadFlash = 1.0;
        this.audio.playPickupChime();
        this.triggerEvent('Boost Pad · Nitro +32%');
      },
    );

    // Decay visual flashes & camera shake
    this.guardrailFlash = Math.max(0, this.guardrailFlash - dt * 2.8);
    this.checkpointFlash = Math.max(0, this.checkpointFlash - dt * 1.45);
    this.boostPadFlash = Math.max(0, this.boostPadFlash - dt * 2.6);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.6);
    if (this.eventLabelTimer > 0) {
      this.eventLabelTimer -= dt;
      if (this.eventLabelTimer <= 0) {
        this.lastEventLabel = null;
      }
    }

    // Leapfrog rhythmic roadside light poles across the car body for clearcoat streaks
    const poleSpacing = 40;
    const nearestPoleZ = Math.round(this.carZ / poleSpacing) * poleSpacing;
    const pyL = this.road.getHeightAt(nearestPoleZ);
    const nextPoleZ = nearestPoleZ - poleSpacing * 0.5;
    const pyR = this.road.getHeightAt(nextPoleZ);
    this.poleLightLeft.position.set(-7.6, pyL + 5.2, nearestPoleZ);
    this.poleLightRight.position.set(7.6, pyR + 5.2, nextPoleZ);

    // Update chasing neon/dust storm wall
    const closeRatio = THREE.MathUtils.clamp(1 - this.stormDistanceM / 145, 0, 1);
    this.stormWall.update(
      dt,
      this.elapsedSec,
      this.carX,
      this.carY,
      this.carZ,
      this.stormDistanceM,
      closeRatio,
      this.started,
    );

    // Update sky dome & directional shadow frustum to follow car
    this.skyDome.position.set(this.carX, this.carY, this.carZ);
    const theme = SKY_THEMES[this.timeOfDay];
    this.sunLight.position.set(
      this.carX + theme.sunPos[0],
      this.carY + theme.sunPos[1],
      this.carZ + theme.sunPos[2],
    );
    this.sunLight.target.position.set(this.carX, this.carY, this.carZ - 12);
    this.sunLight.target.updateMatrixWorld();

    // Update Web Audio engine synthesis
    const { rpmRatio } = this.computeGearAndRpm(speedKmh);
    this.audio.update({
      speedKmh,
      rpmRatio,
      throttle: inp.forward,
      nitroActive: this.nitroActive,
      drifting,
      braking,
      active: this.started,
    });
  }

  private updateCamera(dt: number): void {
    const speedKmh = Math.abs(this.speedMs) * 3.6;
    const speedRatio = THREE.MathUtils.clamp(speedKmh / PHYSICS_CONFIG.maxSpeedKmh, 0, 1);

    if (!this.started) {
      // Graceful low hero showcase orbit around rear-3/4 of GT car
      const angle = Math.sin(this.elapsedSec * 0.24) * 0.62 + 0.52;
      const dist = 6.9;
      _camDesired.set(
        this.carX + Math.sin(angle) * dist,
        this.carY + 1.85 + Math.sin(this.elapsedSec * 0.4) * 0.14,
        this.carZ + Math.cos(angle) * dist,
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-4 * dt));
      _camLookTarget.set(this.carX, this.carY + 0.82, this.carZ - 0.6);
      this.camera.lookAt(_camLookTarget);
      const targetFov = 54;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // Dynamic FOV: smoothly widens from 60° to 85° at high speeds / Nitro!
    const targetFov = THREE.MathUtils.lerp(
      PHYSICS_CONFIG.baseFov,
      PHYSICS_CONFIG.maxFov,
      THREE.MathUtils.clamp(speedRatio * 0.88 + this.nitroVisual * 0.34, 0, 1),
    );
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6.2, dt);
    this.camera.updateProjectionMatrix();

    // Shake amount from impacts + faint high-speed/nitro vibration
    const vib = (this.nitroVisual * 0.045 + Math.pow(speedRatio, 2.2) * 0.018) + this.cameraShake * 0.18;
    const shakeX = (Math.random() - 0.5) * vib;
    const shakeY = (Math.random() - 0.5) * vib * 0.7;

    if (this.cameraMode === 'hood') {
      _camDesired.set(this.carX + shakeX * 0.5, this.carY + 1.18 + shakeY * 0.5, this.carZ - 0.85);
      _camLookTarget.set(this.carX + this.lateralVel * 0.25, this.carY + 1.05, this.carZ - 38);
      this.camera.position.copy(_camDesired);
      this.camera.lookAt(_camLookTarget);
      this.camera.rotation.z = THREE.MathUtils.damp(this.camera.rotation.z, this.bodyRoll * 0.35, 8, dt);
      return;
    }

    const isLow = this.cameraMode === 'low';
    const followDist = (isLow ? 5.65 : 7.35) + this.nitroVisual * 0.75 + speedRatio * 0.45;
    const followHeight = isLow ? 1.85 : 2.9;

    _camDesired.set(
      this.carX + this.lateralVel * -0.055 + shakeX,
      this.carY + followHeight + shakeY,
      this.carZ + followDist,
    );

    const dampLambda = isLow ? 11 : 8.5;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesired.x, dampLambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesired.y, dampLambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesired.z, 15, dt);

    _camLookTarget.set(
      this.carX + this.carYaw * -4.5,
      this.carY + (isLow ? 0.92 : 1.08),
      this.carZ - 14,
    );
    this.camera.lookAt(_camLookTarget);
    // Subtle dynamic camera tilt into corners
    this.camera.rotation.z = THREE.MathUtils.damp(this.camera.rotation.z, this.bodyRoll * 0.45, 7, dt);
  }

  private updateEffects(dt: number): void {
    // 3D Nitro / high-speed streak lines
    const speedKmh = Math.abs(this.speedMs) * 3.6;
    const streakIntensity = this.started
      ? Math.max(this.nitroVisual * 0.72, THREE.MathUtils.clamp((speedKmh - 210) / 140, 0, 0.34))
      : 0;
    const streakMat = this.streakLines.material as THREE.LineBasicMaterial;
    streakMat.opacity = streakIntensity;

    if (streakIntensity > 0.01) {
      const count = this.streakLivesCount();
      const streakSpeed = Math.max(40, this.speedMs * 1.45);
      for (let i = 0; i < count; i++) {
        this.streakMeta[i * 4 + 2] -= streakSpeed * dt;
        if (this.streakMeta[i * 4 + 2] < -10) {
          this.respawnStreak(i, false);
        }
        const ox = this.streakMeta[i * 4 + 0];
        const oy = this.streakMeta[i * 4 + 1];
        const oz = this.streakMeta[i * 4 + 2];
        const len = this.streakMeta[i * 4 + 3] * (0.7 + this.nitroVisual * 0.8);

        this.streakPositions[i * 6 + 0] = this.carX + ox;
        this.streakPositions[i * 6 + 1] = this.carY + oy;
        this.streakPositions[i * 6 + 2] = this.carZ - oz;
        this.streakPositions[i * 6 + 3] = this.carX + ox;
        this.streakPositions[i * 6 + 4] = this.carY + oy;
        this.streakPositions[i * 6 + 5] = this.carZ - oz + len;
      }
      this.streakLines.geometry.attributes.position.needsUpdate = true;
    }

    // Spark particles
    const totalSparks = this.sparkLives.length;
    let anyAlive = false;
    for (let i = 0; i < totalSparks; i++) {
      if (this.sparkLives[i] > 0) {
        anyAlive = true;
        this.sparkLives[i] -= dt;
        if (this.sparkLives[i] <= 0) {
          this.sparkPositions[i * 3 + 1] = -999;
        } else {
          this.sparkVelocities[i * 3 + 1] -= 14 * dt;
          this.sparkPositions[i * 3 + 0] += this.sparkVelocities[i * 3 + 0] * dt;
          this.sparkPositions[i * 3 + 1] += this.sparkVelocities[i * 3 + 1] * dt;
          this.sparkPositions[i * 3 + 2] += this.sparkVelocities[i * 3 + 2] * dt;
        }
      }
    }
    if (anyAlive) {
      this.sparkPoints.geometry.attributes.position.needsUpdate = true;
    }

    void _tempVec;
  }

  private streakLivesCount(): number {
    return this.streakMeta.length / 4;
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 50) return; // ~20Hz crisp React updates
    this.lastHudPush = now;

    const speedKmh = Math.round(Math.abs(this.speedMs) * 3.6);
    const { gear, rpmRatio } = this.computeGearAndRpm(speedKmh);
    const inp = this.getEffectiveInput();

    const nextCheckpointTarget = (this.checkpointsCleared + 1) * CHECKPOINT_INTERVAL_M;
    const nextCheckpointM = Math.max(0, Math.round(nextCheckpointTarget - this.distanceM));
    const stormCloseRatio = THREE.MathUtils.clamp(1 - this.stormDistanceM / 145, 0, 1);

    this.onHudUpdate({
      speedKmh,
      gear,
      rpmRatio,
      nitro: Math.round(this.nitro),
      nitroActive: this.nitroActive,
      braking: this.started && (inp.backward || inp.handbrake) && this.speedMs > 1.2,
      drifting: this.started && inp.handbrake && speedKmh > 35 && (inp.left || inp.right),
      distanceM: Math.round(this.distanceM),
      runTimeSec: this.runTimeSec,
      bestSpeedKmh: this.bestSpeedKmh,
      best1kTimeSec: this.best1kTimeSec,
      started: this.started,
      guardrailFlash: this.guardrailFlash,
      customCarName: this.customCarName,
      customRoadName: this.customRoadName,
      glbError: this.glbError,
      continuousNitroSec: this.continuousNitroSec,
      cleanDistanceM: Math.round(this.cleanDistanceM),
      beatPeakSpeed: this.beatPeakSpeed,
      stormDistanceM: Math.round(this.stormDistanceM),
      stormCloseRatio,
      stormCaught: this.stormCaught,
      nextCheckpointM,
      checkpointsCleared: this.checkpointsCleared,
      checkpointFlash: this.checkpointFlash,
      boostPadFlash: this.boostPadFlash,
      bonusTimeSec: this.bonusTimeSec,
      nearMissCount: this.nearMissCount,
      lastEventLabel: this.lastEventLabel,
      lastEventSeq: this.lastEventSeq,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.isDisposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.isDisposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  }

  private tick = (): void => {
    if (this.isDisposed) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05); // clamp dt for physics stability

    if (!this.paused) {
      this.elapsedSec += dt;
      this.updatePhysics(dt);
      this.updateCamera(dt);
      this.updateEffects(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.pushHud(false);
    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.isDisposed = true;
    this.stopLoop();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('pointerdown', this.handlePointerUnlock);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.contextRestoredHandler);

    this.audio.dispose();
    this.car.dispose();
    this.road.dispose();
    this.stormWall.dispose();
    this.checkpointArch.dispose();
    this.traffic.dispose();
    this.boostPads.dispose();
    this.skyDome.geometry.dispose();
    this.skyMat.dispose();
    this.streakLines.geometry.dispose();
    (this.streakLines.material as THREE.Material).dispose();
    this.sparkPoints.geometry.dispose();
    (this.sparkPoints.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
