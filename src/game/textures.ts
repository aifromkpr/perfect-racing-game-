import * as THREE from 'three';

function createCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export interface RoadTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createRoadTextures(maxAnisotropy: number): RoadTextureSet {
  const width = 1024;
  const height = 1024;

  // Albedo canvas (4-lane highway with hard shoulders, rumble strips, tire tracks)
  const { canvas: albedoC, ctx: aCtx } = createCanvas(width, height);
  // Roughness canvas (darker = glossier wet/worn wheel tracks & damp patches)
  const { canvas: roughC, ctx: rCtx } = createCanvas(width, height);
  // Bump canvas (aggregate grit)
  const { canvas: bumpC, ctx: bCtx } = createCanvas(width, height);
  // Emissive canvas (crisp glowing lane dashes & edge lines)
  const { canvas: emisC, ctx: eCtx } = createCanvas(width, height);

  // Readable wet dark asphalt base (stays crisp in Dusk & Night)
  aCtx.fillStyle = '#1e2532';
  aCtx.fillRect(0, 0, width, height);

  rCtx.fillStyle = '#686868';
  rCtx.fillRect(0, 0, width, height);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, width, height);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, width, height);

  // Subtle contrasting damp shoulders outside edge lines
  aCtx.fillStyle = '#151c27';
  aCtx.fillRect(0, 0, 92, height);
  aCtx.fillRect(width - 92, 0, 92, height);

  // Deterministic pseudo-random aggregate grain
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 42000; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const sz = 1 + rand() * 2.2;
    const v = Math.floor(18 + rand() * 28);
    aCtx.fillStyle = `rgba(${v}, ${v + 3}, ${v + 7}, 0.28)`;
    aCtx.fillRect(x, y, sz, sz);

    const b = Math.floor(80 + (rand() - 0.5) * 110);
    bCtx.fillStyle = `rgba(${b}, ${b}, ${b}, 0.45)`;
    bCtx.fillRect(x, y, sz, sz);
  }

  // Wet damp asphalt puddle streaks for subtle ad-worthy reflections
  for (let i = 0; i < 28; i++) {
    const px = 80 + rand() * (width - 160);
    const py = rand() * height;
    const rx = 28 + rand() * 75;
    const ry = 80 + rand() * 190;
    const pGrad = rCtx.createRadialGradient(px, py, 8, px, py, ry);
    pGrad.addColorStop(0, 'rgba(18, 18, 18, 0.72)');
    pGrad.addColorStop(0.6, 'rgba(34, 34, 34, 0.35)');
    pGrad.addColorStop(1, 'rgba(34, 34, 34, 0)');
    rCtx.save();
    rCtx.translate(px, py);
    rCtx.scale(rx / ry, 1);
    rCtx.fillStyle = pGrad;
    rCtx.beginPath();
    rCtx.arc(0, 0, ry, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  }

  // Worn glossy rubber tire tracks along 4 lanes
  const laneCenters = [205, 408, 616, 819];
  for (const cx of laneCenters) {
    for (const wheelOffset of [-34, 34]) {
      const x = cx + wheelOffset;
      const gradA = aCtx.createLinearGradient(x - 26, 0, x + 26, 0);
      gradA.addColorStop(0, 'rgba(8, 10, 14, 0)');
      gradA.addColorStop(0.5, 'rgba(8, 10, 14, 0.45)');
      gradA.addColorStop(1, 'rgba(8, 10, 14, 0)');
      aCtx.fillStyle = gradA;
      aCtx.fillRect(x - 26, 0, 52, height);

      // Glossy wet wheel tracks catch headlights, arches, and sky reflections
      const gradR = rCtx.createLinearGradient(x - 24, 0, x + 24, 0);
      gradR.addColorStop(0, 'rgba(42, 42, 42, 0)');
      gradR.addColorStop(0.5, 'rgba(26, 26, 26, 0.72)');
      gradR.addColorStop(1, 'rgba(42, 42, 42, 0)');
      rCtx.fillStyle = gradR;
      rCtx.fillRect(x - 24, 0, 48, height);
    }
  }

  // Subtle longitudinal expansion seams
  aCtx.fillStyle = 'rgba(6, 8, 12, 0.45)';
  aCtx.fillRect(width / 2 - 2, 0, 4, height);
  bCtx.fillStyle = 'rgba(30, 30, 30, 0.7)';
  bCtx.fillRect(width / 2 - 2, 0, 4, height);

  // Subtle amber rumble strips on outer edges
  for (let y = 0; y < height; y += 32) {
    aCtx.fillStyle = 'rgba(245, 158, 11, 0.5)';
    aCtx.fillRect(72, y, 12, 14);
    aCtx.fillRect(width - 84, y, 12, 14);
    eCtx.fillStyle = 'rgba(245, 158, 11, 0.18)';
    eCtx.fillRect(72, y, 12, 14);
    eCtx.fillRect(width - 84, y, 12, 14);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(72, y, 12, 14);
    bCtx.fillRect(width - 84, y, 12, 14);
  }

  // Crisp outer white edge lines (subtle cool emissive glow)
  aCtx.fillStyle = '#eef4fa';
  aCtx.fillRect(96, 0, 14, height);
  aCtx.fillRect(width - 110, 0, 14, height);
  eCtx.fillStyle = '#89c4f4';
  eCtx.fillRect(98, 0, 10, height);
  eCtx.fillRect(width - 108, 0, 10, height);

  // Double amber center divider lines (warm glow)
  aCtx.fillStyle = '#fbbf24';
  aCtx.fillRect(width / 2 - 14, 0, 9, height);
  aCtx.fillRect(width / 2 + 5, 0, 9, height);
  eCtx.fillStyle = '#f59e0b';
  eCtx.fillRect(width / 2 - 13, 0, 7, height);
  eCtx.fillRect(width / 2 + 6, 0, 7, height);

  // Crisp glowing dashed lane separators
  aCtx.fillStyle = '#e6f4ff';
  eCtx.fillStyle = '#7dd3fc';
  const dashedPositions = [306, width - 317];
  for (const dx of dashedPositions) {
    for (let y = 0; y < height; y += 256) {
      aCtx.fillRect(dx, y + 32, 11, 120);
      eCtx.fillRect(dx + 1, y + 32, 9, 120);
    }
  }

  // Paint smoother roughness on lane markings
  rCtx.fillStyle = '#404040';
  rCtx.fillRect(96, 0, 14, height);
  rCtx.fillRect(width - 110, 0, 14, height);
  rCtx.fillRect(width / 2 - 14, 0, 9, height);
  rCtx.fillRect(width / 2 + 5, 0, 9, height);

  // Occasional subtle tar crack patches for realism
  aCtx.strokeStyle = 'rgba(8, 10, 14, 0.52)';
  aCtx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    aCtx.beginPath();
    let cx = 140 + rand() * (width - 280);
    let cy = rand() * height;
    aCtx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 40;
      cy += 25 + rand() * 35;
      aCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
  }

  const map = configureTexture(albedoC, true, maxAnisotropy, 1, 3);
  const roughnessMap = configureTexture(roughC, false, maxAnisotropy, 1, 3);
  const bumpMap = configureTexture(bumpC, false, maxAnisotropy, 1, 3);
  const emissiveMap = configureTexture(emisC, true, maxAnisotropy, 1, 3);

  return {
    map,
    roughnessMap,
    bumpMap,
    emissiveMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
      emissiveMap.dispose();
    },
  };
}

export function createTerrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.fillStyle = '#2d3228';
  ctx.fillRect(0, 0, 512, 512);

  let seed = 9183;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 16000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 1 + rand() * 5;
    const shade = rand();
    if (shade < 0.4) {
      ctx.fillStyle = 'rgba(34, 42, 31, 0.25)';
    } else if (shade < 0.78) {
      ctx.fillStyle = 'rgba(66, 62, 47, 0.2)';
    } else {
      ctx.fillStyle = 'rgba(92, 82, 65, 0.16)';
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(canvas, true, maxAnisotropy, 18, 12);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);

  const grad = ctx.createRadialGradient(128, 256, 18, 128, 256, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.85, 'rgba(0, 0, 0, 0.1)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.save();
  ctx.translate(128, 256);
  ctx.scale(0.95, 1.95);
  ctx.translate(-128, -256);
  ctx.fillStyle = grad;
  ctx.fillRect(-100, -100, 456, 712);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHeadlightPoolTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);

  // Soft twin headlight beam projection on asphalt
  const drawBeam = (cx: number) => {
    const grad = ctx.createRadialGradient(cx, 480, 4, cx, 240, 260);
    grad.addColorStop(0, 'rgba(235, 245, 255, 0.48)');
    grad.addColorStop(0.28, 'rgba(220, 238, 255, 0.22)');
    grad.addColorStop(0.7, 'rgba(190, 220, 255, 0.06)');
    grad.addColorStop(1, 'rgba(180, 210, 255, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - 12, 496);
    ctx.lineTo(cx - 102, 20);
    ctx.lineTo(cx + 102, 20);
    ctx.lineTo(cx + 12, 496);
    ctx.closePath();
    ctx.fill();
  };

  drawBeam(86);
  drawBeam(170);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFlameTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);

  const grad = ctx.createLinearGradient(64, 0, 64, 256);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.2, 'rgba(140, 225, 255, 0.95)');
  grad.addColorStop(0.55, 'rgba(35, 130, 255, 0.72)');
  grad.addColorStop(0.85, 'rgba(20, 60, 220, 0.25)');
  grad.addColorStop(1, 'rgba(10, 30, 150, 0)');

  ctx.save();
  ctx.translate(64, 128);
  ctx.scale(0.8, 1);
  ctx.beginPath();
  ctx.moveTo(0, -128);
  ctx.quadraticCurveTo(64, -20, 42, 124);
  ctx.lineTo(0, 128);
  ctx.lineTo(-42, 124);
  ctx.quadraticCurveTo(-64, -20, 0, -128);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDistanceSignTexture(metersLabel: string): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 160);
  ctx.fillStyle = '#0e5235';
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = '#e5ece8';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 136);

  ctx.fillStyle = '#f2f7f4';
  ctx.font = '700 72px "Oxanium", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(metersLabel, 256, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createRimSpokeTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.translate(128, 128);

  // Dark tire sidewall hint
  ctx.strokeStyle = '#181a20';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(0, 0, 114, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMetallicFlakeMap(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas(size, size);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  let seed = 7331;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 7200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.1;
    const v = Math.floor(88 + rand() * 150);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, r, r);
  }

  return configureTexture(canvas, false, maxAnisotropy, 6, 6);
}

export function createCheckpointBannerTexture(label: string): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(1024, 192);
  const grad = ctx.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, '#042f2e');
  grad.addColorStop(0.5, '#0b3b3c');
  grad.addColorStop(1, '#042f2e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 192);

  // Glowing horizontal frame borders
  ctx.fillStyle = '#2dd4bf';
  ctx.fillRect(0, 0, 1024, 12);
  ctx.fillRect(0, 180, 1024, 12);

  // Subtle side chevron accents
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
  ctx.lineWidth = 10;
  for (let i = 0; i < 3; i++) {
    const ox = 36 + i * 38;
    ctx.beginPath();
    ctx.moveTo(ox, 42);
    ctx.lineTo(ox + 26, 96);
    ctx.lineTo(ox, 150);
    ctx.stroke();

    const rx = 988 - i * 38;
    ctx.beginPath();
    ctx.moveTo(rx, 42);
    ctx.lineTo(rx - 26, 96);
    ctx.lineTo(rx, 150);
    ctx.stroke();
  }

  ctx.fillStyle = '#f0fdfa';
  ctx.font = '700 68px "Oxanium", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 512, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBoostPadTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);

  // Subtle dark translucent base strip
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, 'rgba(6, 182, 212, 0.05)');
  bg.addColorStop(0.5, 'rgba(14, 165, 233, 0.28)');
  bg.addColorStop(1, 'rgba(6, 182, 212, 0.05)');
  ctx.fillStyle = bg;
  ctx.fillRect(14, 0, 228, 512);

  // Side rails
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(14, 0, 10, 512);
  ctx.fillRect(232, 0, 10, 512);

  // Glowing forward chevrons (pointing up / -Z)
  for (let i = 0; i < 4; i++) {
    const cy = 72 + i * 124;
    const grad = ctx.createLinearGradient(0, cy - 38, 0, cy + 44);
    grad.addColorStop(0, '#ecfeff');
    grad.addColorStop(0.5, '#38bdf8');
    grad.addColorStop(1, 'rgba(14, 165, 233, 0.2)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(48, cy + 32);
    ctx.lineTo(128, cy - 32);
    ctx.lineTo(208, cy + 32);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createLampPoolTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.48)');
  grad.addColorStop(0.68, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLampConeTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(0.85, 'rgba(255, 255, 255, 0.04)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

