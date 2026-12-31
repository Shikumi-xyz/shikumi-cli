// Settings read from the environment at start-up.

export const config = {
  /** Minutes an order may wait for its payment before the expiry job cancels it. */
  PAYMENT_TIMEOUT_MINUTES: Number(process.env.PAYMENT_TIMEOUT_MINUTES ?? 30),
  /** Offer next-day delivery at checkout and book it with the express carrier. */
  EXPRESS_SHIPPING: process.env.EXPRESS_SHIPPING === "on",
  /** Returns worth up to this (in cents) are approved without a person looking at them. */
  REFUND_AUTO_APPROVE_LIMIT: Number(process.env.REFUND_AUTO_APPROVE_LIMIT ?? 5000),
  /** Days after delivery a customer may ask to return an order. */
  RETURN_WINDOW_DAYS: 30,
};
