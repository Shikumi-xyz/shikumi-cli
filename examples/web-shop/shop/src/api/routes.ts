import { placeOrder } from "../checkout/place-order.ts";
import { markDelivered, shipOrder } from "../fulfilment/fulfil.ts";
import { handlePaymentWebhook } from "../payments/payments.ts";
import { approveReturn, receiveReturn, rejectReturn, requestReturn } from "../returns/returns.ts";

export const routes = {
  "POST /orders": (req: Req) => placeOrder(req.user, req.body.lines, req.body.express),
  "POST /webhooks/payments": (req: Req) => handlePaymentWebhook(req.raw, req.headers["x-signature"]),
  "POST /admin/orders/:id/ship": (req: Req) => shipOrder(req.params.id, req.body.parcels),
  "POST /webhooks/tracking": (req: Req) => markDelivered(req.body.trackingNumber),
  "POST /orders/:id/returns": (req: Req) => requestReturn(req.params.id, req.body.reason),
  "POST /admin/returns/:id/approve": (req: Req) => approveReturn(req.params.id),
  "POST /admin/returns/:id/reject": (req: Req) => rejectReturn(req.params.id, req.body.why),
  "POST /admin/returns/:id/received": (req: Req) => receiveReturn(req.params.id),
};

interface Req {
  user: string;
  params: Record<string, string>;
  headers: Record<string, string>;
  body: any;
  raw: string;
}
