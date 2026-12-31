// The two delivery companies we book parcels with.

export interface Carrier {
  book(orderId: string, parcels: number): Promise<{ trackingNumber: string }>;
}

export declare const standardCarrier: Carrier;
export declare const expressCarrier: Carrier;
