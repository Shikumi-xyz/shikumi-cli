import { db, type Line } from "../db.ts";

export interface CartProblem {
  sku?: string;
  problem: "empty" | "out-of-stock" | "price-changed";
}

/** What stops this cart from becoming an order, if anything. */
export async function validateCart(lines: Line[]): Promise<CartProblem[]> {
  if (!lines.length) return [{ problem: "empty" }];
  const problems: CartProblem[] = [];
  for (const line of lines) {
    if ((await db.stock.available(line.sku)) < line.quantity) problems.push({ sku: line.sku, problem: "out-of-stock" });
  }
  return problems;
}
