import * as THREE from 'three';
import {
  CarPaintOption,
  PHYSICS_CONFIG,
  VEHICLE_SPECS,
  VehicleId,
} from './types';
import {
  createContactShadowTexture,
  createFlameTexture,
  createHeadlightPoolTexture,
  createMetallicFlakeMap,
} from './textures';
import {
  buildVehicleModel,
  BuiltVehicleModel,
  SharedCarMaterials,
} from './carModels';

export interface CarRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  brakeGlowSprites: THREE.Mesh[];
  brakePointLight: THREE.PointLight;
  headlightPool: THREE.Mesh;
  nitroFlames: THREE.Group[];
  nitroLight: THREE.PointLight;
  contactShadow: THREE.Mesh;
  customModelContainer: THREE.Group;
  proceduralBody: THREE.Group;
  getVehicleId: () => VehicleId;
  getNitroColorHex: () => string;
  setVehicle: (id: VehicleId) => void;
  setPaint: (paint: CarPaintOption) => void;
  setBraking: (active: boolean, intensity?: number) => void;
  updateNitro: (amount: number, timeSec: number) => void;
  updateWheels: (spinDeltaRad: number, steerAngleRad: number) => void;
  updateSpecialEffects: (timeSec: number, steerAngleRad: number) => void;
  setLightingMode: (mode: 'dusk' | 'day' | 'night') => void;
  setCustomModel: (model: THREE.Group | null) => void;
  dispose: () => void;
}

interface NitroFlameMats {
  outerMat: THREE.MeshBasicMaterial;
  innerMat: THREE.MeshBasicMaterial;
  ribbonMat: THREE.MeshBasicMaterial;
}

function buildNitroFlameGroup(
  flameTex: THREE.CanvasTexture,
): { group: THREE.Group; mats: NitroFlameMats } {
  const group = new THREE.Group();

  const outerGeo = new THREE.ConeGeometry(0.115, 1.35, 12, 1, true);
  outerGeo.translate(0, -0.675, 0);
  outerGeo.rotateX(-Math.PI / 2);

  const outerMat = new THREE.MeshBasicMaterial({
    map: flameTex,
    color: 0x2596ff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(outerGeo, outerMat));

  const innerGeo = new THREE.ConeGeometry(0.068, 0.78, 10, 1, true);
  innerGeo.translate(0, -0.39, 0);
  innerGeo.rotateX(-Math.PI / 2);

  const innerMat = new THREE.MeshBasicMaterial({
    map: flameTex,
    color: 0xdff6ff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(innerGeo, innerMat));

  const ribbonGeo = new THREE.PlaneGeometry(0.24, 1.25);
  ribbonGeo.translate(0, -0.625, 0);
  ribbonGeo.rotateX(-Math.PI / 2);
  const ribbonMat = new THREE.MeshBasicMaterial({
    map: flameTex,
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ribbonV = new THREE.Mesh(ribbonGeo, ribbonMat);
  const ribbonH = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonH.rotation.z = Math.PI / 2;
  group.add(ribbonV, ribbonH);

  group.scale.set(0.001, 0.001, 0.001);
  group.visible = false;
  return { group, mats: { outerMat, innerMat, ribbonMat } };
}

export function createCarRig(
  initialPaint: CarPaintOption,
  initialVehicleId: VehicleId = 'apex_gt',
): CarRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const proceduralBody = new THREE.Group();
  const customModelContainer = new THREE.Group();
  bodyPivot.add(proceduralBody);
  bodyPivot.add(customModelContainer);

  const contactShadowTex = createContactShadowTexture();
  const headlightPoolTex = createHeadlightPoolTexture();
  const flameTex = createFlameTexture();
  const flakeBumpMap = createMetallicFlakeMap(4);

  // Contact shadow grounding plane beneath vehicle
  const shadowGeo = new THREE.PlaneGeometry(2.85, 5.9);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.025;
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  // Additive headlight road pool (cast forward along -Z)
  const poolGeo = new THREE.PlaneGeometry(6.8, 22);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: headlightPoolTex,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const headlightPool = new THREE.Mesh(poolGeo, poolMat);
  headlightPool.position.set(0, 0.045, -13.1);
  headlightPool.renderOrder = 2;
  root.add(headlightPool);

  // Shared clearcoat metallic-flake PBR materials
  const shared: SharedCarMaterials = {
    bodyPaintMat: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialPaint.hex),
      metalness: Math.max(0.75, initialPaint.metalness),
      roughness: Math.min(0.22, initialPaint.roughness),
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      bumpMap: flakeBumpMap,
      bumpScale: 0.004,
      envMapIntensity: 1.48,
    }),
    accentMat: new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialPaint.accentHex),
      metalness: 0.45,
      roughness: 0.42,
    }),
    carbonMat: new THREE.MeshStandardMaterial({
      color: 0x171a20,
      metalness: 0.3,
      roughness: 0.48,
    }),
    glassMat: new THREE.MeshPhysicalMaterial({
      color: 0x0b1018,
      metalness: 0.15,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.6,
    }),
    chromeMat: new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.14,
    }),
    exhaustMat: new THREE.MeshStandardMaterial({
      color: 0x8ea2be,
      metalness: 0.92,
      roughness: 0.24,
    }),
    tireMat: new THREE.MeshStandardMaterial({
      color: 0x191b20,
      metalness: 0.04,
      roughness: 0.88,
    }),
    rimMat: new THREE.MeshStandardMaterial({
      color: 0xc8d0da,
      metalness: 0.9,
      roughness: 0.22,
    }),
    innerRimMat: new THREE.MeshStandardMaterial({
      color: 0x1c2028,
      metalness: 0.72,
      roughness: 0.42,
    }),
    rotorMat: new THREE.MeshStandardMaterial({
      color: 0x6f7680,
      metalness: 0.86,
      roughness: 0.36,
    }),
    caliperMat: new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      metalness: 0.35,
      roughness: 0.32,
    }),
    headlightMat: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe6f2ff,
      emissiveIntensity: 3.2,
      roughness: 0.1,
      metalness: 0.1,
    }),
    brakeLightMat: new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 1.65,
      roughness: 0.15,
      metalness: 0.1,
    }),
    brakeGlowMat: new THREE.MeshBasicMaterial({
      color: 0xff1e1e,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    flakeBumpMap,
  };

  // Dual nitro exhaust flames + point light
  const nitroFlames: THREE.Group[] = [];
  const nitroMatsList: NitroFlameMats[] = [];
  for (let i = 0; i < 2; i++) {
    const built = buildNitroFlameGroup(flameTex);
    bodyPivot.add(built.group);
    nitroFlames.push(built.group);
    nitroMatsList.push(built.mats);
  }

  const nitroLight = new THREE.PointLight(0x2da8ff, 0, 12, 1.8);
  nitroLight.position.set(0, 0.45, 3.05);
  bodyPivot.add(nitroLight);

  // Dual rear brake glow sprites + spill light
  const brakeGlowSprites: THREE.Mesh[] = [];
  const glowGeo = new THREE.PlaneGeometry(0.68, 0.28);
  for (let i = 0; i < 2; i++) {
    const glow = new THREE.Mesh(glowGeo, shared.brakeGlowMat);
    bodyPivot.add(glow);
    brakeGlowSprites.push(glow);
  }

  const brakePointLight = new THREE.PointLight(0xff1e1e, 1.1, 6.5, 2);
  brakePointLight.position.set(0, 0.62, 2.7);
  bodyPivot.add(brakePointLight);

  // Cache of built procedural vehicles so switching is instant and zero-hitch
  const vehicleCache = new Map<VehicleId, BuiltVehicleModel>();
  let currentVehicleId: VehicleId = initialVehicleId;
  let activeModel: BuiltVehicleModel | null = null;
  let currentLightingMode: 'dusk' | 'day' | 'night' = 'dusk';

  let customWheelSpinNodes: THREE.Object3D[] = [];
  let customFrontSteerNodes: THREE.Object3D[] = [];
  let usingCustom = false;

  const applyNitroPalette = (specId: VehicleId) => {
    const spec = VEHICLE_SPECS.find((s) => s.id === specId) ?? VEHICLE_SPECS[0];
    for (const mats of nitroMatsList) {
      mats.outerMat.color.set(spec.nitroOuterHex);
      mats.innerMat.color.set(spec.nitroCoreHex);
      mats.ribbonMat.color.set(spec.nitroRibbonHex);
    }
    nitroLight.color.set(spec.nitroOuterHex);
  };

  const setVehicle = (id: VehicleId) => {
    currentVehicleId = id;
    if (!vehicleCache.has(id)) {
      vehicleCache.set(id, buildVehicleModel(id, shared));
    }

    // Remove previous procedural model
    while (proceduralBody.children.length > 0) {
      proceduralBody.remove(proceduralBody.children[0]);
    }

    const built = vehicleCache.get(id)!;
    activeModel = built;
    proceduralBody.add(built.group);
    proceduralBody.position.y = 0;
    proceduralBody.visible = true;
    usingCustom = false;

    // Clear custom GLB model when choosing a garage vehicle
    while (customModelContainer.children.length > 0) {
      customModelContainer.remove(customModelContainer.children[0]);
    }

    // Reposition exhaust flames & brake glows accurately for this vehicle
    built.exhaustPositions.forEach((pos, idx) => {
      if (nitroFlames[idx]) {
        nitroFlames[idx].position.set(pos[0], pos[1], pos[2]);
      }
    });
    built.brakeGlowPositions.forEach((pos, idx) => {
      if (brakeGlowSprites[idx]) {
        brakeGlowSprites[idx].position.set(pos[0], pos[1], pos[2]);
      }
    });

    applyNitroPalette(id);
    setLightingMode(currentLightingMode);
  };

  const setPaint = (paint: CarPaintOption) => {
    shared.bodyPaintMat.color.set(paint.hex);
    shared.bodyPaintMat.metalness = Math.max(0.7, paint.metalness);
    shared.bodyPaintMat.roughness = Math.min(0.24, paint.roughness);
    shared.bodyPaintMat.clearcoat = 1.0;
    shared.accentMat.color.set(paint.accentHex);
  };

  const setBraking = (active: boolean, intensity = 1) => {
    shared.brakeLightMat.emissiveIntensity = active ? 5.2 + intensity * 2.2 : 1.65;
    shared.brakeGlowMat.opacity = active ? 0.68 : 0.22;
    const scale = active ? 1.35 : 0.85;
    for (const s of brakeGlowSprites) {
      s.scale.set(scale, scale, 1);
    }
    brakePointLight.intensity = active ? 4.2 : 0.9;
  };

  const updateNitro = (amount: number, timeSec: number) => {
    if (amount <= 0.01) {
      for (const f of nitroFlames) {
        f.visible = false;
      }
      nitroLight.intensity = 0;
      return;
    }

    const flickerA = 0.88 + Math.sin(timeSec * 62) * 0.14;
    const flickerB = 0.9 + Math.cos(timeSec * 49 + 1.3) * 0.15;
    nitroFlames.forEach((f, idx) => {
      f.visible = true;
      const flk = idx === 0 ? flickerA : flickerB;
      const s = 0.72 + amount * 0.58;
      f.scale.set(s * 0.95, s * 0.95, s * flk * (1.05 + amount * 0.65));
    });
    nitroLight.intensity = (3.8 + amount * 5.2) * flickerA;
  };

  const updateWheels = (spinDeltaRad: number, steerAngleRad: number) => {
    if (usingCustom) {
      for (const w of customWheelSpinNodes) w.rotation.x -= spinDeltaRad;
      for (const s of customFrontSteerNodes) s.rotation.y = steerAngleRad;
      return;
    }
    if (!activeModel || activeModel.isHover) return;

    for (const w of activeModel.wheelSpinNodes) {
      w.rotation.x -= spinDeltaRad;
    }
    for (const s of activeModel.frontSteerPivots) {
      s.rotation.y = steerAngleRad;
    }
  };

  const updateSpecialEffects = (timeSec: number, steerAngleRad: number) => {
    if (usingCustom || !activeModel) {
      proceduralBody.position.y = 0;
      return;
    }

    // Interceptor: alternating red/blue police roof lightbar flash
    if (
      activeModel.lightbarRedMat &&
      activeModel.lightbarBlueMat &&
      activeModel.lightbarRedLight &&
      activeModel.lightbarBlueLight
    ) {
      const cycle = (timeSec * 6.5) % 2;
      const redPulse = cycle < 1 ? (Math.sin(cycle * Math.PI * 4) > 0 ? 1 : 0.12) : 0.08;
      const bluePulse = cycle >= 1 ? (Math.sin((cycle - 1) * Math.PI * 4) > 0 ? 1 : 0.12) : 0.08;

      activeModel.lightbarRedMat.emissiveIntensity = 0.4 + redPulse * 5.2;
      activeModel.lightbarBlueMat.emissiveIntensity = 0.4 + bluePulse * 5.2;
      activeModel.lightbarRedLight.intensity = redPulse * 4.2;
      activeModel.lightbarBlueLight.intensity = bluePulse * 4.2;
    }

    // Cyber Blade: smooth hover bob & vectored thruster pod tilt
    if (activeModel.isHover) {
      proceduralBody.position.y = 0.12 + Math.sin(timeSec * 3.6) * 0.045;
      for (let i = 0; i < activeModel.hoverPods.length; i++) {
        const pod = activeModel.hoverPods[i];
        pod.rotation.z = steerAngleRad * 0.42;
        pod.rotation.x = Math.sin(timeSec * 4.2 + i) * 0.04;
      }
      if (activeModel.hoverUnderGlowLight) {
        activeModel.hoverUnderGlowLight.intensity = 2.8 + Math.sin(timeSec * 5.5) * 0.55;
      }
    } else {
      proceduralBody.position.y = 0;
    }
  };

  const setLightingMode = (mode: 'dusk' | 'day' | 'night') => {
    currentLightingMode = mode;
    if (mode === 'day') {
      shared.headlightMat.emissiveIntensity = 1.1;
      poolMat.opacity = 0.08;
      shadowMat.opacity = 0.68;
    } else if (mode === 'night') {
      shared.headlightMat.emissiveIntensity = 4.6;
      poolMat.opacity = 0.88;
      shadowMat.opacity = 0.82;
    } else {
      shared.headlightMat.emissiveIntensity = 3.2;
      poolMat.opacity = 0.55;
      shadowMat.opacity = 0.72;
    }
  };

  const setCustomModel = (model: THREE.Group | null) => {
    while (customModelContainer.children.length > 0) {
      customModelContainer.remove(customModelContainer.children[0]);
    }
    customWheelSpinNodes = [];
    customFrontSteerNodes = [];

    if (!model) {
      usingCustom = false;
      proceduralBody.visible = true;
      setVehicle(currentVehicleId);
      return;
    }

    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    if (size.x > size.z * 1.15) {
      model.rotation.y = Math.PI / 2;
      model.updateMatrixWorld(true);
    }

    const alignedBox = new THREE.Box3().setFromObject(model);
    const alignedSize = alignedBox.getSize(new THREE.Vector3());
    const targetLen = PHYSICS_CONFIG.carLength;
    const currentLen = Math.max(0.01, alignedSize.z);
    const scale = targetLen / currentLen;
    model.scale.setScalar(scale);
    model.updateMatrixWorld(true);

    const finalBox = new THREE.Box3().setFromObject(model);
    const center = finalBox.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= finalBox.min.y;

    model.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      const lower = child.name.toLowerCase();
      if (lower.includes('wheel') || lower.includes('tire') || lower.includes('tyre')) {
        customWheelSpinNodes.push(child);
        if (lower.includes('front') || lower.includes('fl') || lower.includes('fr') || lower.includes('_f')) {
          customFrontSteerNodes.push(child);
        }
      }
    });

    customModelContainer.add(model);
    proceduralBody.visible = false;
    proceduralBody.position.y = 0;
    usingCustom = true;

    const rearZ = alignedSize.z * scale * 0.52;
    for (const f of nitroFlames) {
      f.position.z = rearZ;
      f.position.y = 0.34;
    }
  };

  // Initialize selected vehicle right away
  setVehicle(initialVehicleId);

  const dispose = () => {
    contactShadowTex.dispose();
    headlightPoolTex.dispose();
    flameTex.dispose();
    flakeBumpMap.dispose();
    glowGeo.dispose();

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();

    const cleanTree = (obj: THREE.Object3D) => {
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
            mesh.geometry.dispose();
            disposedGeos.add(mesh.geometry);
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m && !disposedMats.has(m)) {
              m.dispose();
              disposedMats.add(m);
            }
          }
        }
      });
    };

    cleanTree(root);
    vehicleCache.forEach((v) => cleanTree(v.group));
  };

  return {
    root,
    bodyPivot,
    brakeGlowSprites,
    brakePointLight,
    headlightPool,
    nitroFlames,
    nitroLight,
    contactShadow,
    customModelContainer,
    proceduralBody,
    getVehicleId: () => currentVehicleId,
    getNitroColorHex: () =>
      (VEHICLE_SPECS.find((s) => s.id === currentVehicleId) ?? VEHICLE_SPECS[0]).nitroOuterHex,
    setVehicle,
    setPaint,
    setBraking,
    updateNitro,
    updateWheels,
    updateSpecialEffects,
    setLightingMode,
    setCustomModel,
    dispose,
  };
}
