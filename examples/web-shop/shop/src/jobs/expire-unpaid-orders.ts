import { config } from "../config.ts";
import { db } from "../db.ts";
import { releaseStock } from "../inventory/stock.ts";

/** Every 5 minutes: cancel orders still waiting for their payment, and free their stock. */
export async function expireUnpaidOrders(): Promise<void> {
  const stale = await db.orders.where({ status: "AWAITING_PAYMENT", olderThanMinutes: config.PAYMENT_TIMEOUT_MINUTES });
  for (const order of stale) {
    if (await db.transition(db.orders, order.id, "AWAITING_PAYMENT", "CANCELLED")) await releaseStock(order.lines);
  }
}
