"use client";

import { useEffect, useRef } from "react";

/*
 * KineticWaveCanvas — Always-on wave background for hero section.
 *
 * 4 colored waves animate continuously. Mouse enhances with swirl.
 * Contained in hero section (absolute, not fixed).
 * Bottom fade-out gradient for clean transition to next section.
 */

interface WaveColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface WavePoint {
  x: number;
  y: number;
  baseY: number;
}

const COLORS: WaveColor[] = [
  { r: 79, g: 70, b: 229, a: 0.55 },   // Brand Indigo
  { r: 249, g: 115, b: 22, a: 0.5 },    // Brand Orange
  { r: 168, g: 85, b: 247, a: 0.45 },   // Brand Violet
  { r: 30, g: 41, b: 59, a: 0.2 },      // Dark Slate
];

const WAVE_CONFIGS = [
  { speed: 0.0008, amplitude: 0.22, frequency: 0.0008, offsetY: 0.7, phase: 0 },
  { speed: 0.0012, amplitude: 0.18, frequency: 0.0014, offsetY: 0.6, phase: Math.PI / 4 },
  { speed: 0.0015, amplitude: 0.25, frequency: 0.001, offsetY: 0.5, phase: Math.PI / 2 },
  { speed: 0.001, amplitude: 0.15, frequency: 0.0018, offsetY: 0.75, phase: Math.PI },
];

const WAVE_ORDER = [3, 0, 1, 2];
const STEP = 25;

export function KineticWaveCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({
    w: 0,
    h: 0,
    mouseActive: false,
    targetMX: 0,
    targetMY: 0,
    currentMX: 0,
    currentMY: 0,
    inactivityTimer: null as ReturnType<typeof setTimeout> | null,
    raf: 0,
    waves: [] as {
      color: WaveColor;
      speed: number;
      amplitude: number;
      frequency: number;
      offsetY: number;
      phase: number;
      points: WavePoint[];
    }[],
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const s = stateRef.current;

    function initWaves() {
      s.waves = WAVE_ORDER.map((idx) => {
        const color = COLORS[idx];
        const cfg = WAVE_CONFIGS[idx];
        const points: WavePoint[] = [];
        for (let x = -STEP * 2; x <= s.w + STEP * 2; x += STEP) {
          points.push({
            x,
            y: s.h * cfg.offsetY,
            baseY: s.h * cfg.offsetY,
          });
        }
        return { color, ...cfg, points };
      });
    }

    function resize() {
      const rect = wrap!.getBoundingClientRect();
      s.w = canvas!.width = rect.width;
      s.h = canvas!.height = rect.height;
      initWaves();
    }

    function animate(time: number) {
      s.raf = requestAnimationFrame(animate);

      // Skip on mobile
      if (window.innerWidth < 768) return;

      ctx!.clearRect(0, 0, s.w, s.h);

      // Smooth mouse interpolation
      s.currentMX += (s.targetMX - s.currentMX) * 0.12;
      s.currentMY += (s.targetMY - s.currentMY) * 0.12;

      for (const wave of s.waves) {
        ctx!.beginPath();
        ctx!.moveTo(0, s.h);

        for (let i = 0; i < wave.points.length; i++) {
          const pt = wave.points[i];

          // Main wave + harmonic — always animating
          let waveY =
            Math.sin(pt.x * wave.frequency + time * wave.speed + wave.phase) *
            (wave.amplitude * s.h);
          waveY +=
            Math.sin(pt.x * wave.frequency * 3.2 + time * wave.speed * 1.5) *
            (wave.amplitude * s.h * 0.2);

          // Mouse swirl — bonus interaction when mouse is active
          if (s.mouseActive) {
            const dx = pt.x - s.currentMX;
            const dy = pt.y - s.currentMY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const maxDist = s.w * 0.5;
            if (dist < maxDist && dist > 0) {
              const force = Math.pow(1 - dist / maxDist, 2.5) * 4.5;
              const swirlStrength = force * 15;
              pt.x += (dy / dist) * swirlStrength * (i % 2 === 0 ? 1 : -1);
              waveY -= (s.currentMY - pt.baseY) * force * 0.8;
            }
          }

          // Spring back to origin x
          const originX = (i - 2) * STEP;
          pt.x += (originX - pt.x) * 0.08;

          // Smooth y interpolation
          const targetY = pt.baseY + waveY;
          pt.y += (targetY - pt.y) * 0.15;

          if (i === 0) {
            ctx!.lineTo(pt.x, pt.y);
          } else {
            const prev = wave.points[i - 1];
            const cx = (prev.x + pt.x) / 2;
            const cy = (prev.y + pt.y) / 2;
            ctx!.quadraticCurveTo(prev.x, prev.y, cx, cy);
          }
        }

        ctx!.lineTo(s.w, s.h);
        ctx!.fillStyle = `rgba(${wave.color.r}, ${wave.color.g}, ${wave.color.b}, ${wave.color.a})`;
        ctx!.fill();
      }
    }

    function onMouseMove(e: MouseEvent) {
      if (window.innerWidth < 768) return;

      if (!s.mouseActive) {
        s.mouseActive = true;
        s.currentMX = e.clientX;
        s.currentMY = e.clientY;
      }

      s.targetMX = e.clientX;
      s.targetMY = e.clientY;

      if (s.inactivityTimer) clearTimeout(s.inactivityTimer);
      s.inactivityTimer = setTimeout(() => {
        s.mouseActive = false;
      }, 4000);
    }

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    s.raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(s.raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
      if (s.inactivityTimer) clearTimeout(s.inactivityTimer);
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className="absolute inset-0 z-0 hidden md:block overflow-hidden pointer-events-none"
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{
          opacity: 0.4,
          filter: "blur(60px) contrast(1.15) saturate(1.3)",
          pointerEvents: "none",
        }}
      />
      {/* Grid overlay */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(15,23,42,0.02) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.02) 1px, transparent 1px)",
          backgroundSize: "80px 80px",
        }}
      />
      {/* Bottom fade — multi-step gradient for perfectly clean transition */}
      <div
        className="absolute bottom-0 left-0 right-0 pointer-events-none"
        style={{
          height: "55%",
          background: "linear-gradient(to bottom, transparent 0%, rgba(248,250,252,0.05) 15%, rgba(248,250,252,0.15) 30%, rgba(248,250,252,0.35) 45%, rgba(248,250,252,0.6) 60%, rgba(248,250,252,0.82) 75%, rgba(248,250,252,0.95) 88%, #F8FAFC 100%)",
        }}
      />
    </div>
  );
}
