/**
 * A throwaway web shop for tests: a git repo with a little code, and a model of its "place order"
 * process anchored to that code. Each call makes fresh temp directories.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export interface Shop {
  /** The code repo (branch `main`). */
  repo: string;
  /** The model directory. */
  model: string;
  /** The SHA of `main`. */
  sha: string;
  /** Write a JSON file into the model (path relative to the model). */
  write(path: string, value: unknown): void;
}

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

export const shopProcess = {
  id: "place-order",
  name: "Place an order",
  domain: "sales",
  summary: "A customer buys what is in the cart.",
  trigger: "The customer presses Buy",
  start: "start",
  steps: [
    { id: "start", name: "Buy", kind: "start", actor: "customer", summary: "Presses Buy", next: "create" },
    {
      id: "create",
      name: "Create the order",
      kind: "action",
      actor: "shop",
      summary: "Stores the order",
      next: "done",
      writes: [{ entity: "order", to: "PLACED" }],
      anchors: [{ path: "src/orders.ts", symbol: "createOrder", kind: "function" }],
    },
    { id: "done", name: "Placed", kind: "end", actor: "shop", summary: "The order exists" },
  ],
};

export function makeShop(): Shop {
  const repo = mkdtempSync(join(tmpdir(), "shikumi-shop-code-"));
  mkdirSync(join(repo, "src"));
  writeFileSync(
    join(repo, "src/orders.ts"),
    "// orders\n\nexport function createOrder(cart: string[]) {\n  return { status: 'PLACED', cart };\n}\n",
  );
  git(repo, "init", "-q", "-b", "main");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "shop");
  const sha = git(repo, "rev-parse", "main");

  const model = mkdtempSync(join(tmpdir(), "shikumi-shop-model-"));
  const write = (path: string, value: unknown) => writeJson(join(model, path), value);
  write("project.json", {
    id: "web-shop",
    name: "Web shop",
    summary: "A small web shop.",
    repo: { path: repo, ref: "main" },
    processes: ["place-order"],
  });
  write("catalog.json", {
    domains: [{ id: "sales", name: "Sales", summary: "Selling" }],
    actors: [
      { id: "customer", name: "Customer", kind: "person" },
      { id: "shop", name: "Shop", kind: "service" },
    ],
  });
  write("entities.json", {
    entities: [{ id: "order", name: "Order", summary: "A purchase", states: [{ id: "PLACED" }] }],
  });
  write("processes/place-order.json", shopProcess);
  return { repo, model, sha, write };
}
