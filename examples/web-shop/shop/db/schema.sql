-- The shop's tables. Status columns are enums; the code's types in src/db.ts match them.

CREATE TYPE order_status AS ENUM
  ('AWAITING_PAYMENT', 'PAID', 'PAYMENT_FAILED', 'CANCELLED', 'SHIPPED', 'DELIVERED', 'REFUNDED');
CREATE TYPE payment_status AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED');
CREATE TYPE return_status AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'RECEIVED', 'REFUNDED');

CREATE TABLE customers (
  id         uuid PRIMARY KEY,
  email      text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE products (
  sku         text PRIMARY KEY,
  name        text NOT NULL,
  price_cents integer NOT NULL
);

CREATE TABLE stock (
  sku       text PRIMARY KEY REFERENCES products,
  on_hand   integer NOT NULL,
  reserved  integer NOT NULL DEFAULT 0
);

CREATE TABLE orders (
  id              uuid PRIMARY KEY,
  customer_id     uuid NOT NULL REFERENCES customers,
  total_cents     integer NOT NULL,
  status          order_status NOT NULL,
  express         boolean NOT NULL DEFAULT false,
  tracking_number text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  delivered_at    timestamptz
);

CREATE TABLE payments (
  id           uuid PRIMARY KEY,
  order_id     uuid NOT NULL REFERENCES orders,
  provider_ref text NOT NULL UNIQUE,
  amount_cents integer NOT NULL,
  status       payment_status NOT NULL
);

CREATE TABLE returns (
  id           uuid PRIMARY KEY,
  order_id     uuid NOT NULL REFERENCES orders,
  reason       text NOT NULL,
  amount_cents integer NOT NULL,
  status       return_status NOT NULL
);
