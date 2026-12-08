import { createClient } from "@libsql/client";
import { randomUUID } from "node:crypto";

export type BillingInterval = "one_time" | "monthly";

export type MembershipPlan = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  billingInterval: BillingInterval;
  paypalPlanId: string | null;
  features: string[];
  isActive: boolean;
  sortOrder: number;
};

export type SubscriptionStatus = "pending" | "active" | "cancelled" | "expired" | "past_due";

export type MembershipSubscription = {
  id: string;
  userId: string;
  planId: string;
  status: SubscriptionStatus;
  paypalSubscriptionId: string | null;
  paypalOrderId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  buyerName: string | null;
  buyerEmail: string | null;
  billingAddress: MembershipBillingAddress | null;
  marketingOptIn: boolean;
  marketingConsentAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MembershipBillingAddress = {
  line1: string;
  line2: string | null;
  city: string;
  region: string;
  postalCode: string;
  country: string;
};

export type MembershipCheckoutDetails = {
  buyerName: string;
  buyerEmail: string;
  billingAddress: MembershipBillingAddress;
  marketingOptIn: boolean;
};

export type PaymentStatus = "created" | "captured" | "failed" | "refunded";

export type MembershipPayment = {
  id: string;
  userId: string;
  subscriptionId: string | null;
  planId: string;
  paypalOrderId: string | null;
  paypalCaptureId: string | null;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  createdAt: string;
  updatedAt: string;
};

export type PurchaseEmailStatus = "pending" | "sending" | "sent" | "failed";

export type MembershipPurchase = MembershipPayment & {
  paypalSubscriptionId: string | null;
  buyerName: string | null;
  buyerEmail: string | null;
  billingAddress: MembershipBillingAddress | null;
  marketingOptIn: boolean;
  marketingConsentAt: string | null;
  receiptEmailStatus: PurchaseEmailStatus;
  adminEmailStatus: PurchaseEmailStatus;
};

let client: ReturnType<typeof createClient> | null = null;
let membershipTablesReady = false;
let membershipTablesPromise: Promise<void> | null = null;

function getMembershipClient() {
  if (client) return client;
  const url = process.env.MUSIC_TURSO_DATABASE_URL;
  const authToken = process.env.MUSIC_TURSO_AUTH_TOKEN;
  if (!url || !authToken) {
    throw new Error("Music production database is not configured");
  }
  client = createClient({ url, authToken });
  return client;
}

/** Tests/ops only: swap the backing DB (e.g. in-memory libSQL) and reset bootstrap state. */
export function setMembershipDbClientForTests(nextClient: ReturnType<typeof createClient> | null) {
  client = nextClient;
  membershipTablesReady = false;
  membershipTablesPromise = null;
}

function isoNow() {
  return new Date().toISOString();
}

type PlanSeed = {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  billingInterval: BillingInterval;
  features: string[];
  sortOrder: number;
};

const PLAN_SEEDS: PlanSeed[] = [
  {
    id: "free",
    name: "Free",
    description: "Explore the toolkit with the essentials. No payment required.",
    priceCents: 0,
    currency: "USD",
    billingInterval: "one_time",
    features: ["Toolkit theory tabs", "Community prompt presets", "Local DAW drafts"],
    sortOrder: 0,
  },
  {
    id: "pro",
    name: "Pro Creator",
    description: "Monthly membership for serious songwriters. Recurring via PayPal.",
    priceCents: 999,
    currency: "USD",
    billingInterval: "monthly",
    features: [
      "Everything in Free",
      "Unlimited song partitures",
      "Multitrack DAW sessions",
      "Priority prompt runs",
    ],
    sortOrder: 1,
  },
  {
    id: "lifetime",
    name: "Studio Lifetime",
    description: "One-time payment, yours forever. Single PayPal checkout.",
    priceCents: 14900,
    currency: "USD",
    billingInterval: "one_time",
    features: [
      "Everything in Pro Creator",
      "Lifetime access, no renewal",
      "Early access to new tools",
    ],
    sortOrder: 2,
  },
];

function mapPlanRow(row: Record<string, unknown>): MembershipPlan {
  let features: string[] = [];
  try {
    const parsed = JSON.parse(String(row.features_json ?? "[]"));
    if (Array.isArray(parsed)) features = parsed.map(String);
  } catch {
    features = [];
  }
  return {
    id: String(row.id),
    name: String(row.name),
    description: (row.description as string | null) ?? null,
    priceCents: Number(row.price_cents ?? 0),
    currency: String(row.currency ?? "USD"),
    billingInterval: (row.billing_interval as BillingInterval) ?? "one_time",
    paypalPlanId: (row.paypal_plan_id as string | null) ?? null,
    features,
    isActive: Number(row.is_active ?? 1) === 1,
    sortOrder: Number(row.sort_order ?? 0),
  };
}

function mapSubscriptionRow(row: Record<string, unknown>): MembershipSubscription {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    planId: String(row.plan_id),
    status: row.status as SubscriptionStatus,
    paypalSubscriptionId: (row.paypal_subscription_id as string | null) ?? null,
    paypalOrderId: (row.paypal_order_id as string | null) ?? null,
    currentPeriodStart: (row.current_period_start as string | null) ?? null,
    currentPeriodEnd: (row.current_period_end as string | null) ?? null,
    cancelAtPeriodEnd: Number(row.cancel_at_period_end ?? 0) === 1,
    buyerName: (row.buyer_name as string | null) ?? null,
    buyerEmail: (row.buyer_email as string | null) ?? null,
    billingAddress: parseBillingAddress(row.billing_address_json),
    marketingOptIn: Number(row.marketing_opt_in ?? 0) === 1,
    marketingConsentAt: (row.marketing_consent_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function parseBillingAddress(value: unknown): MembershipBillingAddress | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const address = JSON.parse(value) as MembershipBillingAddress;
    return address && typeof address.line1 === "string" ? address : null;
  } catch {
    return null;
  }
}

export function parseMembershipCheckoutDetails(value: unknown): MembershipCheckoutDetails | null {
  if (!value || typeof value !== "object") return null;
  const details = value as Record<string, unknown>;
  const address = details.billingAddress;
  if (!address || typeof address !== "object" || typeof details.marketingOptIn !== "boolean") {
    return null;
  }
  const fields = address as Record<string, unknown>;
  const normalize = (field: unknown, maxLength: number) =>
    typeof field === "string" ? field.trim().slice(0, maxLength) : "";
  const buyerName = normalize(details.buyerName, 120);
  const buyerEmail = normalize(details.buyerEmail, 254).toLowerCase();
  const line1 = normalize(fields.line1, 150);
  const line2 = normalize(fields.line2, 150);
  const city = normalize(fields.city, 100);
  const region = normalize(fields.region, 100);
  const postalCode = normalize(fields.postalCode, 30);
  const country = normalize(fields.country, 2).toUpperCase();
  if (
    !buyerName ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail) ||
    !line1 ||
    !city ||
    !region ||
    !postalCode ||
    !/^[A-Z]{2}$/.test(country)
  ) {
    return null;
  }
  return {
    buyerName,
    buyerEmail,
    billingAddress: { line1, line2: line2 || null, city, region, postalCode, country },
    marketingOptIn: details.marketingOptIn,
  };
}

function mapPaymentRow(row: Record<string, unknown>): MembershipPayment {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    subscriptionId: (row.subscription_id as string | null) ?? null,
    planId: String(row.plan_id),
    paypalOrderId: (row.paypal_order_id as string | null) ?? null,
    paypalCaptureId: (row.paypal_capture_id as string | null) ?? null,
    amountCents: Number(row.amount_cents ?? 0),
    currency: String(row.currency ?? "USD"),
    status: row.status as PaymentStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapPurchaseRow(row: Record<string, unknown>): MembershipPurchase {
  return {
    ...mapPaymentRow(row),
    paypalSubscriptionId: (row.paypal_subscription_id as string | null) ?? null,
    buyerName: (row.buyer_name as string | null) ?? null,
    buyerEmail: (row.buyer_email as string | null) ?? null,
    billingAddress: parseBillingAddress(row.billing_address_json),
    marketingOptIn: Number(row.marketing_opt_in ?? 0) === 1,
    marketingConsentAt: (row.marketing_consent_at as string | null) ?? null,
    receiptEmailStatus: (row.receipt_email_status as PurchaseEmailStatus) ?? "pending",
    adminEmailStatus: (row.admin_email_status as PurchaseEmailStatus) ?? "pending",
  };
}

export async function ensureMembershipTables() {
  if (membershipTablesReady) return;
  if (!membershipTablesPromise) {
    membershipTablesPromise = initializeMembershipTables().catch((error: unknown) => {
      membershipTablesPromise = null;
      throw error;
    });
  }
  await membershipTablesPromise;
}

async function initializeMembershipTables() {
  const db = getMembershipClient();

  await db.execute(`
    CREATE TABLE IF NOT EXISTS membership_plans (
      id text PRIMARY KEY NOT NULL,
      name text NOT NULL,
      description text,
      price_cents integer NOT NULL DEFAULT 0,
      currency text NOT NULL DEFAULT 'USD',
      billing_interval text NOT NULL DEFAULT 'one_time',
      paypal_plan_id text,
      features_json text NOT NULL DEFAULT '[]',
      is_active integer NOT NULL DEFAULT 1,
      sort_order integer NOT NULL DEFAULT 0,
      created_at text NOT NULL,
      updated_at text NOT NULL
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS membership_subscriptions (
      id text PRIMARY KEY NOT NULL,
      user_id text NOT NULL,
      plan_id text NOT NULL,
      status text NOT NULL DEFAULT 'pending',
      paypal_subscription_id text,
      paypal_order_id text,
      current_period_start text,
      current_period_end text,
      cancel_at_period_end integer NOT NULL DEFAULT 0,
      buyer_name text,
      buyer_email text,
      billing_address_json text,
      marketing_opt_in integer NOT NULL DEFAULT 0,
      marketing_consent_at text,
      created_at text NOT NULL,
      updated_at text NOT NULL
    )
  `);
  await db.execute(`
    CREATE INDEX IF NOT EXISTS membership_subscriptions_user_idx
    ON membership_subscriptions (user_id, status)
  `);
  await db.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS membership_subscriptions_paypal_sub_idx
    ON membership_subscriptions (paypal_subscription_id)
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS membership_payments (
      id text PRIMARY KEY NOT NULL,
      user_id text NOT NULL,
      subscription_id text,
      plan_id text NOT NULL,
      paypal_order_id text,
      paypal_capture_id text,
      paypal_subscription_id text,
      amount_cents integer NOT NULL DEFAULT 0,
      currency text NOT NULL DEFAULT 'USD',
      status text NOT NULL DEFAULT 'created',
      raw_json text,
      buyer_name text,
      buyer_email text,
      billing_address_json text,
      marketing_opt_in integer NOT NULL DEFAULT 0,
      marketing_consent_at text,
      receipt_email_status text NOT NULL DEFAULT 'pending',
      admin_email_status text NOT NULL DEFAULT 'pending',
      receipt_email_started_at text,
      admin_email_started_at text,
      receipt_email_sent_at text,
      admin_email_sent_at text,
      created_at text NOT NULL,
      updated_at text NOT NULL
    )
  `);
  await db.execute(`
    CREATE INDEX IF NOT EXISTS membership_payments_user_idx
    ON membership_payments (user_id, created_at)
  `);
  await db.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS membership_payments_order_idx
    ON membership_payments (paypal_order_id)
  `);
  const membershipColumns = [
    ["membership_subscriptions", "buyer_name", "text"],
    ["membership_subscriptions", "buyer_email", "text"],
    ["membership_subscriptions", "billing_address_json", "text"],
    ["membership_subscriptions", "marketing_opt_in", "integer NOT NULL DEFAULT 0"],
    ["membership_subscriptions", "marketing_consent_at", "text"],
    ["membership_payments", "paypal_subscription_id", "text"],
    ["membership_payments", "buyer_name", "text"],
    ["membership_payments", "buyer_email", "text"],
    ["membership_payments", "billing_address_json", "text"],
    ["membership_payments", "marketing_opt_in", "integer NOT NULL DEFAULT 0"],
    ["membership_payments", "marketing_consent_at", "text"],
    ["membership_payments", "receipt_email_status", "text NOT NULL DEFAULT 'pending'"],
    ["membership_payments", "admin_email_status", "text NOT NULL DEFAULT 'pending'"],
    ["membership_payments", "receipt_email_started_at", "text"],
    ["membership_payments", "admin_email_started_at", "text"],
    ["membership_payments", "receipt_email_sent_at", "text"],
    ["membership_payments", "admin_email_sent_at", "text"],
  ] as const;
  for (const [table, column, definition] of membershipColumns) {
    const tableInfo = await db.execute(`PRAGMA table_info(${table})`);
    const exists = tableInfo.rows.some(
      (row) => String((row as Record<string, unknown>).name) === column,
    );
    if (!exists) {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
  await db.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS membership_payments_subscription_idx
    ON membership_payments (paypal_subscription_id)
  `);
  await db.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS membership_subscriptions_order_idx
    ON membership_subscriptions (paypal_order_id)
  `);
  await db.execute("UPDATE membership_payments SET raw_json = NULL WHERE raw_json IS NOT NULL");

  // Seed plans (insert missing, refresh copy for paid plans to keep pricing in sync).
  for (const seed of PLAN_SEEDS) {
    const existing = await db.execute({
      sql: "SELECT id FROM membership_plans WHERE id = ?",
      args: [seed.id],
    });
    if (existing.rows.length === 0) {
      await db.execute({
        sql: `INSERT INTO membership_plans
          (id, name, description, price_cents, currency, billing_interval, features_json, is_active, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        args: [
          seed.id,
          seed.name,
          seed.description,
          seed.priceCents,
          seed.currency,
          seed.billingInterval,
          JSON.stringify(seed.features),
          seed.sortOrder,
          isoNow(),
          isoNow(),
        ],
      });
    }
  }

  membershipTablesReady = true;
}

export async function listPlans(): Promise<MembershipPlan[]> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const result = await db.execute(
    "SELECT * FROM membership_plans WHERE is_active = 1 ORDER BY sort_order ASC",
  );
  return result.rows.map((row) => mapPlanRow(row as Record<string, unknown>));
}

export async function getPlan(planId: string): Promise<MembershipPlan | null> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const result = await db.execute({
    sql: "SELECT * FROM membership_plans WHERE id = ?",
    args: [planId],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? mapPlanRow(row) : null;
}

export async function setPlanPaypalId(planId: string, paypalPlanId: string) {
  await ensureMembershipTables();
  const db = getMembershipClient();
  await db.execute({
    sql: "UPDATE membership_plans SET paypal_plan_id = ?, updated_at = ? WHERE id = ?",
    args: [paypalPlanId, isoNow(), planId],
  });
}

export async function getUserSubscription(userId: string): Promise<(MembershipSubscription & { plan: MembershipPlan | null }) | null> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const result = await db.execute({
    sql: `SELECT * FROM membership_subscriptions WHERE user_id = ?
          ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'pending' THEN 1 WHEN 'past_due' THEN 2 ELSE 3 END, updated_at DESC
          LIMIT 1`,
    args: [userId],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const subscription = mapSubscriptionRow(row);
  const plan = await getPlan(subscription.planId);
  return { ...subscription, plan };
}

/**
 * Whether the user's latest subscription is an ACTIVE paid plan (Pro Creator /
 * Studio Lifetime). Drives page-access unlocking: paid members get every
 * pageKey; Free users rely on manual admin grants.
 */
export async function hasActivePaidMembership(userId: string): Promise<boolean> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const result = await db.execute({
    sql: `SELECT s.status AS status, s.current_period_end AS current_period_end, p.price_cents AS price_cents
          FROM membership_subscriptions s
          LEFT JOIN membership_plans p ON p.id = s.plan_id
          WHERE s.user_id = ?
          ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'pending' THEN 1 WHEN 'past_due' THEN 2 ELSE 3 END, s.updated_at DESC
          LIMIT 1`,
    args: [userId],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row || String(row.status) !== "active") {
    return false;
  }

  // Free (or missing) plans never unlock paid access.
  if (Number(row.price_cents ?? 0) <= 0) {
    return false;
  }

  // Defensive: a lapsed period that PayPal has not yet expired/cancelled
  // should not keep unlocking pages.
  const periodEnd = (row.current_period_end as string | null) ?? null;
  if (periodEnd && new Date(periodEnd).getTime() <= Date.now()) {
    return false;
  }

  return true;
}

export async function findSubscriptionByPaypalId(paypalSubscriptionId: string): Promise<MembershipSubscription | null> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const result = await db.execute({
    sql: "SELECT * FROM membership_subscriptions WHERE paypal_subscription_id = ? LIMIT 1",
    args: [paypalSubscriptionId],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? mapSubscriptionRow(row) : null;
}

export async function findSubscriptionByOrderId(paypalOrderId: string): Promise<MembershipSubscription | null> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const result = await db.execute({
    sql: "SELECT * FROM membership_subscriptions WHERE paypal_order_id = ? LIMIT 1",
    args: [paypalOrderId],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? mapSubscriptionRow(row) : null;
}

export async function createSubscription(input: {
  userId: string;
  planId: string;
  paypalSubscriptionId?: string | null;
  paypalOrderId?: string | null;
  buyerName?: string | null;
  buyerEmail?: string | null;
  billingAddress?: MembershipBillingAddress | null;
  marketingOptIn?: boolean;
  marketingConsentAt?: string | null;
}): Promise<MembershipSubscription> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const now = isoNow();
  const subscription: MembershipSubscription = {
    id: randomUUID(),
    userId: input.userId,
    planId: input.planId,
    status: "pending",
    paypalSubscriptionId: input.paypalSubscriptionId ?? null,
    paypalOrderId: input.paypalOrderId ?? null,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    buyerName: input.buyerName ?? null,
    buyerEmail: input.buyerEmail ?? null,
    billingAddress: input.billingAddress ?? null,
    marketingOptIn: input.marketingOptIn ?? false,
    marketingConsentAt: input.marketingConsentAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db.execute({
    sql: `INSERT INTO membership_subscriptions
      (id, user_id, plan_id, status, paypal_subscription_id, paypal_order_id,
       current_period_start, current_period_end, cancel_at_period_end, buyer_name,
       buyer_email, billing_address_json, marketing_opt_in, marketing_consent_at,
       created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      subscription.id,
      subscription.userId,
      subscription.planId,
      subscription.status,
      subscription.paypalSubscriptionId,
      subscription.paypalOrderId,
      subscription.currentPeriodStart,
      subscription.currentPeriodEnd,
      0,
      subscription.buyerName,
      subscription.buyerEmail,
      subscription.billingAddress ? JSON.stringify(subscription.billingAddress) : null,
      subscription.marketingOptIn ? 1 : 0,
      subscription.marketingConsentAt,
      subscription.createdAt,
      subscription.updatedAt,
    ],
  });
  return subscription;
}

export async function updateSubscription(
  id: string,
  patch: Partial<Pick<MembershipSubscription, "status" | "paypalSubscriptionId" | "paypalOrderId" | "currentPeriodStart" | "currentPeriodEnd" | "cancelAtPeriodEnd" | "planId">>,
) {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const fields: string[] = [];
  const args: Array<string | number | null> = [];
  const columnMap: Record<string, string> = {
    status: "status",
    paypalSubscriptionId: "paypal_subscription_id",
    paypalOrderId: "paypal_order_id",
    currentPeriodStart: "current_period_start",
    currentPeriodEnd: "current_period_end",
    cancelAtPeriodEnd: "cancel_at_period_end",
    planId: "plan_id",
  };
  for (const [key, column] of Object.entries(columnMap)) {
    const value = (patch as Record<string, string | boolean | null | undefined>)[key];
    if (value !== undefined) {
      fields.push(`${column} = ?`);
      args.push(key === "cancelAtPeriodEnd" ? (value ? 1 : 0) : (value as string | null));
    }
  }
  if (fields.length === 0) return;
  fields.push("updated_at = ?");
  args.push(isoNow());
  args.push(id);
  await db.execute({
    sql: `UPDATE membership_subscriptions SET ${fields.join(", ")} WHERE id = ?`,
    args,
  });
}

export async function recordPayment(input: {
  userId: string;
  planId: string;
  subscriptionId?: string | null;
  paypalOrderId?: string | null;
  paypalCaptureId?: string | null;
  paypalSubscriptionId?: string | null;
  checkoutDetails?: MembershipCheckoutDetails;
  marketingConsentAt?: string | null;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
}): Promise<MembershipPayment> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const now = isoNow();
  const payment: MembershipPayment = {
    id: randomUUID(),
    userId: input.userId,
    subscriptionId: input.subscriptionId ?? null,
    planId: input.planId,
    paypalOrderId: input.paypalOrderId ?? null,
    paypalCaptureId: input.paypalCaptureId ?? null,
    amountCents: input.amountCents,
    currency: input.currency,
    status: input.status,
    createdAt: now,
    updatedAt: now,
  };
  await db.execute({
    sql: `INSERT INTO membership_payments
      (id, user_id, subscription_id, plan_id, paypal_order_id, paypal_capture_id,
       paypal_subscription_id, amount_cents, currency, status, buyer_name,
       buyer_email, billing_address_json, marketing_opt_in, marketing_consent_at,
       created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      payment.id,
      payment.userId,
      payment.subscriptionId,
      payment.planId,
      payment.paypalOrderId,
      payment.paypalCaptureId,
      input.paypalSubscriptionId ?? null,
      payment.amountCents,
      payment.currency,
      payment.status,
      input.checkoutDetails?.buyerName ?? null,
      input.checkoutDetails?.buyerEmail ?? null,
      input.checkoutDetails ? JSON.stringify(input.checkoutDetails.billingAddress) : null,
      input.checkoutDetails?.marketingOptIn ? 1 : 0,
      input.checkoutDetails?.marketingOptIn ? input.marketingConsentAt ?? now : null,
      payment.createdAt,
      payment.updatedAt,
    ],
  });
  return payment;
}

export async function findPaymentByOrderId(paypalOrderId: string): Promise<MembershipPurchase | null> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const result = await db.execute({
    sql: "SELECT * FROM membership_payments WHERE paypal_order_id = ? LIMIT 1",
    args: [paypalOrderId],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? mapPurchaseRow(row) : null;
}

export async function findPurchaseById(id: string): Promise<MembershipPurchase | null> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const result = await db.execute({
    sql: "SELECT * FROM membership_payments WHERE id = ? LIMIT 1",
    args: [id],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? mapPurchaseRow(row) : null;
}

export async function ensureInitialSubscriptionPayment(
  paypalSubscriptionId: string,
): Promise<MembershipPurchase | null> {
  await ensureMembershipTables();
  const subscription = await findSubscriptionByPaypalId(paypalSubscriptionId);
  if (!subscription) return null;
  const plan = await getPlan(subscription.planId);
  if (!plan) throw new Error("Membership plan for the subscription was not found");
  const db = getMembershipClient();
  const now = isoNow();
  await db.execute({
    sql: `INSERT OR IGNORE INTO membership_payments
      (id, user_id, subscription_id, plan_id, paypal_subscription_id, amount_cents,
       currency, status, buyer_name, buyer_email, billing_address_json, marketing_opt_in,
       marketing_consent_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'captured', ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      randomUUID(),
      subscription.userId,
      subscription.id,
      subscription.planId,
      paypalSubscriptionId,
      plan.priceCents,
      plan.currency,
      subscription.buyerName,
      subscription.buyerEmail,
      subscription.billingAddress ? JSON.stringify(subscription.billingAddress) : null,
      subscription.marketingOptIn ? 1 : 0,
      subscription.marketingConsentAt,
      now,
      now,
    ],
  });
  const result = await db.execute({
    sql: "SELECT * FROM membership_payments WHERE paypal_subscription_id = ? LIMIT 1",
    args: [paypalSubscriptionId],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? mapPurchaseRow(row) : null;
}

export async function claimPurchaseEmail(
  purchaseId: string,
  recipient: "receipt" | "admin",
): Promise<boolean> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const statusColumn = recipient === "receipt" ? "receipt_email_status" : "admin_email_status";
  const startedColumn = recipient === "receipt" ? "receipt_email_started_at" : "admin_email_started_at";
  const now = isoNow();
  const result = await db.execute({
    sql: `UPDATE membership_payments
      SET ${statusColumn} = 'sending', ${startedColumn} = ?, updated_at = ?
      WHERE id = ? AND ${statusColumn} = 'pending'`,
    args: [now, now, purchaseId],
  });
  return result.rowsAffected > 0;
}

export async function finishPurchaseEmail(
  purchaseId: string,
  recipient: "receipt" | "admin",
  status: "sent" | "failed",
): Promise<void> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const statusColumn = recipient === "receipt" ? "receipt_email_status" : "admin_email_status";
  const sentColumn = recipient === "receipt" ? "receipt_email_sent_at" : "admin_email_sent_at";
  const now = isoNow();
  await db.execute({
    sql: `UPDATE membership_payments SET ${statusColumn} = ?, ${sentColumn} = ?, updated_at = ? WHERE id = ?`,
    args: [status, status === "sent" ? now : null, now, purchaseId],
  });
}

export async function updatePaymentByOrderId(
  paypalOrderId: string,
  patch: Partial<Pick<MembershipPayment, "status" | "paypalCaptureId" | "subscriptionId">>,
) {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const fields: string[] = [];
  const args: Array<string | number | null> = [];
  if (patch.status !== undefined) {
    fields.push("status = ?");
    args.push(patch.status);
  }
  if (patch.paypalCaptureId !== undefined) {
    fields.push("paypal_capture_id = ?");
    args.push(patch.paypalCaptureId);
  }
  if (patch.subscriptionId !== undefined) {
    fields.push("subscription_id = ?");
    args.push(patch.subscriptionId);
  }
  if (fields.length === 0) return;
  fields.push("updated_at = ?");
  args.push(isoNow());
  args.push(paypalOrderId);
  await db.execute({
    sql: `UPDATE membership_payments SET ${fields.join(", ")} WHERE paypal_order_id = ?`,
    args,
  });
}

export async function listUserPayments(userId: string, limit = 20): Promise<MembershipPayment[]> {
  await ensureMembershipTables();
  const db = getMembershipClient();
  const result = await db.execute({
    sql: "SELECT * FROM membership_payments WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    args: [userId, limit],
  });
  return result.rows.map((row) => mapPaymentRow(row as Record<string, unknown>));
}
