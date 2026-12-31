import { config } from "../config.ts";
import { db, type Order } from "../db.ts";
import { expressCarrier, standardCarrier } from "./carriers.ts";

/** A paid order goes on the warehouse's pick list. */
export async function startFulfilment(order: Order): Promise<void> {
  await warehouse.addToPickList(order.id, order.lines);
}

/** The warehouse packed the parcels: book the carrier and mark the order shipped. */
export async function shipOrder(orderId: string, parcels: number): Promise<void> {
  const order = await db.orders.get(orderId);
  const carrier = chooseCarrier(order);
  const { trackingNumber } = await carrier.book(order.id, parcels);
  await db.transition(db.orders, order.id, "PAID", "SHIPPED", { trackingNumber });
  await mailer.send(order.customerId, "order-shipped", { trackingNumber });
}

export function chooseCarrier(order: Order) {
  return order.express && config.EXPRESS_SHIPPING ? expressCarrier : standardCarrier;
}

/** The carrier's tracking feed says the parcel arrived. */
export async function markDelivered(trackingNumber: string): Promise<void> {
  const [order] = await db.orders.where({ trackingNumber });
  await db.transition(db.orders, order.id, "SHIPPED", "DELIVERED", { deliveredAt: new Date() });
}

declare const warehouse: { addToPickList(orderId: string, lines: Order["lines"]): Promise<void> };
declare const mailer: { send(to: string, template: string, data: object): Promise<void> };
