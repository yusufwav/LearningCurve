import { useEffect, useRef } from "react";

// Interactive ASCII field (inspired by edjones.xyz's living ASCII art):
// dense drifting glyphs that glow and part around the cursor, burst outward
// on click/tap, and swirl while dragging.
// Perf: pre-rendered glyph sprites (drawImage, no per-glyph fillText),
// DPR capped at 1, bounding-box rejects before hypot(), grid cached on
// resize, RAF paused while the tab is hidden. ~12fps throttle.

const GLYPHS = [".", "·", ":", "•", "+", "*", "~", "°", "◦"];
const CELL_W = 14;
const CELL_H = 20;
const FRAME_MS = 1000 / 60; // target 60fps; adaptive cellScale keeps weaker devices smooth
const MOUSE_RADIUS = 190;
const FONT = '12.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const SPRITE = 18;

// Sprite cache: key `${glyph}|${amber|zinc}|${alphaBucket}` -> offscreen canvas
const spriteCache = new Map();
function getSprite(glyph, amber, bucket) {
  const key = `${glyph}|${amber ? "a" : "z"}|${bucket}`;
  let c = spriteCache.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = SPRITE;
  c.height = SPRITE;
  const g = c.getContext("2d");
  g.font = FONT;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const alpha = (0.07 + bucket * 0.07).toFixed(2);
  g.fillStyle = amber ? `rgba(232,181,77,${alpha})` : `rgba(212,212,216,${alpha})`;
  g.fillText(glyph, SPRITE / 2, SPRITE / 2 + 1);
  spriteCache.set(key, c);
  return c;
}

export default function AsciiBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let reducedMotion = Boolean(motionQuery?.matches);
    let rafId = 0;
    let lastFrame = 0;
    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let cellScale = 1; // adaptive: coarsens the grid if frames run long
    let frameEma = 16;
    let frameCount = 0;
    const pointer = { x: -9999, y: -9999, active: false, down: false, vx: 0, vy: 0, lx: 0, ly: 0 };
    const ripples = [];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width; // DPR 1: background texture, crispness not worth 2.25x pixels
      canvas.height = height;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      cols = Math.ceil(width / CELL_W);
      rows = Math.ceil(height / CELL_H);
    };

    const drawFrame = (t) => {
      ctx.clearRect(0, 0, width, height);
      const effW = CELL_W * cellScale;
      const effH = CELL_H * cellScale;
      cols = Math.ceil(width / effW);
      rows = Math.ceil(height / effH);
      for (let row = 0; row < rows; row += 1) {
        const yPos = row * effH + effH * 0.5;
        for (let col = 0; col < cols; col += 1) {
          const xPos = col * effW + effW * 0.5;
          const wave =
            Math.sin(col * 0.22 + t * 0.45) * Math.cos(row * 0.19 - t * 0.3) +
            Math.sin((col + row) * 0.11 + t * 0.22) * 0.55;
          const norm = Math.max(0, Math.min(1, (wave - 0.05) / 1.5));

          let dx = 0;
          let dy = 0;
          let glow = 0;

          if (pointer.active) {
            const mx = xPos - pointer.x;
            const my = yPos - pointer.y;
            if (Math.abs(mx) < MOUSE_RADIUS && Math.abs(my) < MOUSE_RADIUS) {
              const dist = Math.hypot(mx, my) || 1;
              if (dist < MOUSE_RADIUS) {
                const influence = 1 - dist / MOUSE_RADIUS;
                const push = influence * influence;
                dx += (mx / dist) * push * 13 + pointer.vx * push * 0.55;
                dy += (my / dist) * push * 13 + pointer.vy * push * 0.55;
                glow += push;
              }
            }
          }

          for (let i = ripples.length - 1; i >= 0; i -= 1) {
            const r = ripples[i];
            const age = t - r.t0;
            if (age > 1.4) { ripples.splice(i, 1); continue; }
            const rx = xPos - r.x;
            const ry = yPos - r.y;
            const ringR = age * 240;
            if (Math.abs(rx) > ringR + 90 || Math.abs(ry) > ringR + 90) continue;
            const dist = Math.hypot(rx, ry) || 1;
            const bump = Math.max(0, 1 - Math.abs(dist - ringR) / 80) * Math.exp(-age * 1.6);
            if (bump > 0) {
              dx += (rx / dist) * bump * 15;
              dy += (ry / dist) * bump * 15;
              glow += bump * 0.9;
            }
          }

          if (wave < 0.02 && glow < 0.12) continue;

          const heat = Math.min(1, norm * 0.75 + glow);
          const glyphIndex = Math.min(GLYPHS.length - 1, Math.floor(heat * GLYPHS.length));
          const amber = glow > 0.75; // accent only where the cursor just touched
          const bucket = Math.min(7, Math.floor(Math.min(0.55, 0.09 + norm * 0.22 + glow * 0.35) / 0.07));
          ctx.drawImage(getSprite(GLYPHS[glyphIndex], amber, bucket), xPos + dx - SPRITE / 2, yPos + dy - SPRITE / 2);
        }
      }
      pointer.vx *= 0.9;
      pointer.vy *= 0.9;
    };

    const tick = (now) => {
      if (reducedMotion || document.hidden) return;
      if (now - lastFrame >= FRAME_MS) {
        const dt = now - lastFrame;
        lastFrame = now;
        // Adaptive resolution: keep 60fps on weaker devices by coarsening
        // the grid when frames run long; restore density when headroom returns.
        if (dt > 0 && dt < 250) {
          frameEma = frameEma * 0.92 + dt * 0.08;
          frameCount += 1;
          if (frameCount >= 30) {
            frameCount = 0;
            if (frameEma > 22 && cellScale < 2.5) cellScale = Math.min(2.5, cellScale + 0.5);
            else if (frameEma < 13 && cellScale > 1) cellScale = Math.max(1, cellScale - 0.25);
          }
        }
        drawFrame(now * 0.001);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    const start = () => {
      if (reducedMotion || document.hidden || rafId) return;
      lastFrame = 0;
      rafId = window.requestAnimationFrame(tick);
    };
    const stop = () => {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const onMove = (e) => {
      if (pointer.down) {
        pointer.vx = e.clientX - pointer.lx;
        pointer.vy = e.clientY - pointer.ly;
      }
      pointer.lx = e.clientX;
      pointer.ly = e.clientY;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
      if (reducedMotion) drawFrame(4.2);
    };
    const onDown = (e) => {
      pointer.down = true;
      pointer.x = e.clientX; pointer.y = e.clientY;
      pointer.lx = e.clientX; pointer.ly = e.clientY;
      pointer.vx = 0; pointer.vy = 0;
      ripples.push({ x: e.clientX, y: e.clientY, t0: performance.now() * 0.001 });
      if (ripples.length > 5) ripples.shift();
      if (reducedMotion) drawFrame(4.2);
    };
    const onUp = () => { pointer.down = false; };
    const onLeave = () => { pointer.active = false; pointer.down = false; };
    const handleResize = () => { resize(); if (reducedMotion) drawFrame(4.2); };
    const handleVisibility = () => {
      if (document.hidden) stop();
      else if (reducedMotion) drawFrame(4.2);
      else start();
    };
    const handleMotionChange = (event) => {
      reducedMotion = event.matches;
      stop();
      if (reducedMotion) drawFrame(4.2);
      else start();
    };

    resize();
    if (reducedMotion) drawFrame(4.2);
    else start();

    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onUp, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", handleVisibility);
    motionQuery?.addEventListener?.("change", handleMotionChange);

    return () => {
      stop();
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", handleVisibility);
      motionQuery?.removeEventListener?.("change", handleMotionChange);
    };
  }, []);

  return <canvas ref={canvasRef} className="ascii-bg" aria-hidden="true" />;
}
