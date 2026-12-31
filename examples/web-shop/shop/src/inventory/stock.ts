import { db, type Line } from "../db.ts";

export class OutOfStock extends Error {}

/** Holds the items for this order, so two customers can't buy the last one (ADR-0001). */
export async function reserveStock(lines: Line[]): Promise<void> {
  for (const line of lines) {
    if ((await db.stock.available(line.sku)) < line.quantity) throw new OutOfStock(line.sku);
  }
  for (const line of lines) await db.stock.reserve(line.sku, line.quantity);
}

/** Puts the items back on sale: the payment failed or the order was cancelled. */
export async function releaseStock(lines: Line[]): Promise<void> {
  for (const line of lines) await db.stock.release(line.sku, line.quantity);
}
