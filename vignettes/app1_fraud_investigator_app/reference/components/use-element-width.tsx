'use client';
import { useCallback, useRef, useState } from 'react';

/** A callback ref and the element's current width, kept up to date with a ResizeObserver. */
export function useElementWidth(): [(el: HTMLElement | null) => void, number] {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    observer.current = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.current.observe(el);
    setWidth(Math.round(el.getBoundingClientRect().width));
  }, []);
  return [ref, width];
}
