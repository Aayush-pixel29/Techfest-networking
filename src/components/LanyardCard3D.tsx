import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import QRCode from 'qrcode';
import {
  Camera,
  Copy,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Send,
} from 'lucide-react';
import type { PrivateProfile } from '../shared/campus';

export interface CardTheme {
  id: string;
  label: string;
  bgTop: string;
  bgBottom: string;
  accent: string;
  accent2?: string;
  topoStroke: string;
  inkBack: string;
  backBg: string;
}

export const CARD_THEMES: CardTheme[] = [
  {
    id: 'insta-chroma',
    label: 'Insta Chromatic',
    bgTop: '#120E14',
    bgBottom: '#050507',
    accent: '#F58529',
    accent2: '#DD2A7B',
    topoStroke: 'rgba(221, 42, 123, 0.16)',
    inkBack: '#120E14',
    backBg: '#FAF8F5',
  },
  {
    id: 'neo-acid',
    label: 'Neo-Brutal Acid',
    bgTop: '#11120E',
    bgBottom: '#060705',
    accent: '#D9F99D',
    accent2: '#FF2E93',
    topoStroke: 'rgba(217, 249, 157, 0.16)',
    inkBack: '#09090B',
    backBg: '#F6F7F2',
  },
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    bgTop: '#141311',
    bgBottom: '#080807',
    accent: '#EAB308',
    topoStroke: 'rgba(234, 179, 8, 0.14)',
    inkBack: '#141311',
    backBg: '#F6F5F0',
  },
  {
    id: 'forest-mint',
    label: 'Alpine Emerald',
    bgTop: '#0D1714',
    bgBottom: '#060B09',
    accent: '#34D399',
    topoStroke: 'rgba(52, 211, 153, 0.14)',
    inkBack: '#0B281E',
    backBg: '#F3F7F4',
  },
  {
    id: 'carbon-cobalt',
    label: 'Carbon Cobalt',
    bgTop: '#0E131D',
    bgBottom: '#06080D',
    accent: '#60A5FA',
    topoStroke: 'rgba(96, 165, 250, 0.16)',
    inkBack: '#0F2242',
    backBg: '#F3F6FA',
  },
];

interface LanyardCard3DProps {
  profile: PrivateProfile;
  isOwn?: boolean;
  onUploadPhoto?: (file: File) => void;
  onRotateQr?: () => Promise<void>;
  onCopyLink?: () => void;
  onPing?: (target: PrivateProfile) => void;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function formatSocialDisplay(url: string): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/+|\/+$/g, '');
    if (u.hostname.includes('instagram.com') && path) return `@${path}`;
    if (u.hostname.includes('github.com') && path) return `github.com/${path}`;
    if (u.hostname.includes('linkedin.com') && path) return `in/${path.replace(/^in\//, '')}`;
    return `${u.hostname.replace(/^www\./, '')}/${path}`;
  } catch {
    return url;
  }
}

function drawTopographicContours(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  strokeStyle: string
) {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 2.2;
  // Organic topographic elevation rings (inspired by Powai / IITB hill contours)
  const centers = [
    { x: W * 0.88, y: H * 0.22, rings: 9, step: 46 },
    { x: W * 0.12, y: H * 0.78, rings: 8, step: 52 },
  ];
  for (const c of centers) {
    for (let r = 1; r <= c.rings; r++) {
      const baseR = r * c.step;
      ctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.05; a += 0.12) {
        const wobble =
          Math.sin(a * 3 + r * 0.6) * 18 + Math.cos(a * 2 - r * 0.4) * 14;
        const px = c.x + Math.cos(a) * (baseR + wobble);
        const py = c.y + Math.sin(a) * (baseR * 1.18 + wobble);
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();
}

async function drawFrontTexture(
  profile: PrivateProfile,
  theme: CardTheme
): Promise<HTMLCanvasElement> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }
  const W = 1024;
  const H = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Matte architectural substrate with theme-integrated deep tones
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, theme.bgTop);
  bgGrad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Topographic elevation contour lines
  drawTopographicContours(ctx, W, H, theme.topoStroke);

  // Lanyard slot cutout at top center
  ctx.fillStyle = '#030304';
  ctx.beginPath();
  ctx.roundRect(W / 2 - 96, 46, 192, 34, 17);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Top chromatic accent ribbon (Instagram / Neo-Brutalist foil strip)
  const ribbonGrad = ctx.createLinearGradient(0, 0, W, 0);
  ribbonGrad.addColorStop(0, theme.accent);
  ribbonGrad.addColorStop(1, theme.accent2 || theme.accent);
  ctx.fillStyle = ribbonGrad;
  ctx.fillRect(0, 0, W, 16);

  // Neo-Brutalist tilted stamp badge at top right
  ctx.save();
  ctx.translate(W - 180, 155);
  ctx.rotate(0.08);
  ctx.fillStyle = '#000000';
  ctx.fillRect(-92, -26, 196, 62);
  ctx.fillStyle = theme.accent2 || theme.accent;
  ctx.fillRect(-100, -34, 196, 62);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4;
  ctx.strokeRect(-100, -34, 196, 62);
  ctx.fillStyle = '#050507';
  ctx.font = '800 30px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText("IITB '26", -2, -2);
  ctx.restore();

  // "Hello I'm" editorial kicker
  ctx.fillStyle = 'rgba(244,245,246,0.72)';
  ctx.font = '600 40px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText("Hello I'm", 78, 185);

  // HUGE expressive Name (Bricolage Grotesque)
  const nameText = profile.name || 'Techfest Builder';
  let nameSize = 118;
  ctx.font = `800 ${nameSize}px "Bricolage Grotesque", "Instrument Sans", sans-serif`;
  while (ctx.measureText(nameText).width > W - 156 && nameSize > 62) {
    nameSize -= 6;
    ctx.font = `800 ${nameSize}px "Bricolage Grotesque", "Instrument Sans", sans-serif`;
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(nameText, 76, 300);

  // Designation in chosen Accent color (Gold / Emerald / Electric / Signal / Crimson)
  ctx.fillStyle = theme.accent;
  ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(profile.designation || 'Builder', W - 78, 360);

  // Giant bold poster typography behind/across the lower card (like the reference!)
  const posterWord = (profile.designation || profile.workshop || 'TECHFEST').toUpperCase();
  const posterParts = posterWord.split(/\s+/).slice(0, 2);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '800 132px "Instrument Sans", sans-serif';
  ctx.fillStyle = theme.accent;
  ctx.globalAlpha = 0.92;
  ctx.fillText(posterParts[0] || 'TECHFEST', W / 2, 1080, W - 90);
  if (posterParts[1]) {
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 4;
    ctx.strokeText(posterParts[1], W / 2, 1215, W - 90);
  }
  ctx.restore();

  // Hero Portrait Photo (large centered portrait like the reference ID card!)
  const photoImg = await loadImage(profile.photo_data);
  if (photoImg) {
    const frameW = 700;
    const frameH = 740;
    const fx = (W - frameW) / 2;
    const fy = 435;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(fx, fy, frameW, frameH, 42);
    ctx.clip();

    // Cover-fit image
    const scale = Math.max(frameW / photoImg.width, frameH / photoImg.height);
    const dw = photoImg.width * scale;
    const dh = photoImg.height * scale;
    ctx.drawImage(photoImg, fx + (frameW - dw) / 2, fy + (frameH - dh) / 2, dw, dh);

    // Sleek dark vignette fade at bottom of photo
    const fade = ctx.createLinearGradient(0, fy + frameH * 0.55, 0, fy + frameH);
    fade.addColorStop(0, 'rgba(9,10,12,0)');
    fade.addColorStop(1, 'rgba(9,10,12,0.88)');
    ctx.fillStyle = fade;
    ctx.fillRect(fx, fy, frameW, frameH);
    ctx.restore();

    // Subtle accent border around portrait
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(fx, fy, frameW, frameH, 42);
    ctx.stroke();

    // Re-draw sleek translucent role stamp over bottom edge of photo
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '800 92px "Instrument Sans", sans-serif';
    ctx.fillStyle = theme.accent;
    ctx.fillText(posterParts[0] || 'BUILDER', W / 2, fy + frameH - 42, W - 120);
    ctx.restore();
  } else {
    // Architectural monogram avatar when no photo uploaded yet
    const initials = nameText
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
    ctx.save();
    ctx.fillStyle = '#15181C';
    ctx.beginPath();
    ctx.roundRect(212, 465, 600, 560, 48);
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#F4F5F6';
    ctx.font = '700 210px "Instrument Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials || 'TF', W / 2, 745);
    ctx.restore();
  }

  // Bottom clean bar: College / Workshop & Pass Serial (NO location clutter)
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(76, H - 210, W - 152, 2);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 36px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    (profile.college || profile.workshop || 'IIT BOMBAY TECHFEST').slice(0, 28),
    76,
    H - 135
  );

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '500 28px "JetBrains Mono", monospace';
  ctx.fillText(`IITB TECHFEST · ${profile.workshop.toUpperCase()}`, 76, H - 84);

  ctx.textAlign = 'right';
  ctx.fillStyle = theme.accent;
  ctx.font = '600 30px "JetBrains Mono", monospace';
  ctx.fillText(`#${profile.pass_serial}`, W - 76, H - 135);

  // Subtle metallic frame line
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  return canvas;
}

async function drawBackTexture(
  profile: PrivateProfile,
  theme: CardTheme,
  qrDataUrl: string,
  isOwn: boolean
): Promise<HTMLCanvasElement> {
  const W = 1024;
  const H = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Crisp architectural matte off-white back with subtle topographic watermark
  ctx.fillStyle = theme.backBg;
  ctx.fillRect(0, 0, W, H);
  drawTopographicContours(ctx, W, H, 'rgba(17, 24, 39, 0.055)');

  // Lanyard slot cutout at top center
  ctx.fillStyle = '#181B1F';
  ctx.beginPath();
  ctx.roundRect(W / 2 - 96, 46, 192, 34, 17);
  ctx.fill();

  // Circular mini-avatar on left + Name & Role on right
  const cx = 210;
  const cy = 275;
  const radius = 118;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 8, 0, Math.PI * 2);
  ctx.fillStyle = theme.inkBack;
  ctx.fill();
  ctx.restore();

  const photoImg = await loadImage(profile.photo_data);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  if (photoImg) {
    const scale = Math.max((radius * 2) / photoImg.width, (radius * 2) / photoImg.height);
    const dw = photoImg.width * scale;
    const dh = photoImg.height * scale;
    ctx.drawImage(photoImg, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 84px "Instrument Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(profile.name.slice(0, 2).toUpperCase(), cx, cy + 4);
  }
  ctx.restore();

  // Vertical hairline separator next to avatar
  ctx.fillStyle = 'rgba(17,24,39,0.22)';
  ctx.fillRect(365, 175, 4, 200);

  // Name & Designation on right
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.inkBack;
  let backNameSize = 64;
  ctx.font = `700 ${backNameSize}px "Instrument Sans", sans-serif`;
  while (ctx.measureText(profile.name).width > W - 440 && backNameSize > 42) {
    backNameSize -= 4;
    ctx.font = `700 ${backNameSize}px "Instrument Sans", sans-serif`;
  }
  ctx.fillText(profile.name, 400, 255);

  ctx.fillStyle = '#374151';
  ctx.font = '600 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(profile.designation, 400, 312);

  if (profile.college) {
    ctx.fillStyle = '#6B7280';
    ctx.font = '500 28px "JetBrains Mono", monospace';
    ctx.fillText(profile.college.slice(0, 26), 400, 360);
  }

  // "About Me" section (replaces location clutter!)
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.inkBack;
  ctx.font = '700 52px "Instrument Sans", sans-serif';
  ctx.fillText('About Me', W / 2, 520);

  ctx.fillStyle = '#374151';
  ctx.font = '500 36px "Plus Jakarta Sans", sans-serif';
  const aboutLines = wrapLines(ctx, profile.why_here || 'Building at IIT Bombay Techfest', W - 180, 4);
  aboutLines.forEach((line, i) => {
    ctx.fillText(line, W / 2, 595 + i * 54);
  });

  // Clean divider line
  ctx.fillStyle = 'rgba(17,24,39,0.16)';
  ctx.fillRect(92, 835, W - 184, 3);

  // "Connect to me" + SCAN ME + QR Code (exactly like the reference!)
  ctx.fillStyle = theme.inkBack;
  ctx.font = '700 50px "Instrument Sans", sans-serif';
  ctx.fillText(isOwn ? 'Connect to me' : 'Verified Connection', W / 2, 925);

  if (isOwn && qrDataUrl) {
    // Left side: bold stacked "SCAN ME"
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.inkBack;
    ctx.font = '800 96px "Instrument Sans", sans-serif';
    ctx.fillText('SCAN', 105, 1105);
    ctx.font = '800 154px "Instrument Sans", sans-serif';
    ctx.fillText('ME', 105, 1255);

    // Right side: crisp framed QR code
    const qrImg = await loadImage(qrDataUrl);
    const qrSize = 370;
    const qx = W - 105 - qrSize;
    const qy = 975;

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(qx - 22, qy - 22, qrSize + 44, qrSize + 44, 34);
    ctx.fill();
    ctx.strokeStyle = theme.inkBack;
    ctx.lineWidth = 8;
    ctx.stroke();

    if (qrImg) {
      ctx.drawImage(qrImg, qx, qy, qrSize, qrSize);
    }
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#059669';
    ctx.font = '700 42px "JetBrains Mono", monospace';
    ctx.fillText('● MET IN PERSON AT IITB', W / 2, 1080);

    ctx.fillStyle = '#374151';
    ctx.font = '600 36px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Track: ${profile.workshop}`, W / 2, 1165);
    ctx.fillText(`Connections: ${profile.connection_count}`, W / 2, 1225);
  }

  // Bottom contact / social strip
  const socialText = formatSocialDisplay(profile.social_url);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#111827';
  ctx.font = '600 34px "JetBrains Mono", monospace';
  ctx.fillText(socialText || `LOOKING FOR: ${profile.looking_for.toUpperCase()}`, W / 2, H - 125);

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillText(`LOOKING FOR: ${profile.looking_for.toUpperCase()} · #${profile.pass_serial}`, W / 2, H - 72);

  return canvas;
}

export function LanyardCard3D({
  profile,
  isOwn = false,
  onUploadPhoto,
  onRotateQr,
  onCopyLink,
  onPing,
}: LanyardCard3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [themeId, setThemeId] = useState<string>(
    () => localStorage.getItem('tf_card_theme') || 'insta-chroma'
  );
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [isBack, setIsBack] = useState(false);
  const [rotatingQr, setRotatingQr] = useState(false);

  const theme = CARD_THEMES.find((t) => t.id === themeId) ?? CARD_THEMES[0];

  // Shared animation refs for smooth 360° drag + inertia + flip
  const rotRef = useRef({
    ry: 0,
    rx: 0,
    targetRy: 0,
    targetRx: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const frontMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const backMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);

  const shareUrl = profile.connect_code
    ? `${window.location.origin}/?c=${profile.connect_code}`
    : '';

  useEffect(() => {
    if (!shareUrl) return;
    QRCode.toDataURL(shareUrl, {
      width: 420,
      margin: 1,
      color: { dark: '#090A0B', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(console.error);
  }, [shareUrl]);

  // Initialize Three.js WebGL 3D Lanyard Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 340;
    const height = 470;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 0.15, 7.6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio 3-point lighting for holographic metallic sheen
    const ambient = new THREE.AmbientLight(0xffffff, 1.35);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.8);
    keyLight.position.set(4, 6, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-5, 3, -5);
    scene.add(rimLight);

    const holoLight = new THREE.PointLight(0xfacc15, 1.4, 18);
    holoLight.position.set(2.5, -2, 5);
    scene.add(holoLight);

    // Pivot group hanging from the top clasp
    const cardGroup = new THREE.Group();
    scene.add(cardGroup);

    // 1. Metallic Lanyard Strap + Key-Ring + Lobster Clasp
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      metalness: 0.92,
      roughness: 0.18,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: 0x181b1f,
      roughness: 0.85,
      metalness: 0.1,
    });

    // Top fabric lanyard strap
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.1, 0.05), strapMat);
    strap.position.set(0, 2.75, 0);
    cardGroup.add(strap);

    // Metal key-ring torus
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 16, 48), metalMat);
    ring.position.set(0, 2.15, 0);
    cardGroup.add(ring);

    // Metal clasp barrel connecting ring to card slot
    const clasp = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.42, 20), metalMat);
    clasp.position.set(0, 1.82, 0);
    cardGroup.add(clasp);

    // 2. Physical 3D ID Card Body (Box with distinct front/back iridescent materials)
    const cardW = 2.38;
    const cardH = 3.72;
    const cardD = 0.065;

    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0x272a30,
      metalness: 0.78,
      roughness: 0.28,
    });

    const frontMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.16,
      iridescence: 0.65,
      iridescenceIOR: 1.35,
    });

    const backMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.06,
      clearcoat: 0.7,
      clearcoatRoughness: 0.24,
      iridescence: 0.25,
    });

    frontMatRef.current = frontMat;
    backMatRef.current = backMat;

    const cardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cardW, cardH, cardD),
      [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, backMat]
    );
    cardMesh.position.set(0, -0.15, 0);
    cardGroup.add(cardMesh);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const r = rotRef.current;

      // Smooth damped interpolation
      r.ry += (r.targetRy - r.ry) * 0.12;
      r.rx += (r.targetRx - r.rx) * 0.12;

      // Subtle living pendulum sway when idle
      const idleSwayY = r.dragging ? 0 : Math.sin(t * 1.35) * 0.045;
      const idleSwayZ = r.dragging ? 0 : Math.cos(t * 1.1) * 0.015;

      cardGroup.rotation.y = r.ry + idleSwayY;
      cardGroup.rotation.x = r.rx;
      cardGroup.rotation.z = idleSwayZ;

      holoLight.position.x = Math.sin(t * 1.6) * 3.5;
      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 340;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, []);

  // Re-render crisp HD canvas textures whenever profile, photo, theme, or QR changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [frontCanvas, backCanvas] = await Promise.all([
        drawFrontTexture(profile, theme),
        drawBackTexture(profile, theme, qrDataUrl, isOwn),
      ]);
      if (cancelled) return;

      if (frontMatRef.current) {
        const tex = new THREE.CanvasTexture(frontCanvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        frontMatRef.current.map?.dispose();
        frontMatRef.current.map = tex;
        frontMatRef.current.needsUpdate = true;
      }

      if (backMatRef.current) {
        const tex = new THREE.CanvasTexture(backCanvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        backMatRef.current.map?.dispose();
        backMatRef.current.map = tex;
        backMatRef.current.needsUpdate = true;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [profile, theme, qrDataUrl, isOwn]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    rotRef.current.dragging = true;
    rotRef.current.lastX = e.clientX;
    rotRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rotRef.current.dragging) return;
    const dx = e.clientX - rotRef.current.lastX;
    const dy = e.clientY - rotRef.current.lastY;
    rotRef.current.lastX = e.clientX;
    rotRef.current.lastY = e.clientY;

    rotRef.current.targetRy += dx * 0.013;
    rotRef.current.targetRx = Math.max(
      -0.38,
      Math.min(0.38, rotRef.current.targetRx + dy * 0.008)
    );
  };

  const handlePointerUp = () => {
    if (!rotRef.current.dragging) return;
    rotRef.current.dragging = false;
    rotRef.current.targetRx = 0;
    const snapped = Math.round(rotRef.current.targetRy / Math.PI) * Math.PI;
    rotRef.current.targetRy = snapped;
    setIsBack(Math.abs(Math.round(snapped / Math.PI) % 2) === 1);
  };

  const handleFlip = () => {
    const next = Math.round(rotRef.current.targetRy / Math.PI) * Math.PI + Math.PI;
    rotRef.current.targetRy = next;
    rotRef.current.targetRx = 0;
    setIsBack(Math.abs(Math.round(next / Math.PI) % 2) === 1);
  };

  const handleSelectTheme = (id: string) => {
    setThemeId(id);
    localStorage.setItem('tf_card_theme', id);
  };

  const handleRotateClick = async () => {
    if (!onRotateQr || rotatingQr) return;
    setRotatingQr(true);
    try {
      await onRotateQr();
    } finally {
      window.setTimeout(() => setRotatingQr(false), 300);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
      {/* Live WebGL 3D Lanyard Stage */}
      <div
        ref={mountRef}
        style={{
          width: '100%',
          height: 470,
          touchAction: 'none',
          cursor: 'grab',
          position: 'relative',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleFlip}
      />

      <div className="font-mono" style={{ fontSize: 10, color: '#8E95A0', letterSpacing: '0.08em' }}>
        DRAG TO SPIN 360° · DOUBLE-TAP TO FLIP
      </div>

      {/* Black + Color Integration Swatches */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {CARD_THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => handleSelectTheme(t.id)}
            title={t.label}
            style={{
              width: 24,
              height: 24,
              borderRadius: 999,
              background: t.accent,
              border: themeId === t.id ? '2.5px solid #FFFFFF' : '2px solid #23272D',
              transform: themeId === t.id ? 'scale(1.15)' : 'scale(1)',
              transition: 'transform 140ms ease',
            }}
          />
        ))}
      </div>

      {/* Tactile Action Controls */}
      <div style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 340 }}>
        <button type="button" className="btn btn-surface" style={{ flex: 1 }} onClick={handleFlip}>
          <RotateCcw size={14} />
          {isBack ? 'Front Face' : isOwn ? 'Flip to QR' : 'Flip Back'}
        </button>

        {isOwn && onCopyLink && (
          <button type="button" className="btn btn-signal" style={{ flex: 1 }} onClick={onCopyLink}>
            <Copy size={14} /> Share QR
          </button>
        )}

        {!isOwn && onPing && (
          <button
            type="button"
            className="btn btn-signal"
            style={{ flex: 1 }}
            onClick={() => onPing(profile)}
          >
            <Send size={14} /> Ping
          </button>
        )}
      </div>

      {isOwn ? (
        <div style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 340 }}>
          <button
            type="button"
            className="btn btn-surface"
            style={{ flex: 1, fontSize: 12 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Camera size={13} /> {profile.photo_data ? 'Change Photo' : 'Add Photo'}
          </button>
          <button
            type="button"
            className="btn btn-surface"
            style={{ flex: 1, fontSize: 12 }}
            onClick={handleRotateClick}
            disabled={rotatingQr}
          >
            <RefreshCw size={13} /> Rotate QR
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f && onUploadPhoto) onUploadPhoto(f);
              e.target.value = '';
            }}
          />
        </div>
      ) : (
        profile.social_url && (
          <a
            href={profile.social_url}
            target="_blank"
            rel="noreferrer noopener"
            className="btn btn-surface"
            style={{ width: '100%', maxWidth: 340, textDecoration: 'none' }}
          >
            <ExternalLink size={14} /> Open Social Profile
          </a>
        )
      )}
    </div>
  );
}
