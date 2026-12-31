import { randomUUID } from "node:crypto";
import { config } from "../config.ts";
import { db, type Line, type Order } from "../db.ts";
import { reserveStock } from "../inventory/stock.ts";
import { startPayment } from "../payments/payments.ts";
import { validateCart } from "./cart.ts";

export type PlaceOrderResult =
  | { ok: true; order: Order; paymentUrl: string }
  | { ok: false; problems: Awaited<ReturnType<typeof validateCart>> };

/** The customer pressed "Place order": check the cart, hold the stock, create the order, start paying. */
export async function placeOrder(customerId: string, lines: Line[], express: boolean): Promise<PlaceOrderResult> {
  const problems = await validateCart(lines);
  if (problems.length) return { ok: false, problems };

  await reserveStock(lines);
  const order = await createOrder(customerId, lines, express && config.EXPRESS_SHIPPING);
  const paymentUrl = await startPayment(order);
  return { ok: true, order, paymentUrl };
}

export async function createOrder(customerId: string, lines: Line[], express: boolean): Promise<Order> {
  const totalCents = lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0);
  return db.orders.insert({
    id: randomUUID(),
    customerId,
    lines,
    totalCents,
    status: "AWAITING_PAYMENT",
    express,
    createdAt: new Date(),
  });
}

/** Shown when the payment went through: the order is confirmed by email. */
export async function sendOrderConfirmation(order: Order): Promise<void> {
  await mailer.send(order.customerId, "order-confirmed", { orderId: order.id });
}

declare const mailer: { send(to: string, template: string, data: object): Promise<void> };
