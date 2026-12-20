/** Pure, deterministic motion model; identical timing and curves to Signature V2.6. */
export const SLOT_COUNT = 12;
export const MOTION_MS = 1000;
export const LEAD_MS = 240;
export const REVEAL_MS = 450;
export const READING_MS = 7200;
export const TRANSITION_MS = MOTION_MS + REVEAL_MS;

export type MotionKind = "intro" | "cycle";
export type MotionFrame = {
  angle: number;
  spread: number;
  depth: number;
  tiltX: number;
  tiltY: number;
  opacity: number;
  foreground: boolean;
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
export const mod = (v: number, m: number) => ((v % m) + m) % m;

export function chooseSlot(previousSlot: number, random = Math.random): number {
  const available = Array.from({ length: SLOT_COUNT }, (_, i) => i)
    .filter((i) => i !== previousSlot);
  const index = Math.min(available.length - 1, Math.floor(clamp(random()) * available.length));
  return available[index];
}

export function nextAngleFor(startAngle: number, index: number, slot: number): number {
  const desired = (slot - index) * (360 / SLOT_COUNT);
  const shortShift = mod(desired - startAngle + 180, 360) - 180;
  const direction = shortShift === 0 ? -1 : Math.sign(shortShift);
  return startAngle + shortShift + 360 * direction;
}

export function restingFrame(angle: number, opacity = 1): MotionFrame {
  return { angle, spread: 1, depth: 0, tiltX: 0, tiltY: 0, opacity, foreground: true };
}

export function motionFrame(
  kind: MotionKind, elapsed: number, startAngle: number, targetAngle: number,
): MotionFrame {
  const t = clamp(elapsed / MOTION_MS);
  if (kind === "intro") {
    const progress = smooth(t);
    return {
      angle: startAngle + (targetAngle - startAngle) * progress,
      spread: .32 + .68 * progress,
      depth: -150 * (1 - progress),
      tiltX: 32 * (1 - progress),
      tiltY: -65 * (1 - progress),
      opacity: .76 * smooth((t - .04) / .96),
      foreground: false,
    };
  }
  const leadTurn = Math.sign(targetAngle - startAngle) * 24;
  if (elapsed < LEAD_MS) {
    return restingFrame(startAngle + leadTurn * smooth(elapsed / LEAD_MS));
  }
  const q = clamp((elapsed - LEAD_MS) / (MOTION_MS - LEAD_MS));
  const dive = q < .5 ? smooth(2 * q) : smooth(2 * (1 - q));
  const bank = Math.sin(2 * Math.PI * q) * smooth(Math.min(q, 1 - q) / .24);
  return {
    angle: startAngle + leadTurn + (targetAngle - startAngle - leadTurn) * smooth(q),
    spread: 1 - .32 * dive,
    depth: -128 * dive,
    tiltX: 38 * dive,
    tiltY: 64 * bank,
    opacity: q < .5 ? 1 - .90 * smooth(2 * q) : .10 + .66 * smooth(2 * q - 1),
    foreground: false,
  };
}

export type HeroView = {
  index: number;
  revision: number;
  phase: "initial" | "departing" | "reveal" | "static";
  paused: boolean;
  reduced: boolean;
  announceIndex: number | null;
};

export const initialHeroView: HeroView = {
  index: 0, revision: 0, phase: "initial", paused: false, reduced: false, announceIndex: null,
};

export type HeroClock = {
  now: () => number;
  requestFrame: (callback: (now: number) => void) => number;
  cancelFrame: (id: number) => void;
  setTimer: (callback: () => void, delay: number) => number;
  clearTimer: (id: number) => void;
  isHidden: () => boolean;
  prefersReducedMotion: () => boolean;
};

type Pending = { index: number; slot: number; targetAngle: number; manual: boolean };

/**
 * Owns the complete cycle independently of React and the DOM.
 * Render callbacks publish question + selected index atomically; frame callbacks
 * update only the painting variables, rather than rendering React at 60 fps.
 */
export function createHeroController(
  clock: HeroClock,
  render: (view: HeroView) => void,
  draw: (frame: MotionFrame, depth: boolean) => void,
  random = Math.random,
) {
  let view: HeroView = { ...initialHeroView };
  let reduced = clock.prefersReducedMotion();
  let userPaused = false;
  let active = 0;
  let slot = -1;
  let angle = 0;
  let timer: number | undefined;
  let raf: number | undefined;
  let pending: Pending | null = null;
  let disposed = false;
  const isPaused = () => userPaused || reduced;

  function clearTimer() {
    if (timer !== undefined) clock.clearTimer(timer);
    timer = undefined;
  }
  function cancelFrame() {
    if (raf !== undefined) clock.cancelFrame(raf);
    raf = undefined;
  }
  function publish(update: Partial<HeroView>) {
    if (disposed) return;
    view = { ...view, ...update, paused: isPaused(), reduced };
    render(view);
  }
  function schedule() {
    clearTimer();
    if (!disposed && !isPaused() && !clock.isHidden() && !pending) {
      timer = clock.setTimer(() => next(false), READING_MS);
    }
  }
  function finish(animate: boolean) {
    if (!pending || disposed) return;
    cancelFrame();
    const { index, slot: targetSlot, targetAngle, manual } = pending;
    pending = null;
    active = index;
    slot = targetSlot;
    angle = mod(targetAngle, 360);
    draw(restingFrame(angle, animate ? .76 : 1), false);
    publish({
      index: active,
      revision: view.revision + 1,
      phase: animate ? "reveal" : "static",
      announceIndex: manual ? active : null,
    });
    schedule();
  }
  function startMotion(kind: MotionKind, index: number, target: number, targetSlot: number, manual: boolean) {
    if (disposed || pending) return;
    clearTimer();
    cancelFrame();
    pending = { index, slot: targetSlot, targetAngle: target, manual };
    if (reduced || clock.isHidden() || (kind === "intro" && userPaused)) {
      finish(false);
      return;
    }
    const startAngle = angle;
    const started = clock.now();
    draw(motionFrame(kind, 0, startAngle, target), true);
    publish({ phase: "departing", announceIndex: null });
    function tick(now: number) {
      if (!pending || disposed) return;
      const elapsed = Math.max(0, now - started);
      draw(motionFrame(kind, elapsed, startAngle, target), true);
      if (elapsed < MOTION_MS) raf = clock.requestFrame(tick);
      else finish(true);
    }
    raf = clock.requestFrame(tick);
  }
  function next(manual = true) {
    // Repeated clicks during movement do not queue or skip questions.
    if (pending || disposed) return;
    const index = (active + 1) % SLOT_COUNT;
    const targetSlot = chooseSlot(slot, random);
    startMotion("cycle", index, nextAngleFor(angle, index, targetSlot), targetSlot, manual);
  }
  function toggle() {
    if (reduced || disposed) return;
    userPaused = !userPaused;
    if (userPaused) {
      clearTimer();
      if (pending) finish(false);
    } else {
      next(false);
    }
    publish({});
  }
  function onVisibilityChange() {
    if (disposed) return;
    if (clock.isHidden()) {
      clearTimer();
      if (pending) finish(false);
    } else {
      schedule();
    }
  }
  function onMotionPreference() {
    if (disposed) return;
    reduced = clock.prefersReducedMotion();
    if (reduced) {
      clearTimer();
      if (pending) finish(false);
    } else {
      schedule();
    }
    publish({});
  }
  function initialize() {
    if (disposed) return;
    raf = clock.requestFrame(() => {
      if (disposed) return;
      const initialSlot = chooseSlot(-1, random);
      startMotion("intro", 0, 360 + initialSlot * (360 / SLOT_COUNT), initialSlot, false);
    });
  }
  function dispose() {
    disposed = true;
    clearTimer();
    cancelFrame();
    pending = null;
  }
  return { initialize, next, toggle, onVisibilityChange, onMotionPreference, dispose };
}
