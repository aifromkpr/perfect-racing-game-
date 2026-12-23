import * as THREE from 'three';
import { PHYSICS_CONFIG, TimeOfDay } from './types';
import {
  createDistanceSignTexture,
  createLampConeTexture,
  createLampPoolTexture,
  createRoadTextures,
  createTerrainTexture,
} from './textures';

export interface RoadSystem {
  group: THREE.Group;
  groundObjects: THREE.Object3D[];
  corridorHalfWidth: number;
  getHeightAt: (z: number) => number;
  update: (carZ: number) => void;
  setLightingMode: (mode: TimeOfDay) => void;
  setCustomRoad: (model: THREE.Group | null) => { corridorHalfWidth: number };
  reset: () => void;
  dispose: () => void;
}

const SEGMENT_LENGTH = 120;
const SEGMENT_COUNT = 6;
const ROAD_WIDTH = 16.4;
const TERRAIN_WIDTH = 140;

/**
 * Smooth rolling straight highway elevation so the downward raycaster
 * genuinely tracks changing elevation smoothly without any seams or jumps.
 */
export function sampleRoadElevation(z: number): number {
  return (
    Math.sin(z * 0.0082) * 3.4 +
    Math.sin(z * 0.021 + 0.8) * 1.15
  );
}

interface SegmentRecord {
  group: THREE.Group;
  baseIndex: number;
  groundMesh: THREE.Mesh;
  terrainMesh: THREE.Mesh;
  signMaterial?: THREE.MeshStandardMaterial;
  signTexture?: THREE.CanvasTexture;
}

function buildDeformedRibbonGeometry(
  width: number,
  length: number,
  widthSegs: number,
  lengthSegs: number,
  zOffset: number,
  crossProfileFn?: (u: number) => number,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, length, widthSegs, lengthSegs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const localZ = pos.getZ(i);
    const worldZ = zOffset + localZ;
    let y = sampleRoadElevation(worldZ);
    if (crossProfileFn) {
      y += crossProfileFn(x);
    }
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createRoadSystem(maxAnisotropy: number): RoadSystem {
  const group = new THREE.Group();
  const proceduralRoot = new THREE.Group();
  const customRoot = new THREE.Group();
  group.add(proceduralRoot, customRoot);

  const roadTextures = createRoadTextures(maxAnisotropy);
  const terrainTex = createTerrainTexture(maxAnisotropy);
  const lampPoolTex = createLampPoolTexture();
  const lampConeTex = createLampConeTexture();

  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTextures.map,
    roughnessMap: roadTextures.roughnessMap,
    bumpMap: roadTextures.bumpMap,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: roadTextures.emissiveMap,
    emissiveIntensity: 0.9,
    bumpScale: 0.032,
    roughness: 0.5,
    metalness: 0.34,
    envMapIntensity: 1.65,
  });

  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainTex,
    roughness: 0.95,
    metalness: 0.02,
    color: new THREE.Color(0xffffff),
  });

  const railMetalMat = new THREE.MeshStandardMaterial({
    color: 0xc8d2de,
    emissive: 0x1e293b,
    emissiveIntensity: 0.28,
    metalness: 0.72,
    roughness: 0.32,
  });

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    metalness: 0.62,
    roughness: 0.44,
  });

  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfff1d6,
    emissive: 0xffb347,
    emissiveIntensity: 3.4,
    roughness: 0.18,
  });

  const lampPoolMat = new THREE.MeshBasicMaterial({
    map: lampPoolTex,
    color: 0xffbe76,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const lampConeMat = new THREE.MeshBasicMaterial({
    map: lampConeTex,
    color: 0xffbe76,
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const reflectorAmberMat = new THREE.MeshStandardMaterial({
    color: 0xffb733,
    emissive: 0xff9f1a,
    emissiveIntensity: 2.0,
    roughness: 0.28,
  });

  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    emissive: 0x182230,
    emissiveIntensity: 0.22,
    metalness: 0.68,
    roughness: 0.38,
  });

  const archGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffa45b,
    transparent: true,
    opacity: 0.94,
  });

  const gantryTrimMat = new THREE.MeshBasicMaterial({
    color: 0xfdba74,
    transparent: true,
    opacity: 0.72,
  });

  const poleFinMat = new THREE.MeshBasicMaterial({
    color: 0xffb36b,
    transparent: true,
    opacity: 0.88,
  });

  const pineTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x3c2c20,
    roughness: 0.95,
    metalness: 0.02,
  });

  const pineFoliageMat = new THREE.MeshStandardMaterial({
    color: 0x1f3626,
    roughness: 0.88,
    metalness: 0.02,
  });

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x56524e,
    roughness: 0.92,
    metalness: 0.04,
  });

  const mountainMat = new THREE.MeshStandardMaterial({
    color: 0x2b3648,
    roughness: 0.94,
    metalness: 0.05,
  });

  // Shared geometries for instancing & props
  const postGeo = new THREE.BoxGeometry(0.14, 0.85, 0.14);
  const reflectorGeo = new THREE.BoxGeometry(0.08, 0.12, 0.26);
  const lampPoleGeo = new THREE.CylinderGeometry(0.09, 0.14, 8.2, 8);
  const lampArmGeo = new THREE.BoxGeometry(2.5, 0.11, 0.11);
  const lampBulbGeo = new THREE.BoxGeometry(0.86, 0.14, 0.36);
  const lampFinGeo = new THREE.BoxGeometry(0.08, 2.2, 0.12);
  const lampPoolGeo = new THREE.PlaneGeometry(14.5, 19.5);
  lampPoolGeo.rotateX(-Math.PI / 2);
  const lampConeGeo = new THREE.ConeGeometry(4.2, 7.8, 12, 1, true);
  lampConeGeo.translate(0, -3.9, 0);
  const speedArchLegGeo = new THREE.BoxGeometry(0.42, 8.8, 0.55);
  const speedArchBeamGeo = new THREE.BoxGeometry(ROAD_WIDTH + 3.4, 0.48, 0.68);
  const speedArchStripVGeo = new THREE.BoxGeometry(0.14, 8.2, 0.16);
  const speedArchStripHGeo = new THREE.BoxGeometry(ROAD_WIDTH + 1.8, 0.16, 0.18);
  const gantryLegGeo = new THREE.BoxGeometry(0.45, 7.6, 0.45);
  const gantryBeamGeo = new THREE.BoxGeometry(ROAD_WIDTH + 2.4, 0.55, 0.65);
  const gantryTrimVGeo = new THREE.BoxGeometry(0.1, 7.3, 0.12);
  const gantryTrimHGeo = new THREE.BoxGeometry(ROAD_WIDTH + 2.0, 0.11, 0.14);
  const gantrySignGeo = new THREE.PlaneGeometry(5.6, 1.75);
  const pineGeo = new THREE.ConeGeometry(1.9, 6.2, 7);
  pineGeo.translate(0, 3.1, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 1.8, 6);
  trunkGeo.translate(0, 0.9, 0);
  const rockGeo = new THREE.DodecahedronGeometry(1.6, 0);
  const peakGeo = new THREE.ConeGeometry(34, 42, 6);
  peakGeo.translate(0, 21, 0);

  const segments: SegmentRecord[] = [];
  const groundObjects: THREE.Object3D[] = [];
  let usingCustomRoad = false;
  let customRoadClones: THREE.Group[] = [];
  let customTileLength = SEGMENT_LENGTH;
  let corridorHalfWidth: number = PHYSICS_CONFIG.baseCorridorHalfWidth;

  const railOffsetX = ROAD_WIDTH * 0.5 - 0.15;

  const buildSegmentContent = (segIndex: number): SegmentRecord => {
    const segGroup = new THREE.Group();
    const zCenter = -segIndex * SEGMENT_LENGTH;

    // 1. Deformed road asphalt mesh (layer 1 for fast raycasting)
    const roadGeo = buildDeformedRibbonGeometry(ROAD_WIDTH, SEGMENT_LENGTH, 8, 24, zCenter);
    const groundMesh = new THREE.Mesh(roadGeo, roadMat);
    groundMesh.position.z = zCenter;
    groundMesh.receiveShadow = true;
    groundMesh.layers.enable(PHYSICS_CONFIG.groundLayer);
    segGroup.add(groundMesh);

    // 2. Surrounding flanking embankments extending seamlessly beyond corridor
    const terrainGeo = buildDeformedRibbonGeometry(
      TERRAIN_WIDTH,
      SEGMENT_LENGTH,
      18,
      20,
      zCenter,
      (x) => {
        const distFromRoad = Math.abs(x) - ROAD_WIDTH * 0.5 - 0.4;
        if (distFromRoad <= 0) return -0.35;
        return Math.min(18, Math.pow(distFromRoad * 0.085, 1.48) * 3.8) - 0.28 + Math.sin(x * 0.19) * 0.45;
      },
    );
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.position.z = zCenter;
    terrainMesh.receiveShadow = true;
    segGroup.add(terrainMesh);

    // 3. Guardrail posts + W-beams + delineators following road elevation
    const postCountPerSide = 12;
    const postsMesh = new THREE.InstancedMesh(postGeo, poleMat, postCountPerSide * 2);
    const reflectorsMesh = new THREE.InstancedMesh(reflectorGeo, reflectorAmberMat, postCountPerSide * 2);
    const dummy = new THREE.Object3D();
    let pIdx = 0;

    for (const side of [-1, 1]) {
      const rx = side * railOffsetX;
      // Continuous sculpted rail bar sampled along segments
      const railGeo = new THREE.BoxGeometry(0.16, 0.28, SEGMENT_LENGTH, 1, 1, 20);
      const rPos = railGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rPos.count; i++) {
        const wz = zCenter + rPos.getZ(i);
        rPos.setY(i, rPos.getY(i) + sampleRoadElevation(wz) + 0.62);
      }
      railGeo.computeVertexNormals();
      const railMesh = new THREE.Mesh(railGeo, railMetalMat);
      railMesh.position.set(rx, 0, zCenter);
      railMesh.receiveShadow = true;
      railMesh.castShadow = true;
      segGroup.add(railMesh);

      for (let i = 0; i < postCountPerSide; i++) {
        const wz = zCenter - SEGMENT_LENGTH * 0.5 + (i + 0.5) * (SEGMENT_LENGTH / postCountPerSide);
        const wy = sampleRoadElevation(wz);
        dummy.position.set(rx + side * 0.12, wy + 0.42, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postsMesh.setMatrixAt(pIdx, dummy.matrix);

        dummy.position.set(rx - side * 0.08, wy + 0.62, wz);
        dummy.updateMatrix();
        reflectorsMesh.setMatrixAt(pIdx, dummy.matrix);
        pIdx++;
      }
    }
    postsMesh.computeBoundingSphere();
    reflectorsMesh.computeBoundingSphere();
    segGroup.add(postsMesh, reflectorsMesh);

    // 4. Instanced highway streetlamps (every 40m per side) with fixture heads, light cones & road light pools
    const lampsPerSide = 3;
    const totalLamps = lampsPerSide * 2;
    const instPoles = new THREE.InstancedMesh(lampPoleGeo, poleMat, totalLamps);
    const instArms = new THREE.InstancedMesh(lampArmGeo, poleMat, totalLamps);
    const instHeads = new THREE.InstancedMesh(lampBulbGeo, lampHeadMat, totalLamps);
    const instFins = new THREE.InstancedMesh(lampFinGeo, poleFinMat, totalLamps);
    const instCones = new THREE.InstancedMesh(lampConeGeo, lampConeMat, totalLamps);
    const instPools = new THREE.InstancedMesh(lampPoolGeo, lampPoolMat, totalLamps);
    let lampIdx = 0;

    for (const side of [-1, 1]) {
      for (let k = 0; k < lampsPerSide; k++) {
        const wz = zCenter - SEGMENT_LENGTH * 0.5 + 20 + k * 40;
        const wy = sampleRoadElevation(wz);
        const wyAhead = sampleRoadElevation(wz - 4);
        const slopeX = Math.atan2(wyAhead - wy, 4);
        const poleX = side * (railOffsetX + 0.65);
        const headX = poleX - side * 2.15;

        dummy.position.set(poleX, wy + 4.1, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        instPoles.setMatrixAt(lampIdx, dummy.matrix);

        dummy.position.set(poleX - side * 1.2, wy + 8.15, wz);
        dummy.updateMatrix();
        instArms.setMatrixAt(lampIdx, dummy.matrix);

        dummy.position.set(headX, wy + 8.0, wz);
        dummy.updateMatrix();
        instHeads.setMatrixAt(lampIdx, dummy.matrix);

        dummy.position.set(poleX - side * 0.14, wy + 4.4, wz);
        dummy.updateMatrix();
        instFins.setMatrixAt(lampIdx, dummy.matrix);

        // Downward light cone slightly angled toward road center
        dummy.position.set(headX, wy + 7.92, wz);
        dummy.rotation.set(0, 0, side * 0.18);
        dummy.updateMatrix();
        instCones.setMatrixAt(lampIdx, dummy.matrix);

        // Soft glowing pool on the wet asphalt surface under each fixture
        dummy.position.set(headX - side * 1.45, wy + 0.055, wz);
        dummy.rotation.set(slopeX, 0, 0);
        dummy.updateMatrix();
        instPools.setMatrixAt(lampIdx, dummy.matrix);

        lampIdx++;
      }
    }
    instPoles.computeBoundingSphere();
    instArms.computeBoundingSphere();
    instHeads.computeBoundingSphere();
    instFins.computeBoundingSphere();
    instCones.computeBoundingSphere();
    instPools.computeBoundingSphere();
    segGroup.add(instPoles, instArms, instHeads, instFins, instCones, instPools);

    // 4b. Overhead glowing speed arch every ~120 m (offset cleanly from distance gantry)
    {
      const az = zCenter + (segIndex % 2 === 1 ? -46 : 0);
      const ay = sampleRoadElevation(az);
      const archGroup = new THREE.Group();
      archGroup.position.set(0, ay, az);

      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(speedArchLegGeo, trussMat);
        leg.position.set(side * (railOffsetX + 1.15), 4.1, 0);
        leg.rotation.z = side * 0.12;
        archGroup.add(leg);

        const stripV = new THREE.Mesh(speedArchStripVGeo, archGlowMat);
        stripV.position.set(side * (railOffsetX + 0.72), 4.1, 0.24);
        stripV.rotation.z = side * 0.12;
        archGroup.add(stripV);
      }

      const beam = new THREE.Mesh(speedArchBeamGeo, trussMat);
      beam.position.set(0, 8.35, 0);
      archGroup.add(beam);

      const stripH = new THREE.Mesh(speedArchStripHGeo, archGlowMat);
      stripH.position.set(0, 8.08, 0.28);
      archGroup.add(stripH);

      const stripHBack = new THREE.Mesh(speedArchStripHGeo, archGlowMat);
      stripHBack.position.set(0, 8.08, -0.28);
      archGroup.add(stripHBack);

      segGroup.add(archGroup);
    }

    // 5. Overhead highway gantry truss & emissive green distance sign every 2nd segment (240m)
    let signMaterial: THREE.MeshStandardMaterial | undefined;
    let signTexture: THREE.CanvasTexture | undefined;
    if (segIndex % 2 === 1) {
      const gz = zCenter;
      const gy = sampleRoadElevation(gz);
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(gantryLegGeo, trussMat);
        leg.position.set(side * (railOffsetX + 0.85), gy + 3.8, gz);
        leg.castShadow = true;
        segGroup.add(leg);

        const trimV = new THREE.Mesh(gantryTrimVGeo, gantryTrimMat);
        trimV.position.set(side * (railOffsetX + 0.58), gy + 3.8, gz + 0.24);
        segGroup.add(trimV);
      }
      const beam = new THREE.Mesh(gantryBeamGeo, trussMat);
      beam.position.set(0, gy + 7.45, gz);
      beam.castShadow = true;
      segGroup.add(beam);

      const trimBottom = new THREE.Mesh(gantryTrimHGeo, gantryTrimMat);
      trimBottom.position.set(0, gy + 7.12, gz + 0.34);
      segGroup.add(trimBottom);

      const distM = Math.max(0, segIndex * SEGMENT_LENGTH);
      signTexture = createDistanceSignTexture(`${distM} m`);
      signMaterial = new THREE.MeshStandardMaterial({
        map: signTexture,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signTexture,
        emissiveIntensity: 0.55,
        roughness: 0.4,
        metalness: 0.15,
      });
      const sign = new THREE.Mesh(gantrySignGeo, signMaterial);
      sign.position.set(0, gy + 7.55, gz + 0.38);
      segGroup.add(sign);
    }

    // 6. Instanced roadside pines & boulders with organic variation
    const treeCount = 16;
    const pines = new THREE.InstancedMesh(pineGeo, pineFoliageMat, treeCount);
    const trunks = new THREE.InstancedMesh(trunkGeo, pineTrunkMat, treeCount);
    const tint = new THREE.Color();

    let seed = (segIndex + 11) * 7919;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = ROAD_WIDTH * 0.5 + 4.5 + rand() * 30;
      const tx = side * dist;
      const tz = zCenter + (rand() - 0.5) * SEGMENT_LENGTH;
      const ty = sampleRoadElevation(tz) + Math.min(18, Math.pow((dist - ROAD_WIDTH * 0.5 - 0.4) * 0.085, 1.48) * 3.8) - 0.35;
      const s = 0.8 + rand() * 0.65;

      dummy.position.set(tx, ty, tz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, ty + 1.4 * s, tz);
      dummy.scale.set(s * 0.95, s * (1.0 + rand() * 0.2), s * 0.95);
      dummy.updateMatrix();
      pines.setMatrixAt(i, dummy.matrix);

      tint.setHSL(0.32 + (rand() - 0.5) * 0.05, 0.28, 0.22 + rand() * 0.1);
      pines.setColorAt(i, tint);
    }
    pines.computeBoundingSphere();
    trunks.computeBoundingSphere();
    if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
    segGroup.add(trunks, pines);

    // Distant sculpted mountain ridges flanking horizon
    const rockCount = 8;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    for (let i = 0; i < rockCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const rx = side * (ROAD_WIDTH * 0.5 + 3.5 + rand() * 20);
      const rz = zCenter + (rand() - 0.5) * SEGMENT_LENGTH;
      const ry = sampleRoadElevation(rz) + 0.4;
      const s = 0.7 + rand() * 1.1;
      dummy.position.set(rx, ry, rz);
      dummy.rotation.set(rand(), rand(), rand());
      dummy.scale.set(s * 1.3, s * 0.8, s);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.computeBoundingSphere();
    segGroup.add(rocks);

    const peaks = new THREE.InstancedMesh(peakGeo, mountainMat, 4);
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const px = side * (86 + rand() * 44);
      const pz = zCenter + (rand() - 0.5) * SEGMENT_LENGTH;
      const py = sampleRoadElevation(pz) - 4;
      const sx = 1.1 + rand() * 1.2;
      const sy = 0.9 + rand() * 1.3;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
    }
    peaks.computeBoundingSphere();
    segGroup.add(peaks);

    proceduralRoot.add(segGroup);
    return {
      group: segGroup,
      baseIndex: segIndex,
      groundMesh,
      terrainMesh,
      signMaterial,
      signTexture,
    };
  };

  const rebuildProceduralSegments = () => {
    while (proceduralRoot.children.length > 0) {
      proceduralRoot.remove(proceduralRoot.children[0]);
    }
    segments.length = 0;
    groundObjects.length = 0;

    for (let i = -1; i < SEGMENT_COUNT - 1; i++) {
      const seg = buildSegmentContent(i);
      segments.push(seg);
      groundObjects.push(seg.groundMesh);
    }
  };

  rebuildProceduralSegments();

  const update = (carZ: number) => {
    if (usingCustomRoad && customRoadClones.length > 0) {
      // Loop custom GLB road tiles ahead of player
      const currentTile = Math.floor(-carZ / customTileLength);
      customRoadClones.forEach((tile, idx) => {
        const targetTileIndex = currentTile + idx - 1;
        tile.position.z = -targetTileIndex * customTileLength;
      });
      return;
    }

    const activeSegIndex = Math.floor(-carZ / SEGMENT_LENGTH);
    for (const seg of segments) {
      const behindLimit = activeSegIndex - 1;
      if (seg.baseIndex < behindLimit) {
        // Advance segment to far front horizon
        let maxIdx = seg.baseIndex;
        for (const other of segments) {
          if (other.baseIndex > maxIdx) maxIdx = other.baseIndex;
        }
        const nextIdx = maxIdx + 1;
        seg.baseIndex = nextIdx;
        seg.group.position.z = 0;
        const deltaZ = -nextIdx * SEGMENT_LENGTH;

        // Re-align heights smoothly by swapping position on flat-offset delta or regenerating road vertices
        seg.group.position.set(0, 0, 0);
        // Replace old segment cleanly in place for seamless rolling elevation continuity
        proceduralRoot.remove(seg.group);
        const oldIdx = groundObjects.indexOf(seg.groundMesh);
        if (oldIdx >= 0) groundObjects.splice(oldIdx, 1);
        seg.signTexture?.dispose();
        seg.signMaterial?.dispose();
        seg.groundMesh.geometry.dispose();
        seg.terrainMesh.geometry.dispose();

        const fresh = buildSegmentContent(nextIdx);
        seg.group = fresh.group;
        seg.groundMesh = fresh.groundMesh;
        seg.terrainMesh = fresh.terrainMesh;
        seg.signMaterial = fresh.signMaterial;
        seg.signTexture = fresh.signTexture;
        groundObjects.push(fresh.groundMesh);

        void deltaZ;
      }
    }
  };

  const getHeightAt = (z: number): number => {
    if (usingCustomRoad) {
      return 0;
    }
    return sampleRoadElevation(z);
  };

  const setLightingMode = (mode: TimeOfDay) => {
    const signEmissive = mode === 'night' ? 0.9 : mode === 'day' ? 0.18 : 0.58;
    for (const seg of segments) {
      if (seg.signMaterial) {
        seg.signMaterial.emissiveIntensity = signEmissive;
      }
    }

    if (mode === 'day') {
      lampHeadMat.emissiveIntensity = 0.65;
      lampHeadMat.color.setHex(0xe0f2fe);
      lampHeadMat.emissive.setHex(0x7dd3fc);
      lampPoolMat.opacity = 0.08;
      lampPoolMat.color.setHex(0xe0f2fe);
      lampConeMat.opacity = 0.04;
      lampConeMat.color.setHex(0xbae6fd);
      reflectorAmberMat.emissiveIntensity = 0.75;
      archGlowMat.color.setHex(0x38bdf8);
      archGlowMat.opacity = 0.78;
      gantryTrimMat.color.setHex(0x7dd3fc);
      gantryTrimMat.opacity = 0.52;
      poleFinMat.color.setHex(0x7dd3fc);
      poleFinMat.opacity = 0.7;
      railMetalMat.color.setHex(0xcbd5e1);
      railMetalMat.emissive.setHex(0x000000);
      railMetalMat.emissiveIntensity = 0;
      roadMat.roughness = 0.58;
      roadMat.metalness = 0.24;
      roadMat.emissiveIntensity = 0.45;
      roadMat.envMapIntensity = 1.25;
      terrainMat.color.setHex(0xffffff);
      mountainMat.color.setHex(0x4b5c70);
    } else if (mode === 'night') {
      lampHeadMat.emissiveIntensity = 5.2;
      lampHeadMat.color.setHex(0xe0f2fe);
      lampHeadMat.emissive.setHex(0x38bdf8);
      lampPoolMat.opacity = 0.62;
      lampPoolMat.color.setHex(0x7dd3fc);
      lampConeMat.opacity = 0.28;
      lampConeMat.color.setHex(0x38bdf8);
      reflectorAmberMat.emissiveIntensity = 3.2;
      archGlowMat.color.setHex(0x22d3ee);
      archGlowMat.opacity = 0.96;
      gantryTrimMat.color.setHex(0x38bdf8);
      gantryTrimMat.opacity = 0.88;
      poleFinMat.color.setHex(0x06b6d4);
      poleFinMat.opacity = 0.95;
      railMetalMat.color.setHex(0xd8e2ec);
      railMetalMat.emissive.setHex(0x1e3a5f);
      railMetalMat.emissiveIntensity = 0.46;
      roadMat.roughness = 0.4;
      roadMat.metalness = 0.4;
      roadMat.emissiveIntensity = 1.32;
      roadMat.envMapIntensity = 2.05;
      terrainMat.color.setHex(0xb8cbe0);
      mountainMat.color.setHex(0x223047);
    } else {
      lampHeadMat.emissiveIntensity = 3.2;
      lampHeadMat.color.setHex(0xffe4b5);
      lampHeadMat.emissive.setHex(0xff9f43);
      lampPoolMat.opacity = 0.42;
      lampPoolMat.color.setHex(0xffbe76);
      lampConeMat.opacity = 0.18;
      lampConeMat.color.setHex(0xffb36b);
      reflectorAmberMat.emissiveIntensity = 2.1;
      archGlowMat.color.setHex(0xfb923c);
      archGlowMat.opacity = 0.94;
      gantryTrimMat.color.setHex(0xfdba74);
      gantryTrimMat.opacity = 0.72;
      poleFinMat.color.setHex(0xffb36b);
      poleFinMat.opacity = 0.88;
      railMetalMat.color.setHex(0xc8d2de);
      railMetalMat.emissive.setHex(0x1e293b);
      railMetalMat.emissiveIntensity = 0.24;
      roadMat.roughness = 0.48;
      roadMat.metalness = 0.34;
      roadMat.emissiveIntensity = 0.92;
      roadMat.envMapIntensity = 1.65;
      terrainMat.color.setHex(0xe8dfd5);
      mountainMat.color.setHex(0x2d3445);
    }
  };

  const setCustomRoad = (model: THREE.Group | null): { corridorHalfWidth: number } => {
    while (customRoot.children.length > 0) {
      customRoot.remove(customRoot.children[0]);
    }
    customRoadClones = [];

    if (!model) {
      usingCustomRoad = false;
      proceduralRoot.visible = true;
      corridorHalfWidth = PHYSICS_CONFIG.baseCorridorHalfWidth;
      groundObjects.length = 0;
      for (const s of segments) {
        groundObjects.push(s.groundMesh);
      }
      return { corridorHalfWidth };
    }

    // Orient longest horizontal axis along Z (straight road direction)
    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    if (rawSize.x > rawSize.z) {
      model.rotation.y = Math.PI / 2;
      model.updateMatrixWorld(true);
    }

    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;

    // Ensure reasonable scale (if tiny map under 20 units long, scale up)
    let tileLen = Math.max(10, size.z);
    if (size.x < 4 && size.z < 20) {
      const s = 120 / Math.max(1, size.z);
      model.scale.multiplyScalar(s);
      model.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(model);
      const scaledSize = scaledBox.getSize(new THREE.Vector3());
      tileLen = scaledSize.z;
      corridorHalfWidth = Math.max(5.5, Math.min(20, scaledSize.x * 0.42));
    } else {
      corridorHalfWidth = Math.max(5.5, Math.min(22, size.x * 0.42));
    }

    customTileLength = tileLen;
    model.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.layers.enable(PHYSICS_CONFIG.groundLayer);
      }
    });

    proceduralRoot.visible = false;
    usingCustomRoad = true;
    groundObjects.length = 0;

    // Place 4 tiled copies seamlessly so the road never ends
    for (let i = 0; i < 4; i++) {
      const clone = i === 0 ? model : model.clone(true);
      clone.position.z = -(i - 1) * customTileLength;
      customRoot.add(clone);
      customRoadClones.push(clone);
      clone.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.layers.enable(PHYSICS_CONFIG.groundLayer);
          groundObjects.push(child);
        }
      });
    }

    return { corridorHalfWidth };
  };

  const reset = () => {
    if (!usingCustomRoad) {
      rebuildProceduralSegments();
    } else {
      customRoadClones.forEach((tile, idx) => {
        tile.position.z = -(idx - 1) * customTileLength;
      });
    }
  };

  const dispose = () => {
    roadTextures.dispose();
    terrainTex.dispose();
    lampPoolTex.dispose();
    lampConeTex.dispose();
    roadMat.dispose();
    terrainMat.dispose();
    railMetalMat.dispose();
    poleMat.dispose();
    lampHeadMat.dispose();
    lampPoolMat.dispose();
    lampConeMat.dispose();
    reflectorAmberMat.dispose();
    trussMat.dispose();
    archGlowMat.dispose();
    gantryTrimMat.dispose();
    poleFinMat.dispose();
    pineTrunkMat.dispose();
    pineFoliageMat.dispose();
    rockMat.dispose();
    mountainMat.dispose();
    postGeo.dispose();
    reflectorGeo.dispose();
    lampPoleGeo.dispose();
    lampArmGeo.dispose();
    lampBulbGeo.dispose();
    lampFinGeo.dispose();
    lampPoolGeo.dispose();
    lampConeGeo.dispose();
    speedArchLegGeo.dispose();
    speedArchBeamGeo.dispose();
    speedArchStripVGeo.dispose();
    speedArchStripHGeo.dispose();
    gantryLegGeo.dispose();
    gantryBeamGeo.dispose();
    gantryTrimVGeo.dispose();
    gantryTrimHGeo.dispose();
    gantrySignGeo.dispose();
    pineGeo.dispose();
    trunkGeo.dispose();
    rockGeo.dispose();
    peakGeo.dispose();
    for (const seg of segments) {
      seg.signTexture?.dispose();
      seg.signMaterial?.dispose();
      seg.groundMesh.geometry.dispose();
      seg.terrainMesh.geometry.dispose();
    }
  };

  return {
    group,
    groundObjects,
    get corridorHalfWidth() {
      return corridorHalfWidth;
    },
    getHeightAt,
    update,
    setLightingMode,
    setCustomRoad,
    reset,
    dispose,
  };
}
