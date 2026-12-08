import { sendEmail, type SendEmailResult } from "@/lib/email";
import {
  claimPurchaseEmail,
  findPurchaseById,
  finishPurchaseEmail,
  type MembershipPurchase,
} from "@/lib/membership";

const ADMIN_EMAIL = "b.pdrn.rdz@gmail.com";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function formatPurchase(purchase: MembershipPurchase) {
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: purchase.currency,
  }).format(purchase.amountCents / 100);
  const address = purchase.billingAddress;
  const addressText = address
    ? [
        address.line1,
        address.line2,
        `${address.city}, ${address.region} ${address.postalCode}`,
        address.country,
      ]
        .filter(Boolean)
        .join("\n")
    : "Not provided";
  const transactionId = purchase.paypalCaptureId ?? purchase.paypalSubscriptionId ?? purchase.paypalOrderId ?? "Unavailable";
  return {
    amount,
    transactionId,
    addressText,
    addressHtml: escapeHtml(addressText).replace(/\n/g, "<br>"),
    purchaseDate: purchase.createdAt,
    marketingConsent: purchase.marketingOptIn
      ? `Yes - ${purchase.marketingConsentAt ?? "timestamp unavailable"}`
      : "No",
  };
}

async function sendPurchaseMessage(
  purchase: MembershipPurchase,
  recipient: "receipt" | "admin",
): Promise<boolean> {
  if (recipient === "receipt" && !purchase.buyerEmail) {
    console.error("Purchase receipt was not sent: buyer email is missing", purchase.id);
    return false;
  }
  let claimed: boolean;
  try {
    claimed = await claimPurchaseEmail(purchase.id, recipient);
  } catch (error) {
    console.error(`Purchase ${recipient} email could not be claimed`, purchase.id, error);
    return false;
  }
  if (!claimed) {
    const latest = await findPurchaseById(purchase.id);
    return (recipient === "receipt" ? latest?.receiptEmailStatus : latest?.adminEmailStatus) === "sent";
  }

  const details = formatPurchase(purchase);
  const recipientEmail = recipient === "receipt" ? purchase.buyerEmail! : ADMIN_EMAIL;
  const name = escapeHtml(purchase.buyerName ?? "Customer");
  const subject =
    recipient === "receipt"
      ? "Your BandsChamber membership purchase"
      : `BandsChamber purchase: ${purchase.buyerName ?? purchase.userId}`;
  const text = [
    recipient === "receipt" ? `Hello ${purchase.buyerName ?? "there"},` : "A membership purchase was completed.",
    `Plan: ${purchase.planId}`,
    `Amount: ${details.amount}`,
    `Transaction: ${details.transactionId}`,
    `Purchase date: ${details.purchaseDate}`,
    `Billing address:\n${details.addressText}`,
    `Marketing consent: ${details.marketingConsent}`,
  ].join("\n\n");
  const html = `<main style="font-family:Arial,sans-serif;color:#17212b;line-height:1.6">
    <h1>${recipient === "receipt" ? "Purchase confirmed" : "New membership purchase"}</h1>
    <p>${recipient === "receipt" ? `Hello ${name}, thank you for your purchase.` : `Buyer: ${name} (${escapeHtml(purchase.buyerEmail ?? "email unavailable")})`}</p>
    <p><strong>Plan:</strong> ${escapeHtml(purchase.planId)}<br>
    <strong>Amount:</strong> ${escapeHtml(details.amount)}<br>
    <strong>Transaction:</strong> ${escapeHtml(details.transactionId)}<br>
    <strong>Purchase date:</strong> ${escapeHtml(details.purchaseDate)}</p>
    <p><strong>Billing address</strong><br>${details.addressHtml}</p>
    <p><strong>Marketing consent:</strong> ${escapeHtml(details.marketingConsent)}</p>
  </main>`;

  let result: SendEmailResult;
  try {
    result = await sendEmail({ to: recipientEmail, subject, text, html });
  } catch (error) {
    console.error(`Purchase ${recipient} email delivery failed`, purchase.id, error);
    try {
      await finishPurchaseEmail(purchase.id, recipient, "failed");
    } catch (persistError) {
      console.error(`Purchase ${recipient} email failure could not be persisted`, purchase.id, persistError);
    }
    return false;
  }
  if (!result.ok) {
    console.error(`Purchase ${recipient} email delivery failed`, purchase.id, result.message);
  }
  try {
    await finishPurchaseEmail(purchase.id, recipient, result.ok ? "sent" : "failed");
  } catch (error) {
    console.error(`Purchase ${recipient} email status could not be persisted`, purchase.id, error);
    return false;
  }
  return result.ok;
}

export async function sendPurchaseEmails(purchaseId: string) {
  try {
    const purchase = await findPurchaseById(purchaseId);
    if (!purchase) throw new Error("Purchase record was not found for email delivery");
    const [receiptSent, adminSent] = await Promise.all([
      sendPurchaseMessage(purchase, "receipt"),
      sendPurchaseMessage(purchase, "admin"),
    ]);
    return { receiptSent, adminSent, deliveryFailed: !receiptSent || !adminSent };
  } catch (error) {
    console.error("Purchase email processing failed", purchaseId, error);
    return { receiptSent: false, adminSent: false, deliveryFailed: true };
  }
}
