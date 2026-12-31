import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { z } from "zod";
import { checkModel, checkSummary, CheckUsageError, formatReport, lenient, main } from "./check.ts";
import { makeShop, shopProcess } from "./fixture.ts";

test("a model that matches its code passes", () => {
  const shop = makeShop();
  const r = checkModel(shop.model);
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
  assert.match(r.header, new RegExp(`^Shikumi check · Web shop @ main ${shop.sha.slice(0, 9)}\\n`));
  assert.match(r.header, /1 process\(es\) · 3 steps · 1 entities · 0 gates · 0 rules · 1 anchors/);
  assert.deepEqual(r.stamped, []);
  assert.deepEqual(checkSummary(r), { ok: true, errors: 0, warnings: r.warnings.length });
});

test("an anchor whose symbol is gone is an error", () => {
  const shop = makeShop();
  const steps = structuredClone(shopProcess.steps);
  steps[1].anchors = [{ path: "src/orders.ts", symbol: "submitOrder", kind: "function" }];
  shop.write("processes/place-order.json", { ...shopProcess, steps });
  const r = checkModel(shop.model);
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors, ['process place-order › create: symbol "submitOrder" not found in src/orders.ts']);
});

test("a schema error names the file and the field", () => {
  const shop = makeShop();
  shop.write("catalog.json", {
    domains: [{ id: "sales", name: "Sales", summary: "Selling" }],
    actors: [
      { id: "customer", name: "Customer", kind: "robot" },
      { id: "shop", name: "Shop", kind: "service" },
    ],
    // gates, rules and sources left out: their defaults still apply
  });
  const r = checkModel(shop.model);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.startsWith("catalog.json: actors.0.kind:")), r.errors.join("\n"));
});

test("a bad step doesn't stop the check from reading the rest of its process", () => {
  const shop = makeShop();
  const steps = structuredClone(shopProcess.steps) as Record<string, unknown>[];
  steps[1] = { ...steps[1], kind: "teleport" }; // fails; its siblings still get their defaults
  delete steps[2].anchors;
  shop.write("processes/place-order.json", { ...shopProcess, steps });
  const r = checkModel(shop.model);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.startsWith("processes/place-order.json: steps.1.kind:")), r.errors.join("\n"));
  assert.match(r.header, /3 steps/);
});

test("lenient parses what it can and keeps the rest as written", () => {
  const S = z.object({ a: z.array(z.string()).default([]), b: z.number(), c: z.array(z.object({ x: z.string(), y: z.array(z.number()).default([]) })) });
  assert.deepEqual(lenient(S, { b: "nope", c: [{ x: "ok" }, { x: 1 }] }), {
    a: [],
    b: "nope",
    c: [{ x: "ok", y: [] }, { x: 1, y: [] }],
  });
});

test("--stamp writes verifiedAt and lines.json, only when the check passes", () => {
  const shop = makeShop();
  const r = checkModel(shop.model, { stamp: true });
  assert.deepEqual(r.stamped, [`stamped verifiedAt = ${shop.sha} · 1 anchor lines`]);
  const project = JSON.parse(readFileSync(join(shop.model, "project.json"), "utf8"));
  assert.equal(project.repo.verifiedAt, shop.sha);
  assert.deepEqual(JSON.parse(readFileSync(join(shop.model, "lines.json"), "utf8")), {
    sha: shop.sha,
    lines: { "src/orders.ts#createOrder": 3 },
  });

  const broken = makeShop();
  broken.write("processes/place-order.json", { ...shopProcess, start: "nowhere" });
  assert.deepEqual(checkModel(broken.model, { stamp: true }).stamped, []);
  assert.equal(JSON.parse(readFileSync(join(broken.model, "project.json"), "utf8")).repo.verifiedAt, undefined);
});

test("a missing branch model is a usage error; a file that isn't JSON throws", () => {
  const shop = makeShop();
  assert.throws(() => checkModel(shop.model, { branch: "nope" }), CheckUsageError);
  writeFileSync(join(shop.model, "entities.json"), "{ not json");
  assert.throws(() => checkModel(shop.model), SyntaxError);
});

test("formatReport prints the human summary, or the JSON line", () => {
  const r = { ok: false, header: "Shikumi check · X", errors: ["e1"], warnings: ["w1"], stamped: [] };
  assert.equal(formatReport(r), "Shikumi check · X\n  ⚠ w1\n  ✖ e1\n\n1 error(s), 1 warning(s)");
  assert.equal(
    formatReport(r, { json: true }),
    'Shikumi check · X\n  ⚠ w1\n  ✖ e1\n{"ok":false,"errors":1,"warnings":1}',
  );
  assert.equal(formatReport({ ...r, ok: true, errors: [], warnings: [] }), "Shikumi check · X\n\nOK · 0 warning(s)");
});

test("main returns the exit code: 0 passing, 1 errors, 2 usage", () => {
  const log = console.log;
  const err = console.error;
  const out: string[] = [];
  console.log = (s: string) => out.push(s);
  console.error = (s: string) => out.push(s);
  try {
    const shop = makeShop();
    assert.equal(main([shop.model]), 0);
    assert.match(out.at(-1)!, /\nOK · \d+ warning\(s\)$/);
    assert.equal(main([shop.model, "--json"]), 0);
    assert.match(out.at(-1)!, /\n\{"ok":true,"errors":0,"warnings":\d+\}$/);
    assert.equal(main([]), 2);
    assert.equal(main([shop.model, "--branch"]), 2);
    assert.equal(main([shop.model, "--bogus"]), 2);
    assert.equal(main([shop.model, "--branch", "nope"]), 2);
    shop.write("processes/place-order.json", { ...shopProcess, start: "nowhere" });
    assert.equal(main([shop.model]), 1);
  } finally {
    console.log = log;
    console.error = err;
  }
});
