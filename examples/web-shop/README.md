# Demo: a web shop

A made-up web shop and its Shikumi model, to try the viewer and the check without modelling
anything first. The shop has no real customers, data or brand.

```bash
npx @shikumi-xyz/cli view examples/web-shop/model     # http://127.0.0.1:5188/
npx @shikumi-xyz/cli check examples/web-shop/model
```

| Folder               | What                                                                     |
| -------------------- | ------------------------------------------------------------------------ |
| [`shop/`](shop)      | the shop's code: TypeScript, a SQL schema, a glossary and an ADR. It isn't meant to run. |
| [`model/`](model)    | the model of it                                                          |

## What the model holds

- **Four processes**: check out, pay for an order (a sub-process of checkout, called through its
  "Pay by card" step), fulfil an order, and return and refund. They have 11 scenarios between
  them.
- **One outline flow**: the job that expires unpaid orders, known only by name, summary and
  where it starts.
- **Entities**: the order, payment, return and stock tables, with their states.
- **Concepts** from the shop's glossary, with the lifecycles of order, payment and return.
- **Gates and rules**: the express-shipping switch, the auto-approve limit for refunds, the
  payment timeout, the 30-day return window, and reserving stock before payment (from the ADR).
- **Two findings**. A payment webhook that arrives after the expiry job cancelled the order still
  marks it paid, although its stock was released. And a return always refunds the whole order.

Steps the code can't show, such as the customer entering card details on the provider's page,
are marked `inferred`, so the check warns about them. That is expected.

## How it points at the code

`model/project.json` names the code as `"path": "../../.."` (this repo's root, relative to the
model) at `"ref": "HEAD"`. So the check reads the shop's files at whatever commit you have
checked out, and the anchors' paths start with `examples/web-shop/shop/`. A model of your own
code usually names its repo and a branch, such as `"ref": "main"`.
