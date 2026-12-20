/** Node >= 22.18: node --test tests/hero-signature.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import {
  SLOT_COUNT, MOTION_MS, LEAD_MS, REVEAL_MS, READING_MS, TRANSITION_MS,
  chooseSlot, nextAngleFor, motionFrame, mod,
} from "../components/t3/hero-signature-motion.ts";
import { heroProfiles, heroSignatureCopy } from "../content/hero-signature.ts";

const close = (a, b, epsilon = 1e-8) => assert.ok(Math.abs(a-b) < epsilon, `${a} != ${b}`);
test("12 unique bilingual profiles, same channel and order", () => {
  assert.equal(heroProfiles.length, SLOT_COUNT);
  assert.equal(new Set(heroProfiles.map(p => p.id)).size, SLOT_COUNT);
  for (const p of heroProfiles) {
    for (const lang of ["fr", "en"]) {
      assert.ok(p.role[lang].length > 0);
      assert.ok(p.question[lang].endsWith("?"));
      assert.ok(heroSignatureCopy[lang][p.channel]);
    }
  }
  assert.deepEqual(heroProfiles.map(p => p.channel), [
    "phone","mail","phone","mail","mail","phone","mail","phone","mail","mail","phone","phone",
  ]);
});
test("timing: nominal transition 1450 ms, with 24-degree pre-turn and 7200 ms reading delay", () => {
  assert.equal(MOTION_MS, 1000);
  assert.equal(LEAD_MS, 240);
  assert.equal(REVEAL_MS, 450);
  assert.equal(READING_MS, 7200);
  assert.equal(TRANSITION_MS, 1450);
  assert.ok(TRANSITION_MS <= 1500);
  for (const target of [-480, 480]) {
    const frame = motionFrame("cycle", LEAD_MS, 0, target);
    close(frame.angle, Math.sign(target) * 24);
    close(frame.opacity, 1);
  }
});
test("all random choices exclude the previously selected slot", () => {
  for (let previous = -1; previous < SLOT_COUNT; previous++) {
    const allowed = new Set();
    for (let step = 0; step <= 1000; step++) {
      const slot = chooseSlot(previous, () => step / 1000);
      assert.notEqual(slot, previous);
      assert.ok(slot >= 0 && slot < SLOT_COUNT);
      allowed.add(slot);
    }
    assert.equal(allowed.size, previous === -1 ? 12 : 11);
  }
});
test("all 1728 target geometries land exactly on selected slot after at least a full revolution", () => {
  for (let startSlot = 0; startSlot < SLOT_COUNT; startSlot++) {
    for (let targetSlot = 0; targetSlot < SLOT_COUNT; targetSlot++) {
      for (let index = 0; index < SLOT_COUNT; index++) {
        const start = startSlot * 30;
        const target = nextAngleFor(start, index, targetSlot);
        assert.ok(Math.abs(target - start) >= 360);
        assert.equal(mod(target + index * 30, 360), targetSlot * 30);
        const end = motionFrame("cycle", MOTION_MS, start, target);
        close(end.angle, target);
        close(end.depth, 0);
        close(end.tiltX, 0);
        close(end.tiltY, 0);
        close(end.spread, 1);
        close(end.opacity, .76);
      }
    }
  }
});
test("intro emerges progressively from behind portrait; smooth fade is continuous", () => {
  const initial = motionFrame("intro", 0, 0, 450);
  assert.equal(initial.opacity, 0);
  assert.equal(initial.foreground, false);
  assert.ok(initial.depth < 0);
  let last = initial;
  for (let t = 1; t <= MOTION_MS; t++) {
    const frame = motionFrame("intro", t, 0, 450);
    assert.ok(frame.opacity >= last.opacity);
    assert.ok(frame.opacity - last.opacity < .003);
    last = frame;
  }
  close(last.opacity, .76);
  close(last.depth, 0);
});
test("each cycle dives with a gradual fade, then re-emerges and settles", () => {
  const middle = motionFrame("cycle", LEAD_MS + (MOTION_MS - LEAD_MS) / 2, 0, 480);
  close(middle.opacity, .10);
  assert.equal(middle.foreground, false);
  assert.ok(middle.depth < -100);
  let last = motionFrame("cycle", 0, 0, 480);
  for (let t = 1; t <= MOTION_MS; t++) {
    const frame = motionFrame("cycle", t, 0, 480);
    assert.ok(Math.abs(frame.opacity - last.opacity) < .005);
    assert.ok(Math.abs(frame.angle - last.angle) < 1);
    last = frame;
  }
  close(last.opacity, .76);
  close(last.angle, 480);
});
test("multiple complete loops maintain question/index and random-slot consistency", () => {
  let slot = -1, angle = 0, index = 0;
  for (let i = 0; i < 240; i++) {
    index = (index + 1) % heroProfiles.length;
    const nextSlot = chooseSlot(slot, () => ((i * 37) % 101) / 101);
    assert.notEqual(nextSlot, slot);
    const target = nextAngleFor(angle, index, nextSlot);
    angle = mod(target, 360);
    slot = nextSlot;
    assert.equal(mod(angle + index * 30, 360), 30 * slot);
  }
  assert.equal(index, 0);
});

import { createHeroController } from "../components/t3/hero-signature-motion.ts";

function harness({ reduced = false, hidden = false } = {}) {
  let now = 0, id = 0, latest, lastPaint;
  const queue = new Map();
  const events = [];
  const add = (callback, delay) => {
    queue.set(++id, { callback, at: now + delay });
    return id;
  };
  const clock = {
    now: () => now,
    requestFrame: callback => add(callback, 10),
    cancelFrame: id => queue.delete(id),
    setTimer: (callback, delay) => add(callback, delay),
    clearTimer: id => queue.delete(id),
    isHidden: () => hidden,
    prefersReducedMotion: () => reduced,
  };
  const controller = createHeroController(clock, view => {
    latest = view;
    events.push({ time: now, ...view });
  }, (frame, depth) => { lastPaint = { frame, depth }; }, () => .4);
  function advance(ms) {
    const end = now + ms;
    for (;;) {
      const next = [...queue.entries()].sort((a,b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      queue.delete(next[0]);
      now = next[1].at;
      next[1].callback(now);
    }
    now = end;
  }
  controller.initialize();
  return {
    controller, advance, events,
    get view() { return latest; },
    get paint() { return lastPaint; },
    get pending() { return queue.size; },
    setReduced(value) { reduced = value; controller.onMotionPreference(); },
    setHidden(value) { hidden = value; controller.onVisibilityChange(); },
  };
}
test("controller publishes the matching question and symbol in a single settled render", () => {
  const h = harness();
  h.advance(10);
  assert.equal(h.view.phase, "departing");
  assert.equal(h.paint.frame.opacity, 0);
  h.advance(MOTION_MS);
  assert.equal(h.view.phase, "reveal");
  assert.equal(h.view.index, 0);
  assert.equal(h.view.announceIndex, null);
  assert.equal(h.paint.depth, false);
  const first = h.paint.frame.angle;
  h.advance(READING_MS);
  assert.equal(h.view.phase, "departing");
  h.advance(MOTION_MS);
  assert.equal(h.view.index, 1);
  assert.equal(h.view.phase, "reveal");
  assert.notEqual(mod(first, 360), mod(h.paint.frame.angle + 30, 360));
  assert.equal(h.view.announceIndex, null);
  h.controller.dispose();
});
test("manual next announces only the selected question and ignores overlapping clicks", () => {
  const h = harness();
  h.advance(10+MOTION_MS);
  h.controller.next();
  h.controller.next();
  h.controller.next();
  h.advance(MOTION_MS);
  assert.equal(h.view.index, 1);
  assert.equal(h.view.announceIndex, 1);
  h.controller.dispose();
});
test("pause settles pending rotation and cancels autoplay; resume starts the next transition immediately", () => {
  const h = harness();
  h.advance(10+MOTION_MS);
  h.controller.next();
  h.advance(200);
  h.controller.toggle();
  assert.equal(h.view.index, 1);
  assert.equal(h.view.phase, "static");
  assert.equal(h.view.paused, true);
  assert.equal(h.pending, 0);
  h.advance(20000);
  assert.equal(h.view.index, 1);
  h.controller.toggle();
  assert.equal(h.view.paused, false);
  assert.equal(h.view.phase, "departing");
  assert.equal(h.view.index, 1);
  h.advance(MOTION_MS - 1);
  assert.equal(h.view.index, 1);
  h.advance(1);
  assert.equal(h.view.index, 2);
  assert.equal(h.view.phase, "reveal");
  h.advance(READING_MS - 1);
  assert.equal(h.view.phase, "reveal");
  h.advance(1);
  assert.equal(h.view.phase, "departing");
  h.controller.dispose();
});
test("play during a paused reading interval advances immediately without waiting", () => {
  const h = harness();
  h.advance(10 + MOTION_MS);
  h.advance(1000);
  h.controller.toggle();
  assert.equal(h.view.index, 0);
  assert.equal(h.view.paused, true);
  assert.equal(h.pending, 0);
  h.advance(30000);
  h.controller.toggle();
  assert.equal(h.view.phase, "departing");
  assert.equal(h.view.index, 0);
  h.advance(MOTION_MS);
  assert.equal(h.view.index, 1);
  assert.equal(h.view.phase, "reveal");
  h.controller.dispose();
});
test("reduced motion is static, no timer, manual next remains available", () => {
  const h = harness({ reduced: true });
  h.advance(10);
  assert.equal(h.view.reduced, true);
  assert.equal(h.view.phase, "static");
  assert.equal(h.pending, 0);
  h.controller.next();
  assert.equal(h.view.index, 1);
  assert.equal(h.view.announceIndex, 1);
  assert.equal(h.paint.depth, false);
  assert.equal(h.pending, 0);
  h.setReduced(false);
  assert.equal(h.pending, 1);
  h.advance(READING_MS+MOTION_MS);
  assert.equal(h.view.index, 2);
  h.setReduced(true);
  assert.equal(h.pending, 0);
  h.controller.dispose();
});
test("hidden tab suspends animation and timers, unmount cancels every callback", () => {
  const h = harness();
  h.advance(10+200);
  h.setHidden(true);
  assert.equal(h.view.phase, "static");
  assert.equal(h.pending, 0);
  h.advance(30000);
  assert.equal(h.view.index, 0);
  h.setHidden(false);
  h.advance(READING_MS + 100);
  assert.equal(h.view.phase, "departing");
  h.controller.dispose();
  assert.equal(h.pending, 0);
  const count = h.events.length;
  h.advance(30000);
  assert.equal(h.events.length, count);
});
