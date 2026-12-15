"use client";

import { useEffect, useRef, useCallback } from "react";

/*
 * HeroLogoWave — Scroll-driven symbol passage animation.
 *
 * The brand symbol (top 58% of logo.png = abstract A-swoosh, no text)
 * travels along a curved bezier path through the hero section.
 *
 * - Enters from lower-left
 * - Sweeps across the lower-mid region on a smooth curve
 * - Exits toward the right
 * - Scroll position maps directly to path position
 * - Subtle trailing-edge pixel shedding (very restrained)
 * - Symbol always reads as one cohesive shape
 *
 * Sits behind all hero content at z-[1].
 */

interface HeroLogoWaveProps {
  className?: string;
}

/* ── Config ── */
const SYMBOL_CROP = 0.58;       // only use top 58% of logo (symbol mark, no text)
const SYMBOL_SCALE = 0.28;      // symbol size relative to image — impactful but not dominating
const SYMBOL_SCALE_M = 0.18;    // mobile
const OPACITY_MAX = 0.38;       // max opacity — behind content, never dominating
const TRAIL_COUNT = 12;         // number of trailing pixel fragments
const TRAIL_COUNT_M = 6;        // mobile

function rand(a: number, b: number) { return Math.random() * (b - a) + a; }

/* Cubic bezier evaluation: P0*(1-t)^3 + P1*3*(1-t)^2*t + P2*3*(1-t)*t^2 + P3*t^3 */
function cubicBezier(
  t: number,
  p0x: number, p0y: number,
  p1x: number, p1y: number,
  p2x: number, p2y: number,
  p3x: number, p3y: number
): [number, number] {
  const u = 1 - t;
  const u2 = u * u;
  const u3 = u2 * u;
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    u3 * p0x + 3 * u2 * t * p1x + 3 * u * t2 * p2x + t3 * p3x,
    u3 * p0y + 3 * u2 * t * p1y + 3 * u * t2 * p2y + t3 * p3y,
  ];
}

/* Smoothstep for smooth transitions */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

interface TrailFragment {
  // Offset from symbol center
  ox: number;
  oy: number;
  // Pixel color from logo
  r: number;
  g: number;
  b: number;
  // Animation params
  size: number;
  phase: number;
  speed: number;
  driftAngle: number;
  driftDist: number;
}

export function HeroLogoWave({ className = "" }: HeroLogoWaveProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({
    symImg: null as HTMLCanvasElement | null,  // pre-rendered cropped symbol
    symW: 0,
    symH: 0,
    W: 0,
    H: 0,
    scroll: 0,
    smoothScroll: 0,
    mx: 0,
    my: 0,
    smx: 0,
    smy: 0,
    raf: 0,
    vis: true,
    ready: false,
    trails: [] as TrailFragment[],
  });

  const isMobile = useCallback(() => window.innerWidth < 750, []);

  useEffect(() => {
    const cvs = canvasRef.current;
    const wrp = wrapRef.current;
    if (!cvs || !wrp) return;
    const ctx = cvs.getContext("2d", { alpha: true });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const s = stateRef.current;

    function resize() {
      const r = wrp!.getBoundingClientRect();
      s.W = r.width;
      s.H = r.height;
      cvs!.width = s.W * dpr;
      cvs!.height = s.H * dpr;
      cvs!.style.width = s.W + "px";
      cvs!.style.height = s.H + "px";
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function loadSymbol() {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const mobile = isMobile();
        const sc = mobile ? SYMBOL_SCALE_M : SYMBOL_SCALE;
        const cropH = Math.floor(img.height * SYMBOL_CROP);

        // Create pre-rendered cropped & scaled symbol canvas
        const symCanvas = document.createElement("canvas");
        const sW = Math.floor(img.width * sc);
        const sH = Math.floor(cropH * sc);
        symCanvas.width = sW;
        symCanvas.height = sH;
        const symCtx = symCanvas.getContext("2d")!;
        // Draw only the symbol portion, scaled
        symCtx.drawImage(img, 0, 0, img.width, cropH, 0, 0, sW, sH);

        s.symImg = symCanvas;
        s.symW = sW;
        s.symH = sH;

        // Sample some edge pixels for trail fragments
        const trailCount = mobile ? TRAIL_COUNT_M : TRAIL_COUNT;
        const imgData = symCtx.getImageData(0, 0, sW, sH);
        const d = imgData.data;
        s.trails = [];

        // Find non-transparent edge pixels (right side of symbol for trailing)
        const edgePixels: { x: number; y: number; r: number; g: number; b: number }[] = [];
        for (let y = 0; y < sH; y += 3) {
          for (let x = Math.floor(sW * 0.4); x < sW; x += 3) {
            const i = (y * sW + x) * 4;
            if (d[i + 3] > 60 && (d[i] > 30 || d[i + 1] > 30 || d[i + 2] > 30)) {
              edgePixels.push({ x, y, r: d[i], g: d[i + 1], b: d[i + 2] });
            }
          }
        }

        // Pick random edge pixels for trail fragments
        for (let i = 0; i < trailCount && edgePixels.length > 0; i++) {
          const idx = Math.floor(Math.random() * edgePixels.length);
          const ep = edgePixels[idx];
          s.trails.push({
            ox: ep.x - sW * 0.5,
            oy: ep.y - sH * 0.5,
            r: ep.r,
            g: ep.g,
            b: ep.b,
            size: rand(1.5, 3.5),
            phase: rand(0, Math.PI * 2),
            speed: rand(0.5, 1.5),
            driftAngle: rand(-0.6, 0.6),
            driftDist: rand(8, 25),
          });
        }

        s.ready = true;
      };
      img.src = "/adflow-logo.png";
    }

    function updateScroll() {
      const rect = wrp!.getBoundingClientRect();
      const sectionTop = rect.top + window.scrollY;
      const vh = window.innerHeight;
      const scrolled = window.scrollY + vh - sectionTop;
      const total = rect.height + vh;
      s.scroll = Math.max(0, Math.min(1, scrolled / total));
    }

    function onMouseMove(e: MouseEvent) {
      const r = wrp!.getBoundingClientRect();
      s.mx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      s.my = ((e.clientY - r.top) / r.height - 0.5) * 2;
    }

    const obs = new IntersectionObserver(
      ([e]) => { s.vis = e.isIntersecting; },
      { threshold: 0.01 }
    );
    obs.observe(wrp);

    function tick(now: number) {
      s.raf = requestAnimationFrame(tick);
      if (!s.vis || !s.ready || !s.symImg) return;

      updateScroll();
      ctx!.clearRect(0, 0, s.W, s.H);

      // Smooth scroll interpolation for elastic cinematic feel
      s.smoothScroll += (s.scroll - s.smoothScroll) * 0.06;
      const progress = s.smoothScroll;

      // Smooth mouse
      s.smx += (s.mx - s.smx) * 0.02;
      s.smy += (s.my - s.smy) * 0.02;

      // ── Curved motion path (cubic bezier) ──
      // The symbol enters from lower-left, curves through mid-lower area, exits right
      // Path extends beyond visible area so symbol enters/exits smoothly
      const W = s.W;
      const H = s.H;

      // Path control points (relative to section dimensions)
      // P0: start — off-screen lower-left
      const p0x = -s.symW * 1.2;
      const p0y = H * 0.78;
      // P1: first control — lower-left area, pulling curve upward
      const p1x = W * 0.2;
      const p1y = H * 0.55;
      // P2: second control — mid-right area
      const p2x = W * 0.7;
      const p2y = H * 0.48;
      // P3: end — off-screen right
      const p3x = W + s.symW * 1.2;
      const p3y = H * 0.62;

      // Get symbol center position on the bezier curve
      const [cx, cy] = cubicBezier(progress, p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y);

      // Subtle mouse parallax
      const parallaxX = s.smx * 5;
      const parallaxY = s.smy * 3;

      const _drawX = cx - s.symW * 0.5 + parallaxX;
      const _drawY = cy - s.symH * 0.5 + parallaxY;

      // ── Opacity: fade in as entering, full in middle, fade out as leaving ──
      // Smooth entry (0 → 0.15) and exit (0.85 → 1.0)
      const entryOp = smoothstep(0.0, 0.18, progress);
      const exitOp = 1 - smoothstep(0.82, 1.0, progress);
      const baseOpacity = entryOp * exitOp * OPACITY_MAX;

      if (baseOpacity < 0.005) return; // nothing to draw

      // ── Slight rotation along path for natural feel ──
      // Calculate tangent direction from nearby bezier points
      const dt = 0.005;
      const [ax, ay] = cubicBezier(Math.max(0, progress - dt), p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y);
      const [bx, by] = cubicBezier(Math.min(1, progress + dt), p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y);
      const angle = Math.atan2(by - ay, bx - ax) * 0.15; // very subtle rotation, 15% of tangent angle

      // ── Draw symbol ──
      ctx!.save();
      ctx!.globalAlpha = baseOpacity;
      ctx!.translate(cx + parallaxX, cy + parallaxY);
      ctx!.rotate(angle);
      ctx!.drawImage(s.symImg!, -s.symW * 0.5, -s.symH * 0.5);
      ctx!.restore();

      // ── Trailing pixel fragments ──
      // Small fragments shed from the trailing edge, drift backward
      const t = now * 0.001;

      // Direction of travel (for trailing)
      const travelDirX = bx - ax;
      const travelDirY = by - ay;
      const travelLen = Math.sqrt(travelDirX * travelDirX + travelDirY * travelDirY) || 1;
      const tdx = travelDirX / travelLen;
      const tdy = travelDirY / travelLen;

      // Trail visibility: strongest in the middle of the passage
      const trailIntensity = entryOp * exitOp;

      for (const tr of s.trails) {
        if (trailIntensity < 0.05) continue;

        // Fragment position: behind the symbol along travel direction
        const drift = Math.sin(t * tr.speed + tr.phase) * 0.5 + 0.5; // 0-1 pulsing
        const trailDist = tr.driftDist * (0.5 + drift * 0.5);

        // Position: offset from symbol center, then drift backward along travel direction
        const fx = cx + tr.ox * Math.cos(angle) - tr.oy * Math.sin(angle);
        const fy = cy + tr.ox * Math.sin(angle) + tr.oy * Math.cos(angle);
        const px = fx - tdx * trailDist + Math.sin(t * tr.speed * 0.7 + tr.phase) * 4;
        const py = fy - tdy * trailDist + Math.cos(t * tr.speed * 0.5 + tr.phase * 1.3) * 3;

        // Opacity: fade with distance and overall trail intensity
        const fragOp = trailIntensity * (1 - drift * 0.6) * OPACITY_MAX * 0.7;
        if (fragOp < 0.005) continue;

        // Draw small rounded square
        const sz = tr.size;
        const half = sz * 0.5;
        const rd = sz * 0.2;
        const bpx = px + parallaxX - half;
        const bpy = py + parallaxY - half;

        ctx!.globalAlpha = fragOp;
        ctx!.fillStyle = `rgb(${tr.r},${tr.g},${tr.b})`;
        ctx!.beginPath();
        ctx!.moveTo(bpx + rd, bpy);
        ctx!.lineTo(bpx + sz - rd, bpy);
        ctx!.quadraticCurveTo(bpx + sz, bpy, bpx + sz, bpy + rd);
        ctx!.lineTo(bpx + sz, bpy + sz - rd);
        ctx!.quadraticCurveTo(bpx + sz, bpy + sz, bpx + sz - rd, bpy + sz);
        ctx!.lineTo(bpx + rd, bpy + sz);
        ctx!.quadraticCurveTo(bpx, bpy + sz, bpx, bpy + sz - rd);
        ctx!.lineTo(bpx, bpy + rd);
        ctx!.quadraticCurveTo(bpx, bpy, bpx + rd, bpy);
        ctx!.closePath();
        ctx!.fill();
      }

      ctx!.globalAlpha = 1;
    }

    /* ── Init ── */
    resize();
    loadSymbol();

    function handleResize() {
      resize();
      loadSymbol();
    }

    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", updateScroll, { passive: true });
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    s.raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(s.raf);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", updateScroll);
      window.removeEventListener("mousemove", onMouseMove);
      obs.disconnect();
    };
  }, [isMobile]);

  return (
    <div
      ref={wrapRef}
      className={`absolute inset-0 z-[1] pointer-events-none ${className}`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
