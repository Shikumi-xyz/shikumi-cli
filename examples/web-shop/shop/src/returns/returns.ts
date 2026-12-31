import { randomUUID } from "node:crypto";
import { config } from "../config.ts";
import { db, type Return } from "../db.ts";
import { provider } from "../payments/provider.ts";

export class OutsideReturnWindow extends Error {}

/** The customer asks to send an order back. */
export async function requestReturn(orderId: string, reason: string): Promise<Return> {
  const order = await db.orders.get(orderId);
  if (!withinReturnWindow(order.deliveredAt)) throw new OutsideReturnWindow(orderId);
  const ret = await db.returns.insert({
    id: randomUUID(),
    orderId,
    reason,
    amountCents: order.totalCents,
    status: "REQUESTED",
  });
  if (ret.amountCents <= config.REFUND_AUTO_APPROVE_LIMIT) await approveReturn(ret.id);
  else await support.queueForReview(ret.id);
  return ret;
}

export function withinReturnWindow(deliveredAt: Date | undefined, now = new Date()): boolean {
  if (!deliveredAt) return false;
  return now.getTime() - deliveredAt.getTime() <= config.RETURN_WINDOW_DAYS * 24 * 3600 * 1000;
}

/** Approved, by the limit or by support staff: the customer gets a return label. */
export async function approveReturn(returnId: string): Promise<void> {
  await db.transition(db.returns, returnId, "REQUESTED", "APPROVED");
  const ret = await db.returns.get(returnId);
  await mailer.send(ret.orderId, "return-label", { returnId });
}

export async function rejectReturn(returnId: string, why: string): Promise<void> {
  await db.transition(db.returns, returnId, "REQUESTED", "REJECTED");
  await mailer.send(returnId, "return-rejected", { why });
}

/** The warehouse received the parcel back: refund the card and close the order. */
export async function receiveReturn(returnId: string): Promise<void> {
  await db.transition(db.returns, returnId, "APPROVED", "RECEIVED");
  await refundOrder(returnId);
}

export async function refundOrder(returnId: string): Promise<void> {
  const ret = await db.returns.get(returnId);
  const [payment] = await db.payments.where({ orderId: ret.orderId, status: "SUCCEEDED" });
  await provider.refund(payment.providerRef, ret.amountCents);
  await db.transition(db.payments, payment.id, "SUCCEEDED", "REFUNDED");
  await db.transition(db.returns, returnId, "RECEIVED", "REFUNDED");
  await db.transition(db.orders, ret.orderId, "DELIVERED", "REFUNDED");
}

declare const support: { queueForReview(returnId: string): Promise<void> };
declare const mailer: { send(to: string, template: string, data: object): Promise<void> };
