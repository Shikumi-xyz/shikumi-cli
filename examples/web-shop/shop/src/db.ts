// The database, as the code sees it. Statuses match db/schema.sql.

export type OrderStatus =
  | "AWAITING_PAYMENT"
  | "PAID"
  | "PAYMENT_FAILED"
  | "CANCELLED"
  | "SHIPPED"
  | "DELIVERED"
  | "REFUNDED";
export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED";
export type ReturnStatus = "REQUESTED" | "APPROVED" | "REJECTED" | "RECEIVED" | "REFUNDED";

export interface Line {
  sku: string;
  quantity: number;
  priceCents: number;
}

export interface Order {
  id: string;
  customerId: string;
  lines: Line[];
  totalCents: number;
  status: OrderStatus;
  express: boolean;
  trackingNumber?: string;
  createdAt: Date;
  deliveredAt?: Date;
}

export interface Payment {
  id: string;
  orderId: string;
  providerRef: string;
  amountCents: number;
  status: PaymentStatus;
}

export interface Return {
  id: string;
  orderId: string;
  reason: string;
  amountCents: number;
  status: ReturnStatus;
}

export interface Db {
  orders: Table<Order>;
  payments: Table<Payment>;
  returns: Table<Return>;
  stock: { available(sku: string): Promise<number>; reserve(sku: string, n: number): Promise<void>; release(sku: string, n: number): Promise<void> };
  /** Updates the row only if its status is still `from`; false when it was not. */
  transition<T extends { status: string }>(table: Table<T>, id: string, from: T["status"] | T["status"][], to: T["status"], fields?: Partial<T>): Promise<boolean>;
}

export interface Table<T> {
  get(id: string): Promise<T>;
  insert(row: T): Promise<T>;
  update(id: string, fields: Partial<T>): Promise<void>;
  where(filter: Partial<T> & { olderThanMinutes?: number }): Promise<T[]>;
}

export declare const db: Db;
