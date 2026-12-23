import * as THREE from 'three';
import { PHYSICS_CONFIG, VehicleId } from './types';

export interface SharedCarMaterials {
  bodyPaintMat: THREE.MeshPhysicalMaterial;
  accentMat: THREE.MeshStandardMaterial;
  carbonMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  exhaustMat: THREE.MeshStandardMaterial;
  tireMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  innerRimMat: THREE.MeshStandardMaterial;
  rotorMat: THREE.MeshStandardMaterial;
  caliperMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  brakeGlowMat: THREE.MeshBasicMaterial;
  flakeBumpMap: THREE.CanvasTexture;
}

export interface BuiltVehicleModel {
  id: VehicleId;
  group: THREE.Group;
  frontSteerPivots: THREE.Object3D[];
  wheelSpinNodes: THREE.Object3D[];
  brakeGlowPositions: [number, number, number][];
  exhaustPositions: [number, number, number][];
  isHover: boolean;
  hoverPods: THREE.Object3D[];
  hoverUnderGlowLight?: THREE.PointLight;
  lightbarRedMat?: THREE.MeshStandardMaterial;
  lightbarBlueMat?: THREE.MeshStandardMaterial;
  lightbarRedLight?: THREE.PointLight;
  lightbarBlueLight?: THREE.PointLight;
}

function buildSpokeWheel(
  radius: number,
  width: number,
  isFront: boolean,
  isLeft: boolean,
  shared: SharedCarMaterials,
  style: 'alloy' | 'police' | 'classic',
): { steerPivot: THREE.Group; spinPivot: THREE.Group } {
  const steerPivot = new THREE.Group();
  const spinPivot = new THREE.Group();
  steerPivot.add(spinPivot);

  const sideSign = isLeft ? -1 : 1;

  // Tire cylinder (axis along X)
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24, 1);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, shared.tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  spinPivot.add(tire);

  const rimRadius = style === 'classic' ? radius * 0.62 : style === 'police' ? radius * 0.64 : radius * 0.68;
  const shoulderGeo = new THREE.TorusGeometry(radius * (style === 'classic' ? 0.8 : 0.85), radius * (style === 'classic' ? 0.17 : 0.13), 8, 24);
  shoulderGeo.rotateY(Math.PI / 2);
  const shoulder = new THREE.Mesh(shoulderGeo, shared.tireMat);
  shoulder.position.x = sideSign * (width * 0.34);
  spinPivot.add(shoulder);

  const barrelGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.88, 20);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, shared.innerRimMat);
  spinPivot.add(barrel);

  if (style === 'police') {
    // Classic steel interceptor dish with bright chrome dog-dish cap
    const steelFaceGeo = new THREE.CylinderGeometry(rimRadius * 0.96, rimRadius * 0.96, 0.04, 20);
    steelFaceGeo.rotateZ(Math.PI / 2);
    const steelFace = new THREE.Mesh(steelFaceGeo, shared.innerRimMat);
    steelFace.position.x = sideSign * (width * 0.4);
    spinPivot.add(steelFace);

    const lipGeo = new THREE.TorusGeometry(rimRadius, 0.02, 8, 24);
    lipGeo.rotateY(Math.PI / 2);
    const lip = new THREE.Mesh(lipGeo, shared.chromeMat);
    lip.position.x = sideSign * (width * 0.42);
    spinPivot.add(lip);

    const capGeo = new THREE.CylinderGeometry(rimRadius * 0.48, rimRadius * 0.56, 0.08, 18);
    capGeo.rotateZ(Math.PI / 2);
    const cap = new THREE.Mesh(capGeo, shared.chromeMat);
    cap.position.x = sideSign * (width * 0.42);
    spinPivot.add(cap);

    // Subtle rotation markers on steel rim so spinning is clearly visible
    const lugGeo = new THREE.BoxGeometry(0.03, 0.05, 0.05);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, shared.rimMat);
      lug.position.set(
        sideSign * (width * 0.43),
        Math.cos(a) * rimRadius * 0.68,
        Math.sin(a) * rimRadius * 0.68,
      );
      spinPivot.add(lug);
    }
  } else if (style === 'classic') {
    // Deep-dish chrome 5-spoke muscle wheel
    const lipGeo = new THREE.TorusGeometry(rimRadius, 0.032, 10, 24);
    lipGeo.rotateY(Math.PI / 2);
    const lip = new THREE.Mesh(lipGeo, shared.chromeMat);
    lip.position.x = sideSign * (width * 0.46);
    spinPivot.add(lip);

    const spokeGeo = new THREE.BoxGeometry(0.038, rimRadius * 0.92, 0.056);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, shared.chromeMat);
      spoke.position.set(
        sideSign * (width * 0.37),
        Math.cos(a) * rimRadius * 0.46,
        Math.sin(a) * rimRadius * 0.46,
      );
      spoke.rotation.x = a;
      spinPivot.add(spoke);
    }

    const capGeo = new THREE.CylinderGeometry(0.068, 0.082, 0.09, 14);
    capGeo.rotateZ(Math.PI / 2);
    const cap = new THREE.Mesh(capGeo, shared.chromeMat);
    cap.position.x = sideSign * (width * 0.43);
    spinPivot.add(cap);
  } else {
    // Ferrari 458-inspired sculpted 5-twin-spoke alloy rim
    const lipGeo = new THREE.TorusGeometry(rimRadius, 0.022, 8, 24);
    lipGeo.rotateY(Math.PI / 2);
    const lip = new THREE.Mesh(lipGeo, shared.rimMat);
    lip.position.x = sideSign * (width * 0.44);
    spinPivot.add(lip);

    const spokeGeo = new THREE.BoxGeometry(0.032, rimRadius * 0.88, 0.026);
    for (let i = 0; i < 5; i++) {
      const baseAngle = (i / 5) * Math.PI * 2;
      for (const spread of [-0.14, 0.14]) {
        const spoke = new THREE.Mesh(spokeGeo, shared.rimMat);
        const angle = baseAngle + spread;
        spoke.position.set(
          sideSign * (width * 0.41),
          Math.cos(angle) * rimRadius * 0.48,
          Math.sin(angle) * rimRadius * 0.48,
        );
        spoke.rotation.x = angle;
        spinPivot.add(spoke);
      }
    }

    const hubGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.07, 12);
    hubGeo.rotateZ(Math.PI / 2);
    const hub = new THREE.Mesh(hubGeo, shared.rimMat);
    hub.position.x = sideSign * (width * 0.43);
    spinPivot.add(hub);
  }

  // Brake rotor disc + fixed caliper
  const rotorGeo = new THREE.CylinderGeometry(rimRadius * 0.72, rimRadius * 0.72, 0.035, 18);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, shared.rotorMat);
  rotor.position.x = sideSign * (width * 0.22);
  spinPivot.add(rotor);

  const caliperGeo = new THREE.BoxGeometry(0.09, 0.14, 0.12);
  const caliper = new THREE.Mesh(caliperGeo, shared.caliperMat);
  caliper.position.set(sideSign * (width * 0.25), 0.04, isFront ? 0.15 : -0.15);
  steerPivot.add(caliper);

  return { steerPivot, spinPivot };
}

function attachFourWheels(
  group: THREE.Group,
  shared: SharedCarMaterials,
  style: 'alloy' | 'police' | 'classic',
  radius: number,
  frontWidth: number,
  rearWidth: number,
  frontZ: number,
  rearZ: number,
  frontTrackX: number,
  rearTrackX: number,
): { frontSteerPivots: THREE.Object3D[]; wheelSpinNodes: THREE.Object3D[] } {
  const frontSteerPivots: THREE.Object3D[] = [];
  const wheelSpinNodes: THREE.Object3D[] = [];

  const fl = buildSpokeWheel(radius, frontWidth, true, true, shared, style);
  fl.steerPivot.position.set(-frontTrackX, radius, frontZ);
  group.add(fl.steerPivot);
  frontSteerPivots.push(fl.steerPivot);
  wheelSpinNodes.push(fl.spinPivot);

  const fr = buildSpokeWheel(radius, frontWidth, true, false, shared, style);
  fr.steerPivot.position.set(frontTrackX, radius, frontZ);
  group.add(fr.steerPivot);
  frontSteerPivots.push(fr.steerPivot);
  wheelSpinNodes.push(fr.spinPivot);

  const rl = buildSpokeWheel(radius, rearWidth, false, true, shared, style);
  rl.steerPivot.position.set(-rearTrackX, radius, rearZ);
  group.add(rl.steerPivot);
  wheelSpinNodes.push(rl.spinPivot);

  const rr = buildSpokeWheel(radius, rearWidth, false, false, shared, style);
  rr.steerPivot.position.set(rearTrackX, radius, rearZ);
  group.add(rr.steerPivot);
  wheelSpinNodes.push(rr.spinPivot);

  return { frontSteerPivots, wheelSpinNodes };
}

/** 1. Apex GT — Low-slung Ferrari 458-inspired clearcoat supercar */
function buildApexGT(shared: SharedCarMaterials): BuiltVehicleModel {
  const group = new THREE.Group();

  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.16, 0.24);
  hullShape.lineTo(2.16, 0.2);
  hullShape.quadraticCurveTo(2.3, 0.27, 2.26, 0.44);
  hullShape.quadraticCurveTo(2.12, 0.61, 1.5, 0.71);
  hullShape.lineTo(0.8, 0.77);
  hullShape.lineTo(-1.35, 0.81);
  hullShape.lineTo(-2.09, 0.78);
  hullShape.quadraticCurveTo(-2.25, 0.68, -2.21, 0.36);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.06,
    bevelSegments: 3,
    curveSegments: 12,
  });
  hullGeo.center();
  hullGeo.rotateY(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, shared.bodyPaintMat);
  hull.position.set(0, 0.56, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Sculpted wide Ferrari-style rear fenders / haunches
  const haunchGeo = new THREE.BoxGeometry(0.24, 0.41, 1.82);
  for (const side of [-1, 1]) {
    const haunch = new THREE.Mesh(haunchGeo, shared.bodyPaintMat);
    haunch.position.set(side * 0.94, 0.58, 0.9);
    haunch.rotation.y = side * -0.04;
    haunch.castShadow = true;
    group.add(haunch);

    // Recessed aero side intake vent
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.52), shared.carbonMat);
    intake.position.set(side * 0.99, 0.56, 0.22);
    group.add(intake);
  }

  // Sleek low teardrop cabin canopy
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.58, 0.0);
  cabinShape.lineTo(0.88, 0.0);
  cabinShape.quadraticCurveTo(0.42, 0.36, -0.02, 0.44);
  cabinShape.lineTo(-0.56, 0.45);
  cabinShape.quadraticCurveTo(-1.14, 0.34, -1.58, 0.0);
  cabinShape.closePath();
  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.24,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 10,
  });
  cabinGeo.center();
  cabinGeo.rotateY(Math.PI / 2);
  const cabin = new THREE.Mesh(cabinGeo, shared.glassMat);
  cabin.position.set(0, 1.03, 0.2);
  cabin.castShadow = true;
  group.add(cabin);

  // Body-color roof panel
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.08, 1.04), shared.bodyPaintMat);
  roof.position.set(0, 1.26, 0.26);
  roof.rotation.x = 0.05;
  roof.castShadow = true;
  group.add(roof);

  // Underbody floor + front splitter + grille
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.13, 4.38), shared.carbonMat);
  floor.position.set(0, 0.25, 0);
  floor.castShadow = true;
  group.add(floor);

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.05, 0.56), shared.carbonMat);
  splitter.position.set(0, 0.2, -2.16);
  splitter.castShadow = true;
  group.add(splitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.17, 0.09), shared.carbonMat);
  grille.position.set(0, 0.35, -2.25);
  group.add(grille);

  // Center aero stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 3.6), shared.accentMat);
  stripe.position.set(0, 0.885, -0.32);
  group.add(stripe);

  // Rear diffuser + vertical strakes
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.22, 0.26), shared.carbonMat);
  diffuser.position.set(0, 0.3, 2.17);
  group.add(diffuser);
  for (const fx of [-0.58, -0.22, 0.22, 0.58]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.2, 0.28), shared.carbonMat);
    fin.position.set(fx, 0.28, 2.22);
    group.add(fin);
  }

  // Wing mirrors
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.07), shared.carbonMat);
    arm.position.set(side * 0.88, 0.9, -0.45);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.14), shared.bodyPaintMat);
    head.position.set(side * 0.99, 0.94, -0.43);
    head.rotation.y = side * 0.18;
    group.add(arm, head);
  }

  // Wide GT Rear Spoiler
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.055, 0.38), shared.carbonMat);
  wing.position.set(0, 1.14, 2.04);
  wing.rotation.x = 0.12;
  wing.castShadow = true;
  group.add(wing);
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.28, 0.18), shared.carbonMat);
    pylon.position.set(side * 0.52, 0.98, 1.96);
    pylon.rotation.x = -0.24;
    pylon.castShadow = true;
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.23, 0.45), shared.accentMat);
    endplate.position.set(side * 0.99, 1.13, 2.04);
    endplate.castShadow = true;
    group.add(pylon, endplate);
  }

  // Dual titanium exhaust pipes
  const exhaustGeo = new THREE.CylinderGeometry(0.072, 0.078, 0.24, 16);
  exhaustGeo.rotateX(Math.PI / 2);
  for (const ex of [-0.46, 0.46]) {
    const pipe = new THREE.Mesh(exhaustGeo, shared.exhaustMat);
    pipe.position.set(ex, 0.33, 2.24);
    group.add(pipe);
  }

  // Swept blade LED headlights
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.065, 0.16), shared.headlightMat);
    hl.position.set(side * 0.68, 0.55, -2.2);
    hl.rotation.y = side * -0.22;
    group.add(hl);
  }

  // Full-width taillight bar + side round Ferrari-style pods
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 0.08), shared.brakeLightMat);
  rearBar.position.set(0, 0.67, 2.22);
  group.add(rearBar);
  for (const side of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 10, 18), shared.brakeLightMat);
    ring.position.set(side * 0.72, 0.67, 2.23);
    group.add(ring);
  }

  const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.08), shared.chromeMat);
  emblem.position.set(0, 0.6, -2.04);
  emblem.rotation.x = 0.24;
  group.add(emblem);

  const wheels = attachFourWheels(
    group,
    shared,
    'alloy',
    PHYSICS_CONFIG.wheelRadius,
    0.26,
    0.32,
    -1.36,
    1.32,
    0.95,
    0.98,
  );

  return {
    id: 'apex_gt',
    group,
    frontSteerPivots: wheels.frontSteerPivots,
    wheelSpinNodes: wheels.wheelSpinNodes,
    brakeGlowPositions: [
      [-0.72, 0.67, 2.28],
      [0.72, 0.67, 2.28],
    ],
    exhaustPositions: [
      [-0.46, 0.33, 2.34],
      [0.46, 0.33, 2.34],
    ],
    isHover: false,
    hoverPods: [],
  };
}

/** 2. Interceptor — Police Cruiser with white/black livery, push bumper, flashing red/blue lightbar */
function buildInterceptor(shared: SharedCarMaterials): BuiltVehicleModel {
  const group = new THREE.Group();

  const blackLiveryMat = new THREE.MeshPhysicalMaterial({
    color: 0x10131a,
    metalness: 0.72,
    roughness: 0.19,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    bumpMap: shared.flakeBumpMap,
    bumpScale: 0.004,
    envMapIntensity: 1.4,
  });

  const whiteLiveryMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    metalness: 0.18,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    bumpMap: shared.flakeBumpMap,
    bumpScale: 0.003,
    envMapIntensity: 1.35,
  });

  // Lower muscular sedan body (black front & rear clips)
  const frontClip = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.62, 1.56), blackLiveryMat);
  frontClip.position.set(0, 0.62, -1.52);
  frontClip.castShadow = true;
  frontClip.receiveShadow = true;
  group.add(frontClip);

  const rearClip = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.66, 1.42), blackLiveryMat);
  rearClip.position.set(0, 0.64, 1.62);
  rearClip.castShadow = true;
  rearClip.receiveShadow = true;
  group.add(rearClip);

  // Iconic white police door panels (center section)
  const midSection = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.64, 1.72), whiteLiveryMat);
  midSection.position.set(0, 0.63, 0.06);
  midSection.castShadow = true;
  midSection.receiveShadow = true;
  group.add(midSection);

  // Slight sculpted hood dome
  const hoodBulge = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 1.24), blackLiveryMat);
  hoodBulge.position.set(0, 0.95, -1.48);
  hoodBulge.rotation.x = 0.04;
  hoodBulge.castShadow = true;
  group.add(hoodBulge);

  // Black underbody sills
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.14, 4.62), shared.carbonMat);
  floor.position.set(0, 0.28, 0);
  floor.castShadow = true;
  group.add(floor);

  // Muscular sedan cabin greenhouse
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.38, 0);
  cabinShape.lineTo(1.12, 0);
  cabinShape.lineTo(0.68, 0.5);
  cabinShape.lineTo(-0.78, 0.5);
  cabinShape.closePath();
  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.54,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  cabinGeo.center();
  cabinGeo.rotateY(Math.PI / 2);
  const cabin = new THREE.Mesh(cabinGeo, shared.glassMat);
  cabin.position.set(0, 1.18, 0.12);
  cabin.castShadow = true;
  group.add(cabin);

  // Crisp white police roof panel
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.52), whiteLiveryMat);
  roof.position.set(0, 1.47, 0.09);
  roof.castShadow = true;
  group.add(roof);

  // Side gold/amber badge emblem on white doors
  for (const side of [-1, 1]) {
    const shield = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.22, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.25 }),
    );
    shield.position.set(side * 0.99, 0.68, -0.05);
    shield.rotation.x = Math.PI / 4;
    group.add(shield);

    // Side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.15), blackLiveryMat);
    mirror.position.set(side * 1.02, 1.02, -0.6);
    group.add(mirror);

    // A-pillar police spotlights
    const spotPole = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.05), shared.chromeMat);
    spotPole.position.set(side * 0.92, 1.05, -0.78);
    const spotHead = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.12, 12), blackLiveryMat);
    spotHead.rotation.x = Math.PI / 2;
    spotHead.position.set(side * 0.98, 1.08, -0.82);
    const spotLens = new THREE.Mesh(new THREE.CircleGeometry(0.062, 12), shared.headlightMat);
    spotLens.position.set(side * 0.98, 1.08, -0.89);
    spotLens.rotation.y = Math.PI;
    group.add(spotPole, spotHead, spotLens);
  }

  // Heavy-duty steel front push bumper / bull bar
  const pushBarGroup = new THREE.Group();
  for (const side of [-0.42, 0.42]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.48, 0.18), shared.carbonMat);
    upright.position.set(side, 0.46, -2.42);
    upright.castShadow = true;
    pushBarGroup.add(upright);
  }
  const crossTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.1), shared.carbonMat);
  crossTop.position.set(0, 0.64, -2.46);
  const crossMid = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.07, 0.09), shared.carbonMat);
  crossMid.position.set(0, 0.44, -2.47);
  pushBarGroup.add(crossTop, crossMid);
  group.add(pushBarGroup);

  // Subtle rear lip spoiler
  const lip = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.06, 0.22), blackLiveryMat);
  lip.position.set(0, 1.0, 2.24);
  lip.rotation.x = 0.14;
  group.add(lip);

  // Aggressive police front grille + rectangular LED headlights
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 0.08), shared.carbonMat);
  grille.position.set(0, 0.56, -2.31);
  group.add(grille);
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.08), shared.headlightMat);
    hl.position.set(side * 0.72, 0.62, -2.31);
    group.add(hl);
  }

  // Flashing Red/Blue Roof Lightbar
  const lightbarBase = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.06, 0.28), shared.carbonMat);
  lightbarBase.position.set(0, 1.54, 0.08);
  group.add(lightbarBase);

  const lightbarRedMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff1111,
    emissiveIntensity: 4.5,
    roughness: 0.12,
  });
  const lightbarBlueMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x2288ff,
    emissiveIntensity: 4.5,
    roughness: 0.12,
  });

  const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.22), lightbarRedMat);
  redPod.position.set(-0.36, 1.6, 0.08);
  const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.22), lightbarBlueMat);
  bluePod.position.set(0.36, 1.6, 0.08);
  const centerBridge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.2), shared.chromeMat);
  centerBridge.position.set(0, 1.6, 0.08);
  group.add(redPod, bluePod, centerBridge);

  const lightbarRedLight = new THREE.PointLight(0xff2222, 3.0, 9, 2);
  lightbarRedLight.position.set(-0.55, 1.85, 0.1);
  const lightbarBlueLight = new THREE.PointLight(0x38bdf8, 3.0, 9, 2);
  lightbarBlueLight.position.set(0.55, 1.85, 0.1);
  group.add(lightbarRedLight, lightbarBlueLight);

  // Full-width Dodge-style racetrack rear taillight bar
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.11, 0.07), shared.brakeLightMat);
  rearBar.position.set(0, 0.68, 2.34);
  group.add(rearBar);

  // Dual exhaust tips
  const exhaustGeo = new THREE.CylinderGeometry(0.068, 0.072, 0.22, 16);
  exhaustGeo.rotateX(Math.PI / 2);
  for (const ex of [-0.52, 0.52]) {
    const pipe = new THREE.Mesh(exhaustGeo, shared.exhaustMat);
    pipe.position.set(ex, 0.3, 2.36);
    group.add(pipe);
  }

  const wheels = attachFourWheels(
    group,
    shared,
    'police',
    PHYSICS_CONFIG.wheelRadius,
    0.27,
    0.3,
    -1.44,
    1.42,
    0.96,
    0.97,
  );

  return {
    id: 'interceptor',
    group,
    frontSteerPivots: wheels.frontSteerPivots,
    wheelSpinNodes: wheels.wheelSpinNodes,
    brakeGlowPositions: [
      [-0.68, 0.68, 2.41],
      [0.68, 0.68, 2.41],
    ],
    exhaustPositions: [
      [-0.52, 0.3, 2.45],
      [0.52, 0.3, 2.45],
    ],
    isHover: false,
    hoverPods: [],
    lightbarRedMat,
    lightbarBlueMat,
    lightbarRedLight,
    lightbarBlueLight,
  };
}

/** 3. Cyber Blade — Futuristic Hover Car with glowing underbody strips & articulated thruster pods */
function buildCyberBlade(shared: SharedCarMaterials): BuiltVehicleModel {
  const group = new THREE.Group();

  const hoverBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x334155,
    metalness: 0.9,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    bumpMap: shared.flakeBumpMap,
    bumpScale: 0.005,
    envMapIntensity: 1.5,
  });

  const cyanStripMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 3.4,
    roughness: 0.15,
  });

  const magentaStripMat = new THREE.MeshStandardMaterial({
    color: 0xf0abfc,
    emissive: 0xd946ef,
    emissiveIntensity: 3.6,
    roughness: 0.15,
  });

  // Razor-sharp wedge profile
  const wedgeShape = new THREE.Shape();
  wedgeShape.moveTo(-2.22, 0.38);
  wedgeShape.lineTo(2.28, 0.24);
  wedgeShape.lineTo(2.42, 0.38);
  wedgeShape.lineTo(1.25, 0.7);
  wedgeShape.lineTo(-0.35, 0.88);
  wedgeShape.lineTo(-1.85, 0.86);
  wedgeShape.lineTo(-2.34, 0.56);
  wedgeShape.closePath();

  const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, {
    depth: 1.78,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  wedgeGeo.center();
  wedgeGeo.rotateY(Math.PI / 2);
  const body = new THREE.Mesh(wedgeGeo, hoverBodyMat);
  body.position.set(0, 0.68, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Smoked faceted cyber canopy
  const canopyShape = new THREE.Shape();
  canopyShape.moveTo(-1.45, 0);
  canopyShape.lineTo(1.05, 0);
  canopyShape.lineTo(0.28, 0.38);
  canopyShape.lineTo(-0.78, 0.36);
  canopyShape.closePath();
  const canopyGeo = new THREE.ExtrudeGeometry(canopyShape, {
    depth: 1.18,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  canopyGeo.center();
  canopyGeo.rotateY(Math.PI / 2);
  const canopy = new THREE.Mesh(canopyGeo, shared.glassMat);
  canopy.position.set(0, 1.08, 0.14);
  canopy.castShadow = true;
  group.add(canopy);

  // Glowing neon underbody perimeter strips
  for (const side of [-1, 1]) {
    const underStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 3.6), cyanStripMat);
    underStrip.position.set(side * 0.9, 0.32, 0.05);
    group.add(underStrip);

    // Tall swept vertical cyber tail fins
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(-0.85, 0);
    finShape.lineTo(-1.12, 0.62);
    finShape.lineTo(-0.62, 0.6);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.06, bevelEnabled: false });
    finGeo.rotateY(Math.PI / 2);
    const fin = new THREE.Mesh(finGeo, hoverBodyMat);
    fin.position.set(side * 0.88 - 0.03, 0.88, 1.32);
    fin.rotation.z = side * -0.18;
    fin.castShadow = true;
    group.add(fin);

    // Glowing magenta trim edge along fins
    const finGlow = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.56, 0.05), magentaStripMat);
    finGlow.position.set(side * 0.96, 1.15, 2.24);
    finGlow.rotation.z = side * -0.18;
    group.add(finGlow);
  }

  // Rear stabilizer cross-blade connecting twin fins
  const bridgeWing = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.04, 0.28), shared.carbonMat);
  bridgeWing.position.set(0, 1.34, 2.1);
  group.add(bridgeWing);

  // 4 No-wheel Vectored Hover Thruster Pods (articulate on steer & glow downward!)
  const hoverPods: THREE.Object3D[] = [];
  const podPositions: [number, number, number][] = [
    [-1.12, 0.44, -1.32],
    [1.12, 0.44, -1.32],
    [-1.16, 0.46, 1.32],
    [1.16, 0.46, 1.32],
  ];

  const podShellGeo = new THREE.CylinderGeometry(0.36, 0.42, 0.22, 18);
  const podRingGeo = new THREE.TorusGeometry(0.3, 0.045, 8, 20);
  podRingGeo.rotateX(Math.PI / 2);
  const strutGeo = new THREE.BoxGeometry(0.28, 0.09, 0.24);

  podPositions.forEach(([px, py, pz], idx) => {
    const podGroup = new THREE.Group();
    podGroup.position.set(px, py, pz);

    const shell = new THREE.Mesh(podShellGeo, shared.carbonMat);
    shell.castShadow = true;
    const ring = new THREE.Mesh(podRingGeo, idx < 2 ? cyanStripMat : magentaStripMat);
    ring.position.y = -0.11;
    const strut = new THREE.Mesh(strutGeo, hoverBodyMat);
    strut.position.x = px < 0 ? 0.2 : -0.2;
    strut.position.y = 0.06;

    podGroup.add(shell, ring, strut);
    group.add(podGroup);
    hoverPods.push(podGroup);
  });

  // Glowing front blade headlight bar
  const frontBar = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.055, 0.08), shared.headlightMat);
  frontBar.position.set(0, 0.56, -2.36);
  group.add(frontBar);

  // Rear chevron brake bar
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.07, 0.09), shared.brakeLightMat);
  rearBar.position.set(0, 0.78, 2.28);
  group.add(rearBar);

  // Dual wide plasma rear thruster nozzles
  const nozzleGeo = new THREE.BoxGeometry(0.46, 0.16, 0.18);
  for (const ex of [-0.46, 0.46]) {
    const nozzle = new THREE.Mesh(nozzleGeo, shared.exhaustMat);
    nozzle.position.set(ex, 0.54, 2.26);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.05), magentaStripMat);
    core.position.set(ex, 0.54, 2.34);
    group.add(nozzle, core);
  }

  // Subtle cyan/magenta road underglow spill light
  const hoverUnderGlowLight = new THREE.PointLight(0xd946ef, 3.2, 8.5, 2);
  hoverUnderGlowLight.position.set(0, 0.28, 0);
  group.add(hoverUnderGlowLight);

  return {
    id: 'cyber_blade',
    group,
    frontSteerPivots: [],
    wheelSpinNodes: [],
    brakeGlowPositions: [
      [-0.68, 0.78, 2.35],
      [0.68, 0.78, 2.35],
    ],
    exhaustPositions: [
      [-0.46, 0.54, 2.38],
      [0.46, 0.54, 2.38],
    ],
    isHover: true,
    hoverPods,
    hoverUnderGlowLight,
  };
}

/** 4. Apex Classic — Wide-body retro muscle coupe with raised hood scoop, racing stripes & orange nitro */
function buildApexClassic(shared: SharedCarMaterials): BuiltVehicleModel {
  const group = new THREE.Group();

  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d4ed8,
    metalness: 0.76,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    bumpMap: shared.flakeBumpMap,
    bumpScale: 0.005,
    envMapIntensity: 1.45,
  });

  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.26,
    metalness: 0.12,
  });

  // Squared wide retro fastback muscle hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.58, 4.62), bodyPaintMat);
  hull.position.set(0, 0.58, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Flared wide-body muscle fender arches
  const flareGeo = new THREE.BoxGeometry(0.16, 0.34, 0.96);
  for (const side of [-1, 1]) {
    for (const fz of [-1.42, 1.38]) {
      const flare = new THREE.Mesh(flareGeo, bodyPaintMat);
      flare.position.set(side * 1.0, 0.56, fz);
      flare.castShadow = true;
      group.add(flare);
    }
  }

  // Raised retro chrome-trimmed hood scoop / intake blower
  const scoopBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 1.15), bodyPaintMat);
  scoopBase.position.set(0, 0.94, -1.24);
  scoopBase.castShadow = true;
  group.add(scoopBase);

  const scoopChromeLip = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.11, 0.08), shared.chromeMat);
  scoopChromeLip.position.set(0, 0.96, -1.82);
  const scoopDarkMouth = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.09), shared.carbonMat);
  scoopDarkMouth.position.set(0, 0.96, -1.83);
  group.add(scoopChromeLip, scoopDarkMouth);

  // Fastback roof greenhouse
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.72, 0);
  cabinShape.lineTo(0.76, 0);
  cabinShape.lineTo(0.28, 0.44);
  cabinShape.lineTo(-0.76, 0.45);
  cabinShape.closePath();
  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.48,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  cabinGeo.center();
  cabinGeo.rotateY(Math.PI / 2);
  const cabin = new THREE.Mesh(cabinGeo, shared.glassMat);
  cabin.position.set(0, 1.08, 0.34);
  cabin.castShadow = true;
  group.add(cabin);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 1.02), bodyPaintMat);
  roofCap.position.set(0, 1.32, 0.1);
  roofCap.castShadow = true;
  group.add(roofCap);

  // Iconic twin center racing stripes (front bumper to rear ducktail)
  for (const sx of [-0.18, 0.18]) {
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.015, 1.65), stripeMat);
    hoodStripe.position.set(sx, 0.875, -1.48);
    const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.015, 1.04), stripeMat);
    roofStripe.position.set(sx, 1.365, 0.1);
    const trunkStripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.015, 0.72), stripeMat);
    trunkStripe.position.set(sx, 0.875, 1.98);
    group.add(hoodStripe, roofStripe, trunkStripe);
  }

  // Retro rear ducktail spoiler
  const ducktail = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.18, 0.14), bodyPaintMat);
  ducktail.position.set(0, 0.94, 2.26);
  ducktail.rotation.x = -0.32;
  ducktail.castShadow = true;
  group.add(ducktail);

  // Chrome front & rear bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.14, 0.16), shared.chromeMat);
  frontBumper.position.set(0, 0.36, -2.35);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.14, 0.16), shared.chromeMat);
  rearBumper.position.set(0, 0.36, 2.35);
  group.add(frontBumper, rearBumper);

  // Dark recessed grille + quad round headlights
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.24, 0.08), shared.carbonMat);
  grille.position.set(0, 0.62, -2.31);
  group.add(grille);

  const hlGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.08, 16);
  hlGeo.rotateX(Math.PI / 2);
  for (const hx of [-0.74, -0.52, 0.52, 0.74]) {
    const hl = new THREE.Mesh(hlGeo, shared.headlightMat);
    hl.position.set(hx, 0.62, -2.34);
    group.add(hl);
  }

  // Iconic Mustang-style triple segmented red taillights
  for (const side of [-1, 1]) {
    for (const offset of [-0.14, 0, 0.14]) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.07), shared.brakeLightMat);
      seg.position.set(side * 0.68 + offset, 0.64, 2.32);
      group.add(seg);
    }
  }

  // Dual wide chrome exhaust pipes
  const exhaustGeo = new THREE.CylinderGeometry(0.078, 0.084, 0.26, 16);
  exhaustGeo.rotateX(Math.PI / 2);
  for (const ex of [-0.58, 0.58]) {
    const pipe = new THREE.Mesh(exhaustGeo, shared.chromeMat);
    pipe.position.set(ex, 0.28, 2.36);
    group.add(pipe);
  }

  const wheels = attachFourWheels(
    group,
    shared,
    'classic',
    PHYSICS_CONFIG.wheelRadius * 1.03,
    0.27,
    0.34,
    -1.42,
    1.36,
    0.98,
    1.01,
  );

  return {
    id: 'apex_classic',
    group,
    frontSteerPivots: wheels.frontSteerPivots,
    wheelSpinNodes: wheels.wheelSpinNodes,
    brakeGlowPositions: [
      [-0.68, 0.64, 2.38],
      [0.68, 0.64, 2.38],
    ],
    exhaustPositions: [
      [-0.58, 0.28, 2.48],
      [0.58, 0.28, 2.48],
    ],
    isHover: false,
    hoverPods: [],
  };
}

export function buildVehicleModel(
  id: VehicleId,
  shared: SharedCarMaterials,
): BuiltVehicleModel {
  switch (id) {
    case 'interceptor':
      return buildInterceptor(shared);
    case 'cyber_blade':
      return buildCyberBlade(shared);
    case 'apex_classic':
      return buildApexClassic(shared);
    case 'apex_gt':
    default:
      return buildApexGT(shared);
  }
}
