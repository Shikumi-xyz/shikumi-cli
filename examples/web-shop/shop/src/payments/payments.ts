import { randomUUID } from "node:crypto";
import { sendOrderConfirmation } from "../checkout/place-order.ts";
import { db, type Order } from "../db.ts";
import { releaseStock } from "../inventory/stock.ts";
import { startFulfilment } from "../fulfilment/fulfil.ts";
import { provider } from "./provider.ts";

/** Opens a payment at the provider and returns the page the customer pays on. */
export async function startPayment(order: Order): Promise<string> {
  const intent = await provider.createIntent(order.totalCents, order.id);
  await db.payments.insert({
    id: randomUUID(),
    orderId: order.id,
    providerRef: intent.id,
    amountCents: order.totalCents,
    status: "PENDING",
  });
  return intent.url;
}

export interface PaymentEvent {
  type: "payment.succeeded" | "payment.failed";
  paymentRef: string;
}

/** The provider tells us how the payment ended. It may call more than once for one payment. */
export async function handlePaymentWebhook(body: string, signature: string): Promise<void> {
  provider.verifySignature(body, signature);
  const event = JSON.parse(body) as PaymentEvent;
  const [payment] = await db.payments.where({ providerRef: event.paymentRef });
  if (!payment || payment.status !== "PENDING") return; // already handled: the webhook repeats

  if (event.type === "payment.succeeded") await markPaid(payment.id, payment.orderId);
  else await markPaymentFailed(payment.id, payment.orderId);
}

async function markPaid(paymentId: string, orderId: string): Promise<void> {
  await db.transition(db.payments, paymentId, "PENDING", "SUCCEEDED");
  // Not guarded on AWAITING_PAYMENT: see the finding "late payment on a cancelled order".
  await db.orders.update(orderId, { status: "PAID" });
  const order = await db.orders.get(orderId);
  await sendOrderConfirmation(order);
  await startFulfilment(order);
}

async function markPaymentFailed(paymentId: string, orderId: string): Promise<void> {
  await db.transition(db.payments, paymentId, "PENDING", "FAILED");
  const order = await db.orders.get(orderId);
  await db.transition(db.orders, orderId, "AWAITING_PAYMENT", "PAYMENT_FAILED");
  await releaseStock(order.lines);
}
