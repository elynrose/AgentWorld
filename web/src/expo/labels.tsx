import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';

/** Name tags and speech, drawn as ordinary page elements that follow points in the hall. */
type Anchor = () => readonly [x: number, y: number, z: number];
const labels = new Map<HTMLElement, { current: Anchor }>(), v = new THREE.Vector3();
export function Label({ at, z = 10, children }: { at: Anchor; z?: number; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null), anchor = useRef(at); anchor.current = at;
  useEffect(() => { const e = el.current!; labels.set(e, anchor); return () => { labels.delete(e); }; }, []);
  return <div ref={el} className="pointer-events-none absolute left-0 top-0 will-change-transform" style={{ zIndex: z, visibility: 'hidden' }}>{children}</div>;
}
/** Lives inside the canvas and moves every label after the camera has moved. */
export function PlaceLabels() {
  useFrame(({ camera, size }) => {
    for (const [el, at] of labels) {
      v.set(...at.current()).project(camera); const z = Number(el.style.zIndex), show = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
      el.style.visibility = show ? 'visible' : 'hidden'; const half = Math.min(el.offsetWidth / 2 + 8, size.width / 2), x = ((v.x + 1) / 2) * size.width, px = z >= 20 ? Math.max(half, Math.min(size.width - half, x)) : x; if (show) el.style.transform = `translate(${px.toFixed(1)}px, ${(((1 - v.y) / 2) * size.height).toFixed(1)}px) translate(-50%, -50%)`;
    }
  });
  return null;
}
