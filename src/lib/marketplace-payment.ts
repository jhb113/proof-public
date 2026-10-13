/** Future payment integrations own money movement outside Proof.
 * The prototype never implements or calls this port. Replace the mock
 * PAYMENT_PENDING transition with a verified provider callback before launch.
 */
export interface MarketplacePaymentProvider {
  preparePayment(input: { transactionId: string; amount: number; currency: "KRW"; buyerId: string }): Promise<{provider: string; paymentReference: string; checkoutUrl: string}>;
  verifyPayment(input: {paymentReference: string}): Promise<{status: "PENDING" | "PAID" | "FAILED"; amount: number; currency: "KRW"}>;
  requestSellerPayout(input: {transactionId: string; paymentReference: string; sellerAccountReference: string; marketplaceFeeAmount: number}): Promise<{payoutReference: string; status: "PENDING" | "COMPLETED"}>;
}
// In production, payment/payout references belong on server-side records.
// Proof stores neither buyer funds nor a balance or wallet in this prototype.
