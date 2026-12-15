import React, { useEffect, useId, useRef } from "react";
import { MOODS as moods, head } from "./agent-head.js";
export { moods };

// Match the ADLC playground at 60 Hz and stop drawing when the pose settles.
function animate(
  svg: SVGSVGElement,
  small: boolean,
  id: string,
  initial: number,
) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let pose = structuredClone(moods[initial]),
    target = moods[initial];
  const look = [0, 0],
    aim = [0, 0];
  let frame = 0,
    last = 0,
    timer = 0,
    blink = false;
  function draw() {
    // All SVG geometry comes from local numeric presets and pointer coordinates.
    svg.innerHTML = head(
      { ...pose, look, blink, sharp: -1 },
      small ? "small" : "large",
      id,
    );
  }
  function queue() {
    if (!frame && !motion.matches && !document.hidden)
      frame = requestAnimationFrame(step);
  }
  function step(now: number) {
    frame = 0;
    const ticks = last ? Math.min(4, (now - last) * 0.06) : 1;
    let moving = false;
    function ease(value: number, to: number, rate = 0.16) {
      if (Math.abs(to - value) < 0.002) return to;
      moving = true;
      return to + (value - to) * Math.pow(1 - rate, ticks);
    }
    for (const key of [
      "bow",
      "tilt",
      "open",
      "smile",
      "slant",
      "wink",
    ] as const)
      pose[key] = ease(pose[key], target[key]);
    pose.corners.forEach((corner, i) =>
      corner.forEach((v, j) => (corner[j] = ease(v, target.corners[i][j]))),
    );
    look.forEach((v, i) => (look[i] = ease(v, aim[i], 0.18)));
    draw();
    last = moving ? now : 0;
    if (moving) queue();
  }
  function follow(e: PointerEvent) {
    if (motion.matches || e.pointerType === "touch") return;
    const r = svg.getBoundingClientRect(),
      reach = Math.max(240, r.width * 0.9);
    const clamp = (v: number) => Math.max(-1, Math.min(1, v / reach));
    aim[0] = clamp(e.clientX - r.left - r.width / 2);
    aim[1] = clamp(e.clientY - r.top - r.height / 2);
    queue();
  }
  function center() {
    aim.fill(0);
    queue();
  }
  function blinkLater() {
    timer = window.setTimeout(
      () => {
        blink = !blink;
        draw();
        blinkLater();
      },
      blink ? 130 : 2500 + Math.random() * 3500,
    );
  }
  function reset() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = last = 0;
    blink = false;
    look.fill(0);
    aim.fill(0);
    pose = structuredClone(target);
    draw();
    if (!motion.matches && !document.hidden) blinkLater();
  }
  reset();
  motion.addEventListener("change", reset);
  document.addEventListener("visibilitychange", reset);
  window.addEventListener("pointermove", follow);
  document.documentElement.addEventListener("pointerleave", center);
  window.addEventListener("blur", center);
  return {
    change(index: number) {
      target = moods[index];
      if (motion.matches || document.hidden) reset();
      else queue();
    },
    dispose() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      motion.removeEventListener("change", reset);
      document.removeEventListener("visibilitychange", reset);
      window.removeEventListener("pointermove", follow);
      document.documentElement.removeEventListener("pointerleave", center);
      window.removeEventListener("blur", center);
    },
  };
}

export function InteractiveBot({
  mood,
  cycle,
  small = false,
}: {
  mood: number;
  cycle: () => void;
  small?: boolean;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const animation = useRef<ReturnType<typeof animate> | null>(null);
  const initial = useRef(mood);
  const id = useId();
  useEffect(() => {
    const controller = animate(svg.current!, small, id, initial.current);
    animation.current = controller;
    return controller.dispose;
  }, [small, id]);
  useEffect(() => animation.current?.change(mood), [mood]);
  const label = moods[mood].name + " · Click to change mood";
  return (
    <button
      type="button"
      className={"interactive-bot " + (small ? "avatar" : "welcome")}
      onClick={cycle}
      aria-label={label}
      title={label}
    >
      <svg ref={svg} aria-hidden="true" viewBox="0 0 64 64" />
    </button>
  );
}
