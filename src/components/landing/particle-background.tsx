"use client";

import { useEffect, useRef, useCallback } from "react";

/*
 * ParticleBackground — Scroll-driven canvas animation
 *
 * Particles are STATIC until the user scrolls. On scroll they move,
 * and when scrolling stops they decelerate and freeze in place.
 *
 * - 10+ different sizes (4px to 28px)
 * - Multiple shapes: rounded square, circle, diamond, hexagon, cross
 * - Brand CI colors: indigo, violet, blue, orange, cyan, emerald, slate
 * - z-[1] so it sits behind section content (z-[2])
 */

interface ParticleBackgroundProps {
  className?: string;
}

/* ── Brand CI color palette — diverse, distinguishable ── */
const COLORS = [
  { r: 79,  g: 70,  b: 229 },  // indigo-600
  { r: 99,  g: 102, b: 241 },  // indigo-500
  { r: 124, g: 58,  b: 237 },  // violet-500
  { r: 59,  g: 130, b: 246 },  // blue-500
  { r: 6,   g: 182, b: 212 },  // cyan-500
  { r: 249, g: 115, b: 22  },  // orange-500
  { r: 16,  g: 185, b: 129 },  // emerald-500
  { r: 139, g: 92,  b: 246 },  // violet-400
  { r: 67,  g: 56,  b: 202 },  // indigo-700
  { r: 148, g: 163, b: 184 },  // slate-400
];

/* ── Shape types ── */
const SHAPES = ["roundedRect", "circle", "diamond", "hexagon", "cross"] as const;
type Shape = (typeof SHAPES)[number];

/* ── Size tiers (10+ distinct sizes) ── */
const SIZE_TIERS = [4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28];

const DESKTOP_COUNT = 90;
const MOBILE_COUNT = 35;
const BASE_OPACITY = 0.18;
const SCROLL_FORCE = 2.5;
const FRICTION = 0.96;
const EDGE_FADE = 120; // px from edge where fade starts

function rand(a: number, b: number) { return Math.random() * (b - a) + a; }
function _lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
function pick<T>(arr: readonly T[]): T { return arr[Math.floor(Math.random() * arr.length)]; }

interface Particle {
  x: number;
  y: number;
  size: number;
  shape: Shape;
  vx: number;
  vy: number;
  r: number;
  g: number;
  b: number;
  opacity: number;
  rotation: number;
  rotSpeed: number;
}

function createParticle(w: number, h: number): Particle {
  const c = pick(COLORS);
  const size = pick(SIZE_TIERS);
  // Spawn inside the safe zone (away from edges) so they're visible from the start
  const margin = EDGE_FADE * 0.3;
  return {
    x: rand(margin, w - margin),
    y: rand(margin, h - margin),
    size,
    shape: pick(SHAPES),
    vx: 0,
    vy: 0,
    r: c.r,
    g: c.g,
    b: c.b,
    opacity: rand(BASE_OPACITY * 0.5, BASE_OPACITY) * (size > 16 ? 0.6 : 1),
    rotation: rand(0, Math.PI * 2),
    rotSpeed: rand(-0.02, 0.02),
  };
}

/* ── Shape draw functions ── */
function drawShape(ctx: CanvasRenderingContext2D, p: Particle) {
  const { x, y, size, shape, rotation } = p;
  const half = size * 0.5;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);

  switch (shape) {
    case "roundedRect": {
      const r = size * 0.25;
      ctx.beginPath();
      ctx.moveTo(-half + r, -half);
      ctx.lineTo(half - r, -half);
      ctx.quadraticCurveTo(half, -half, half, -half + r);
      ctx.lineTo(half, half - r);
      ctx.quadraticCurveTo(half, half, half - r, half);
      ctx.lineTo(-half + r, half);
      ctx.quadraticCurveTo(-half, half, -half, half - r);
      ctx.lineTo(-half, -half + r);
      ctx.quadraticCurveTo(-half, -half, -half + r, -half);
      ctx.closePath();
      break;
    }
    case "circle":
      ctx.beginPath();
      ctx.arc(0, 0, half, 0, Math.PI * 2);
      break;
    case "diamond":
      ctx.beginPath();
      ctx.moveTo(0, -half);
      ctx.lineTo(half, 0);
      ctx.lineTo(0, half);
      ctx.lineTo(-half, 0);
      ctx.closePath();
      break;
    case "hexagon": {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const px = Math.cos(angle) * half;
        const py = Math.sin(angle) * half;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
    case "cross": {
      const t = size * 0.2; // thickness
      ctx.beginPath();
      ctx.moveTo(-t, -half);
      ctx.lineTo(t, -half);
      ctx.lineTo(t, -t);
      ctx.lineTo(half, -t);
      ctx.lineTo(half, t);
      ctx.lineTo(t, t);
      ctx.lineTo(t, half);
      ctx.lineTo(-t, half);
      ctx.lineTo(-t, t);
      ctx.lineTo(-half, t);
      ctx.lineTo(-half, -t);
      ctx.lineTo(-t, -t);
      ctx.closePath();
      break;
    }
  }

  ctx.fill();
  ctx.restore();
}

export function ParticleBackground({ className = "" }: ParticleBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({
    particles: [] as Particle[],
    W: 0,
    H: 0,
    scrollDelta: 0,
    lastScrollY: 0,
    isVisible: true,
    raf: 0,
    needsRedraw: true,
    isMoving: false,
  });

  const isMobile = useCallback(() => window.innerWidth < 750, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const state = stateRef.current;

    function resize() {
      const rect = wrap!.getBoundingClientRect();
      state.W = rect.width;
      state.H = rect.height;
      canvas!.width = state.W * dpr;
      canvas!.height = state.H * dpr;
      canvas!.style.width = state.W + "px";
      canvas!.style.height = state.H + "px";
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      state.needsRedraw = true;
    }

    function spawn() {
      const count = isMobile() ? MOBILE_COUNT : DESKTOP_COUNT;
      state.particles = [];
      for (let i = 0; i < count; i++) {
        state.particles.push(createParticle(state.W, state.H));
      }
      state.needsRedraw = true;
    }

    /* ── Scroll: only source of motion ── */
    function onScroll() {
      const sy = window.scrollY || window.pageYOffset;
      state.scrollDelta = sy - state.lastScrollY;
      state.lastScrollY = sy;
      state.isMoving = true;

      // Apply scroll force to particles
      for (const p of state.particles) {
        // Larger particles move slower (parallax depth)
        const depthFactor = 1 - (p.size / 30) * 0.6;
        // Add some horizontal scatter based on scroll
        p.vy += state.scrollDelta * SCROLL_FORCE * depthFactor * -0.08;
        p.vx += state.scrollDelta * rand(-0.3, 0.3) * depthFactor;
        // Spin on scroll
        p.rotSpeed = state.scrollDelta * 0.001 * (Math.random() > 0.5 ? 1 : -1);
      }
    }

    /* ── Visibility ── */
    const observer = new IntersectionObserver(
      (entries) => { state.isVisible = entries[0].isIntersecting; },
      { threshold: 0.05 }
    );
    observer.observe(wrap);

    /* ── Radial vignette: bright center, fades to transparent at edges ── */
    function vignetteFade(p: Particle): number {
      const W = state.W;
      const H = state.H;
      // Normalize position to -1..1 from center
      const nx = (p.x - W * 0.5) / (W * 0.5);
      const ny = (p.y - H * 0.5) / (H * 0.5);
      // Elliptical distance from center (0 = center, 1 = edge)
      const dist = Math.sqrt(nx * nx + ny * ny);
      // Full opacity in center 35%, then smooth fade to 0 at edges
      if (dist <= 0.35) return 1;
      if (dist >= 1.0) return 0;
      const t = (dist - 0.35) / 0.65;
      return 1 - t * t; // quadratic ease-out for natural falloff
    }

    /* ── Render ── */
    function draw() {
      ctx!.clearRect(0, 0, state.W, state.H);

      for (const p of state.particles) {
        const fade = vignetteFade(p);
        const finalOpacity = p.opacity * fade;
        if (finalOpacity < 0.003) continue;
        ctx!.fillStyle = `rgba(${p.r},${p.g},${p.b},${finalOpacity.toFixed(3)})`;
        drawShape(ctx!, p);
      }
    }

    function tick() {
      state.raf = requestAnimationFrame(tick);
      if (!state.isVisible) return;

      let anyMoving = false;

      for (const p of state.particles) {
        // Apply friction — particles decelerate and stop
        p.vx *= FRICTION;
        p.vy *= FRICTION;
        p.rotSpeed *= 0.98;

        // Stop if velocity is negligible
        if (Math.abs(p.vx) < 0.01) p.vx = 0;
        if (Math.abs(p.vy) < 0.01) p.vy = 0;

        if (p.vx !== 0 || p.vy !== 0) {
          anyMoving = true;
          p.x += p.vx;
          p.y += p.vy;
          p.rotation += p.rotSpeed;

          // Soft respawn: if fully outside, respawn at opposite edge inside fade zone
          if (p.x < -p.size * 2) p.x = state.W - EDGE_FADE * 0.5;
          if (p.x > state.W + p.size * 2) p.x = EDGE_FADE * 0.5;
          if (p.y < -p.size * 2) p.y = state.H - EDGE_FADE * 0.5;
          if (p.y > state.H + p.size * 2) p.y = EDGE_FADE * 0.5;
        }
      }

      // Only redraw if something is moving or first paint
      if (anyMoving || state.needsRedraw) {
        draw();
        state.needsRedraw = false;
        state.isMoving = anyMoving;
      }
    }

    /* ── Init ── */
    state.lastScrollY = window.scrollY || window.pageYOffset;
    resize();
    spawn();
    draw(); // Initial static paint

    function handleResize() {
      resize();
      spawn();
    }

    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    state.raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(state.raf);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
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