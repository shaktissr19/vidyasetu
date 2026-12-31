'use client';

import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react';

const STORAGE_KEY = 'vidyasetu-sidebar-width';
const MIN = 220;
const MAX = 420;

function clamp(value: number) {
  return Math.round(Math.max(MIN, Math.min(MAX, window.innerWidth * 0.38, value)));
}

export function useSidebarWidth(defaultWidth = 240) {
  const [width, setWidth] = useState(defaultWidth);
  useEffect(() => {
    const restore = () => {
      try {
        const saved = Number(localStorage.getItem(STORAGE_KEY));
        if (saved >= MIN && saved <= MAX) setWidth(clamp(saved));
      } catch { /* Storage may be unavailable. */ }
    };
    restore();
    return () => {};
  }, []);
  const update = (value: number) => {
    const next = clamp(value);
    setWidth(next);
    try { localStorage.setItem(STORAGE_KEY, String(next)); } catch { /* Optional preference. */ }
  };
  return { width, update };
}

export function SidebarResize({ width, update, student = false }: {
  width: number; update: (value: number) => void; student?: boolean;
}) {
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const left = student ? 0 : event.currentTarget.parentElement?.getBoundingClientRect().left ?? 0;
    update(event.clientX - left);
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const keys: Record<string, number> = { ArrowLeft: width - 16, ArrowRight: width + 16, Home: MIN, End: MAX };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    update(next);
  }
  return <div className={`sidebar-resize${student ? ' sidebar-resize-student' : ''}`}
    style={{ left: width - 3 }} role="separator" aria-label="Resize sidebar"
    aria-orientation="vertical" aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={width}
    tabIndex={0} onKeyDown={onKeyDown}
    onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault(); }}
    onPointerMove={onPointerMove}
    onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
    title="Drag to resize sidebar, or use arrow keys" />;
}
