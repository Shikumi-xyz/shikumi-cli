# Demo shop

A small, made-up web shop: just enough code for the Shikumi model in [`../model`](../model) to
anchor to. It isn't meant to run. It has no dependencies and no tests, and its database and
payment provider are interfaces.

| Folder            | What                                                     |
| ----------------- | -------------------------------------------------------- |
| `src/api/`        | HTTP routes                                              |
| `src/checkout/`   | carts and placing an order                               |
| `src/payments/`   | the card payment, through a provider, and its webhook    |
| `src/fulfilment/` | picking, packing and shipping                            |
| `src/returns/`    | returns and refunds                                      |
| `src/inventory/`  | stock reservations                                       |
| `src/jobs/`       | scheduled jobs                                           |
| `db/schema.sql`   | the tables and their status values                       |
| `docs/`           | the glossary and an ADR                                  |
