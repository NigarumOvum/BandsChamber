import { createClient } from "@libsql/client";
import { afterEach, describe, expect, it } from "vitest";

import {
  claimPurchaseEmail,
  createSubscription,
  ensureInitialSubscriptionPayment,
  findPaymentByOrderId,
  findPurchaseById,
  finishPurchaseEmail,
  parseMembershipCheckoutDetails,
  recordPayment,
  setMembershipDbClientForTests,
} from "@/lib/membership";

let testClient: ReturnType<typeof createClient> | null = null;

afterEach(async () => {
  setMembershipDbClientForTests(null);
  await testClient?.close();
  testClient = null;
});

describe("membership checkout", () => {
  it("normalizes valid contact and billing details and rejects invalid data", () => {
    expect(
      parseMembershipCheckoutDetails({
        buyerName: "  Alex Rivera ",
        buyerEmail: " Alex@Example.com ",
        billingAddress: {
          line1: "  123 Main St ",
          line2: "",
          city: " Austin ",
          region: " TX ",
          postalCode: " 78701 ",
          country: "us",
        },
        marketingOptIn: false,
      }),
    ).toEqual({
      buyerName: "Alex Rivera",
      buyerEmail: "alex@example.com",
      billingAddress: {
        line1: "123 Main St",
        line2: null,
        city: "Austin",
        region: "TX",
        postalCode: "78701",
        country: "US",
      },
      marketingOptIn: false,
    });
    expect(
      parseMembershipCheckoutDetails({
        buyerName: "Alex",
        buyerEmail: "invalid",
        billingAddress: { line1: "1 Main", city: "Austin", region: "TX", postalCode: "1", country: "US" },
        marketingOptIn: false,
      }),
    ).toBeNull();
  });

  it("persists an initial subscription purchase and claims each email only once", async () => {
    testClient = createClient({ url: "file::memory:" });
    setMembershipDbClientForTests(testClient);
    const subscription = await createSubscription({
      userId: "buyer-1",
      planId: "pro",
      paypalSubscriptionId: "I-SUBSCRIPTION-1",
      buyerName: "Alex Rivera",
      buyerEmail: "alex@example.com",
      billingAddress: {
        line1: "123 Main St",
        line2: null,
        city: "Austin",
        region: "TX",
        postalCode: "78701",
        country: "US",
      },
      marketingOptIn: true,
      marketingConsentAt: "2026-01-01T00:00:00.000Z",
    });

    const purchase = await ensureInitialSubscriptionPayment(subscription.paypalSubscriptionId!);
    expect(purchase).toMatchObject({
      userId: "buyer-1",
      amountCents: 999,
      status: "captured",
      marketingOptIn: true,
      marketingConsentAt: "2026-01-01T00:00:00.000Z",
      receiptEmailStatus: "pending",
    });
    expect(await claimPurchaseEmail(purchase!.id, "receipt")).toBe(true);
    expect(await claimPurchaseEmail(purchase!.id, "receipt")).toBe(false);
    await finishPurchaseEmail(purchase!.id, "receipt", "sent");
    expect((await findPurchaseById(purchase!.id))?.receiptEmailStatus).toBe("sent");
    expect(await claimPurchaseEmail(purchase!.id, "receipt")).toBe(false);

    await recordPayment({
      userId: "buyer-1",
      planId: "lifetime",
      paypalOrderId: "ORDER-1",
      amountCents: 14900,
      currency: "USD",
      status: "created",
      checkoutDetails: {
        buyerName: "Alex Rivera",
        buyerEmail: "alex@example.com",
        billingAddress: {
          line1: "123 Main St",
          line2: null,
          city: "Austin",
          region: "TX",
          postalCode: "78701",
          country: "US",
        },
        marketingOptIn: false,
      },
    });
    expect(await findPaymentByOrderId("ORDER-1")).toMatchObject({
      buyerEmail: "alex@example.com",
      billingAddress: { city: "Austin" },
      marketingOptIn: false,
    });
  });
});
