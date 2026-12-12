import { useEffect, useRef, useState } from "react";
import { networkBudget, nextFrameStep } from "./networkBudget.js";

const LINK_DISTANCE = 145;
const POINTER_DISTANCE = 195;

export default function NetworkBackdrop() {
  const ref = useRef(null);
  const preference = useRef(false);
  const syncRef = useRef(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [enabled, setEnabled] = useState(false);

  function toggle() {
    preference.current = !preference.current;
    setEnabled(preference.current);
    syncRef.current?.();
  }

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const paused = () => reduced.matches && !preference.current;
    const coarse = window.matchMedia("(pointer: coarse)");
    let width = 0, height = 0, points = [], pointer = null, frame = 0, last = null, painted = false;

    function resize() {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h || (w === width && h === height && points.length)) return;
      const budget = networkBudget(w, h, coarse.matches);
      const oldWidth = width, oldHeight = height;
      width = w;
      height = h;
      canvas.width = budget.width;
      canvas.height = budget.height;
      ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      points = Array.from({ length: budget.count }, (_, i) => {
        const old = points[i];
        if (old) return { ...old, x: old.x * w / oldWidth, y: old.y * h / oldHeight };
        const a = Math.random() * Math.PI * 2;
        const speed = 9 + Math.random() * 14;
        return { x: Math.random() * w, y: Math.random() * h,
          dx: Math.cos(a) * speed, dy: Math.sin(a) * speed, r: 1.15 + Math.random() * 2.25 };
      });
    }

    function line(a, b, distance, glow = false) {
      const dx = a.x - b.x, dy = a.y - b.y;
      const square = dx * dx + dy * dy;
      if (square >= distance * distance) return;
      ctx.globalAlpha = (1 - Math.sqrt(square) / distance) * (glow ? 0.62 : 0.39);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    function draw(now) {
      frame = 0;
      if (document.hidden || paused()) return;
      const dt = nextFrameStep(now, last, coarse.matches);
      if (dt !== null) {
        last = now;
        ctx.clearRect(0, 0, width, height);
        ctx.strokeStyle = "#b1d6e5";
        ctx.lineWidth = 0.9;
        for (const point of points) {
          point.x += point.dx * dt;
          point.y += point.dy * dt;
          if (point.x <= 0 || point.x >= width) {
            point.x = Math.min(width, Math.max(0, point.x));
            point.dx *= -1;
          }
          if (point.y <= 0 || point.y >= height) {
            point.y = Math.min(height, Math.max(0, point.y));
            point.dy *= -1;
          }
        }
        for (let i = 0; i < points.length; i++) {
          const point = points[i];
          for (let j = i + 1; j < points.length; j++) line(point, points[j], LINK_DISTANCE);
          if (pointer) line(point, pointer, POINTER_DISTANCE, true);
          ctx.fillStyle = "#9cdae9";
          ctx.globalAlpha = 0.46;
          ctx.beginPath();
          ctx.arc(point.x, point.y, point.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        if (!painted) { canvas.dataset.animated = ""; painted = true; }
      }
      frame = window.requestAnimationFrame(draw);
    }

    function sync() {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      last = null;
      pointer = null;
      if (!paused() && !document.hidden) {
        resize();
        frame = window.requestAnimationFrame(draw);
      } else if (paused()) {
        delete canvas.dataset.animated;
        painted = false;
      }
    }

    function move(event) {
      if (event.pointerType === "mouse" && !paused() && !coarse.matches) {
        pointer = { x: event.clientX, y: event.clientY };
      }
    }
    const clearPointer = () => { pointer = null; };
    function leave(event) { if (!event.relatedTarget) clearPointer(); }
    const onResize = () => { if (!document.hidden && !paused()) resize(); };
    function inputChanged() { points = []; sync(); }

    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerout", leave, { passive: true });
    window.addEventListener("blur", clearPointer);
    document.addEventListener("visibilitychange", sync);
    function motionChanged() {
      setReducedMotion(reduced.matches);
      sync();
    }
    reduced.addEventListener("change", motionChanged);
    coarse.addEventListener("change", inputChanged);
    syncRef.current = sync;
    motionChanged();

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerout", leave);
      window.removeEventListener("blur", clearPointer);
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", motionChanged);
      syncRef.current = null;
      coarse.removeEventListener("change", inputChanged);
      delete canvas.dataset.animated;
    };
  }, []);

  return <>
    <canvas aria-hidden="true" ref={ref} className="portfolio-network-canvas" />
    {reducedMotion && (
      <button type="button" className="portfolio-network-toggle" onClick={toggle}>
        {enabled ? "Ferma sfondo animato" : "Anima lo sfondo"}
      </button>
    )}
  </>;
}
