import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { serialDebounce } from "./watch.ts";

test("a burst of changes makes one run", async () => {
  let runs = 0;
  const r = serialDebounce(async () => {
    runs++;
  }, 20);
  for (let i = 0; i < 5; i++) r.trigger();
  await sleep(60);
  assert.equal(runs, 1);
});

test("changes during a run queue exactly one more, never overlapping", async () => {
  let runs = 0;
  let active = 0;
  let maxActive = 0;
  const r = serialDebounce(async () => {
    runs++;
    active++;
    maxActive = Math.max(maxActive, active);
    await sleep(50);
    active--;
  }, 10);
  r.trigger();
  await sleep(20); // the first run is under way
  r.trigger();
  r.trigger();
  await sleep(30);
  r.trigger(); // still during the first run
  await sleep(150);
  assert.equal(runs, 2);
  assert.equal(maxActive, 1);
  r.stop();
});
