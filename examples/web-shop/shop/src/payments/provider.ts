// The card payment provider, behind an interface. It hosts the payment page and calls our
// webhook with the result.

export interface PaymentProvider {
  /** A payment for this amount; the customer pays on the provider's page at `url`. */
  createIntent(amountCents: number, reference: string): Promise<{ id: string; url: string }>;
  refund(providerRef: string, amountCents: number): Promise<void>;
  /** Throws when the webhook's signature isn't the provider's. */
  verifySignature(body: string, signature: string): void;
}

export declare const provider: PaymentProvider;
