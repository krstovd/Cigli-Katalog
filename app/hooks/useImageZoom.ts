"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";

type Point = { x: number; y: number };
type View = Point & { scale: number; animate: boolean };
type Gesture = {
  start: Point;
  time: number;
  startScale: number;
  moved: boolean;
  multiTouch: boolean;
  onButton: boolean;
};

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
/** Anything below this is treated as an accidental pinch and snaps back. */
const SNAP_BACK_SCALE = 1.1;
const TAP_DISTANCE = 10;
const TAP_DURATION_MS = 300;
const DOUBLE_TAP_INTERVAL_MS = 300;
const DOUBLE_TAP_DISTANCE = 40;
const SWIPE_DISTANCE = 55;
const INITIAL_VIEW: View = { x: 0, y: 0, scale: 1, animate: false };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Pinch, double-tap, drag and trackpad zoom for a full-screen image dialog.
 * Gestures are read from the whole dialog, so fingers may land anywhere.
 */
export function useImageZoom({
  src,
  dialogRef,
  onPrevious,
  onNext,
}: {
  src: string;
  dialogRef: RefObject<HTMLDivElement | null>;
  onPrevious: () => void;
  onNext: () => void;
}) {
  /** Untransformed wrapper of the image; its box is the image at scale 1. */
  const frameRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<(Point & { time: number }) | null>(null);
  const backdropClickCloses = useRef(true);
  const latest = useRef({ src, view: INITIAL_VIEW });
  const [state, setState] = useState({ src, view: INITIAL_VIEW });

  // A view belongs to one image, so moving to another one resets the zoom.
  const view = state.src === src ? state.view : INITIAL_VIEW;

  const currentView = () =>
    latest.current.src === src ? latest.current.view : INITIAL_VIEW;

  const update = (next: View) => {
    const dialog = dialogRef.current?.getBoundingClientRect();
    const frame = frameRef.current?.getBoundingClientRect();
    if (!dialog || !frame) return;

    const scale = Math.min(MAX_SCALE, Math.max(1, next.scale));
    // Keep the image covering the screen, or fully on it while it is smaller.
    const clamp = (value: number, center: number, size: number, screen: number) => {
      const a = (size * scale) / 2 - center;
      const b = screen - center - (size * scale) / 2;
      return Math.max(Math.min(a, b), Math.min(Math.max(a, b), value));
    };
    const clamped: View =
      scale === 1
        ? { ...INITIAL_VIEW, animate: next.animate }
        : {
            scale,
            animate: next.animate,
            x: clamp(next.x, frame.left - dialog.left + frame.width / 2, frame.width, dialog.width),
            y: clamp(next.y, frame.top - dialog.top + frame.height / 2, frame.height, dialog.height),
          };
    latest.current = { src, view: clamped };
    setState(latest.current);
  };

  /** Scales so that the image point under `from` ends up under `to`. */
  const zoomAt = (scale: number, from: Point, to = from, animate = false) => {
    const frame = frameRef.current?.getBoundingClientRect();
    if (!frame) return;
    const current = currentView();
    const nextScale = Math.min(MAX_SCALE, Math.max(1, scale));
    const ratio = nextScale / current.scale;
    const center = { x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 };
    update({
      scale: nextScale,
      animate,
      x: to.x - center.x - (from.x - center.x - current.x) * ratio,
      y: to.y - center.y - (from.y - center.y - current.y) * ratio,
    });
  };

  const reset = () => update({ ...INITIAL_VIEW, animate: true });

  const finishGesture = (finished: Gesture, point: Point, now: number) => {
    const { scale } = currentView();
    const isTap =
      !finished.moved &&
      !finished.multiTouch &&
      !finished.onButton &&
      now - finished.time < TAP_DURATION_MS;
    backdropClickCloses.current = isTap && finished.startScale === 1;

    if (isTap) {
      const previous = lastTap.current;
      const isDoubleTap =
        previous !== null &&
        now - previous.time < DOUBLE_TAP_INTERVAL_MS &&
        distance(previous, point) < DOUBLE_TAP_DISTANCE;
      lastTap.current = isDoubleTap ? null : { ...point, time: now };
      if (!isDoubleTap) return;

      const frame = frameRef.current?.getBoundingClientRect();
      const onImage =
        frame &&
        point.x >= frame.left && point.x <= frame.right &&
        point.y >= frame.top && point.y <= frame.bottom;
      if (scale > 1) reset();
      else if (onImage) zoomAt(DOUBLE_TAP_SCALE, point, point, true);
      return;
    }

    lastTap.current = null;
    if (scale > 1) {
      if (scale < SNAP_BACK_SCALE) reset();
      return;
    }
    if (finished.multiTouch || finished.startScale > 1) return;

    const dx = point.x - finished.start.x;
    const dy = point.y - finished.start.y;
    if (Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) onNext();
      else onPrevious();
    }
  };

  const release = (event: ReactPointerEvent) => {
    if (!pointers.current.delete(event.pointerId) || pointers.current.size) return;
    const finished = gesture.current;
    gesture.current = null;
    if (finished) {
      finishGesture(finished, { x: event.clientX, y: event.clientY }, event.timeStamp);
    }
  };

  const handlers = {
    onPointerDown: (event: ReactPointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const point = { x: event.clientX, y: event.clientY };
      pointers.current.set(event.pointerId, point);

      if (pointers.current.size === 1) {
        gesture.current = {
          start: point,
          time: event.timeStamp,
          startScale: currentView().scale,
          moved: false,
          multiTouch: false,
          onButton: event.target instanceof Element && event.target.closest("button") !== null,
        };
      } else if (gesture.current) {
        gesture.current.multiTouch = true;
      }
    },
    onPointerMove: (event: ReactPointerEvent) => {
      const previous = pointers.current.get(event.pointerId);
      if (!previous) return;
      // The mouse button was released outside the window.
      if (event.pointerType === "mouse" && event.buttons === 0) {
        pointers.current.clear();
        gesture.current = null;
        return;
      }

      const before = Array.from(pointers.current.values());
      const point = { x: event.clientX, y: event.clientY };
      pointers.current.set(event.pointerId, point);
      if (gesture.current && distance(gesture.current.start, point) > TAP_DISTANCE) {
        gesture.current.moved = true;
      }

      const current = currentView();
      if (pointers.current.size === 2) {
        const after = Array.from(pointers.current.values());
        const oldDistance = distance(before[0], before[1]);
        if (oldDistance < 1) return;
        zoomAt(
          (current.scale * distance(after[0], after[1])) / oldDistance,
          midpoint(before[0], before[1]),
          midpoint(after[0], after[1])
        );
      } else if (pointers.current.size === 1 && current.scale > 1) {
        update({
          scale: current.scale,
          animate: false,
          x: current.x + point.x - previous.x,
          y: current.y + point.y - previous.y,
        });
      }
    },
    onPointerUp: release,
    onPointerCancel: () => {
      pointers.current.clear();
      gesture.current = null;
      if (currentView().scale < SNAP_BACK_SCALE) reset();
    },
  };

  const wheelZoom = useRef({ zoomAt, update, currentView });
  useEffect(() => {
    wheelZoom.current = { zoomAt, update, currentView };
  });

  // Registered by hand because React's wheel listener cannot prevent page zoom.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const zoom = wheelZoom.current;
      const current = zoom.currentView();
      if (event.ctrlKey) {
        const step = Math.max(-50, Math.min(50, event.deltaY));
        zoom.zoomAt(current.scale * Math.exp(-step * 0.01), { x: event.clientX, y: event.clientY });
      } else if (current.scale > 1) {
        zoom.update({
          scale: current.scale,
          animate: false,
          x: current.x - event.deltaX,
          y: current.y - event.deltaY,
        });
      }
    };

    // Safari reports trackpad pinches, and page zoom on iOS, as gesture events.
    let startScale = 1;
    const onGesture = (event: Event) => {
      event.preventDefault();
      if (pointers.current.size) return;
      const { scale, clientX, clientY } = event as MouseEvent & { scale: number };
      const zoom = wheelZoom.current;
      if (event.type === "gesturestart") startScale = zoom.currentView().scale;
      else zoom.zoomAt(startScale * scale, { x: clientX, y: clientY });
    };

    dialog.addEventListener("wheel", onWheel, { passive: false });
    dialog.addEventListener("gesturestart", onGesture, { passive: false });
    dialog.addEventListener("gesturechange", onGesture, { passive: false });
    return () => {
      dialog.removeEventListener("wheel", onWheel);
      dialog.removeEventListener("gesturestart", onGesture);
      dialog.removeEventListener("gesturechange", onGesture);
    };
  }, [dialogRef]);

  return {
    frameRef,
    handlers,
    zoomed: view.scale > 1,
    imageStyle: {
      transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
      transition: view.animate ? "transform 200ms ease-out" : "none",
    },
    /** False right after a drag, pinch or double tap, whose click must not close. */
    shouldCloseOnClick: () => backdropClickCloses.current && currentView().scale === 1,
  };
}
