"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BadgeCheck, Crown, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { toast } from "sonner";

import { useI18n } from "@/components/language-provider";
import { GlassSurface } from "@/components/ui/glass-surface";
import type {
  MembershipCheckoutDetails,
  MembershipPayment,
  MembershipPlan,
  MembershipSubscription,
} from "@/lib/membership";
import {
  cancelSubscription,
  capturePaypalOrder,
  confirmPaypalSubscription,
  createPaypalOrder,
  createPaypalSubscription,
  fetchPaypalConfig,
  fetchPlans,
  fetchSubscriptionState,
  formatPrice,
  selectFreePlan,
} from "@/lib/membership-client";

declare global {
  interface Window {
    paypal?: {
      Buttons: (options: Record<string, unknown>) => { render: (target: HTMLElement) => void };
    };
  }
}

function loadPaypalSdk(clientId: string, currency: string): Promise<void> {
  const existing = document.querySelector<HTMLScriptElement>('script[data-paypal-sdk="1"]');
  if (existing) {
    if (window.paypal) return Promise.resolve();
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("PayPal SDK failed to load")), { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.dataset.paypalSdk = "1";
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=${encodeURIComponent(currency)}&intent=capture`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("PayPal SDK failed to load"));
    document.body.appendChild(script);
  });
}

export function MembershipClient({
  isAuthenticated,
  initialBuyerName,
  initialBuyerEmail,
}: {
  isAuthenticated: boolean;
  initialBuyerName: string;
  initialBuyerEmail: string;
}) {
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [subscription, setSubscription] = useState<(MembershipSubscription & { plan: MembershipPlan | null }) | null>(null);
  const [payments, setPayments] = useState<MembershipPayment[]>([]);
  const [config, setConfig] = useState<{ clientId: string | null; mode: string; currency: string; configured: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [payingPlanId, setPayingPlanId] = useState<string | null>(null);
  const [checkoutPlanId, setCheckoutPlanId] = useState<string | null>(null);
  const [checkoutDetails, setCheckoutDetails] = useState<MembershipCheckoutDetails>({
    buyerName: initialBuyerName,
    buyerEmail: initialBuyerEmail,
    billingAddress: {
      line1: "",
      line2: null,
      city: "",
      region: "",
      postalCode: "",
      country: "",
    },
    marketingOptIn: false,
  });
  const [sdkReady, setSdkReady] = useState(false);
  const paypalButtonsRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    const [plansRes, configRes, stateRes] = await Promise.all([
      fetchPlans(),
      fetchPaypalConfig(),
      isAuthenticated ? fetchSubscriptionState() : Promise.resolve(null),
    ]);
    setPlans(plansRes.plans);
    setSubscription(stateRes?.subscription ?? null);
    setPayments(stateRes?.payments ?? []);
    setConfig(configRes);
    return { stateRes, configRes };
  }, [isAuthenticated]);

  useEffect(() => {
    // Initial membership state load (same pattern as production-studio catalog load).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
      .then(async ({ stateRes }) => {
        if (!stateRes) return;
        // Returning from PayPal subscription approval — confirm against PayPal.
        if (searchParams.get("approved") === "1" && stateRes.subscription?.paypalSubscriptionId) {
          try {
            const confirmation = await confirmPaypalSubscription(stateRes.subscription.paypalSubscriptionId);
            if (
              confirmation.emailDelivery &&
              (!confirmation.emailDelivery.receiptSent || !confirmation.emailDelivery.adminSent)
            ) {
              toast.error(t("membership.emailDeliveryFailed"));
            }
            const updated = await fetchSubscriptionState();
            setSubscription(updated.subscription);
            setPayments(updated.payments);
            toast.success("Subscription confirmed");
          } catch (error) {
            toast.error((error as Error).message);
          }
        }
        if (searchParams.get("cancelled") === "1") {
          toast.message("PayPal checkout was cancelled");
        }
      })
      .catch((error) => toast.error((error as Error).message))
      .finally(() => setLoading(false));
  }, [refresh, searchParams, t]);

  // Render PayPal one-time buttons for the selected plan.
  useEffect(() => {
    if (!payingPlanId || !config?.clientId || !paypalButtonsRef.current || !window.paypal) return;
    const planId = payingPlanId;
    paypalButtonsRef.current.innerHTML = "";
    try {
      window.paypal
        .Buttons({
          style: { layout: "vertical", color: "gold", shape: "pill", label: "paypal" },
          createOrder: async () => {
            const { orderId } = await createPaypalOrder(planId, checkoutDetails);
            return orderId;
          },
          onApprove: async (data: unknown) => {
            const orderId = String((data as { orderID?: string }).orderID ?? "");
            setBusyPlan(planId);
            try {
              const result = await capturePaypalOrder(orderId);
              toast.success("Payment captured — membership active");
              if (!result.emailDelivery?.receiptSent || !result.emailDelivery?.adminSent) {
                toast.error(t("membership.emailDeliveryFailed"));
              }
              const updated = await fetchSubscriptionState();
              setSubscription(updated.subscription);
              setPayments(updated.payments);
              setPayingPlanId(null);
            } catch (error) {
              toast.error((error as Error).message);
            } finally {
              setBusyPlan(null);
            }
          },
          onError: (error: unknown) => {
            toast.error(error instanceof Error ? error.message : "PayPal checkout failed");
          },
          onCancel: () => toast.message("PayPal checkout was cancelled"),
        })
        .render(paypalButtonsRef.current);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }, [payingPlanId, config, sdkReady, checkoutDetails, t]);

  async function handlePlanAction(plan: MembershipPlan) {
    if (!isAuthenticated) {
      window.location.assign("/login?next=%2Fmembership");
      return;
    }

    if (plan.priceCents === 0) {
      setBusyPlan(plan.id);
      try {
        await selectFreePlan(plan.id);
        toast.success(`You're on the ${plan.name} plan`);
        const updated = await fetchSubscriptionState();
        setSubscription(updated.subscription);
      } catch (error) {
        toast.error((error as Error).message);
      } finally {
        setBusyPlan(null);
      }
      return;
    }
    setCheckoutPlanId(plan.id);
  }

  async function beginCheckout() {
    const plan = plans.find((item) => item.id === checkoutPlanId);
    if (!plan) return;
    if (!config?.configured) {
      toast.error("PayPal is not configured yet (see PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET)");
      return;
    }
    if (plan.billingInterval === "monthly") {
      setBusyPlan(plan.id);
      try {
        const { approveUrl } = await createPaypalSubscription(plan.id, checkoutDetails);
        if (!approveUrl) throw new Error("PayPal did not return an approval link");
        window.location.assign(approveUrl);
      } catch (error) {
        toast.error((error as Error).message);
        setBusyPlan(null);
      }
      return;
    }
    // One-time plan → inline PayPal buttons.
    try {
      await loadPaypalSdk(config.clientId!, config.currency);
      setSdkReady(true);
      setPayingPlanId(plan.id);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  function updateCheckoutAddress(field: keyof MembershipCheckoutDetails["billingAddress"], value: string) {
    setCheckoutDetails((current) => ({
      ...current,
      billingAddress: { ...current.billingAddress, [field]: value },
    }));
  }

  async function handleCancel() {
    if (!confirm("Cancel your membership? Paid access stays until the change takes effect.")) return;
    try {
      await cancelSubscription();
      toast.success("Membership cancelled");
      const updated = await fetchSubscriptionState();
      setSubscription(updated.subscription);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  if (loading) {
    return (
      <GlassSurface className="panel flex min-h-[280px] items-center justify-center rounded-[1.75rem]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--color-brass)]" />
      </GlassSurface>
    );
  }

  const activePlanId = subscription?.status === "active" ? subscription.planId : null;

  return (
    <div className="space-y-5">
      {isAuthenticated ? (
      <GlassSurface className="panel glass-shine flex flex-wrap items-center justify-between gap-3 rounded-[1.75rem] p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--color-brass)] text-black">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <div className="eyebrow text-[0.62rem]">{t("membership.currentMembership")}</div>
            <div className="text-lg font-black">
              {subscription?.plan?.name ?? t("membership.noMembership")}
              {subscription ? (
                <span
                  className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-widest ${
                    subscription.status === "active"
                      ? "bg-[var(--color-success-surface)] text-[var(--color-mint)]"
                      : "bg-white/5 text-[var(--color-sand-2)]"
                  }`}
                >
                  {subscription.status.replace("_", " ")}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-[var(--color-sand-2)]">
              {config ? `PayPal ${config.mode} mode · ${config.currency}` : ""}
              {!config?.configured ? " · PayPal not configured yet" : ""}
            </p>
          </div>
        </div>
        {subscription?.status === "active" && subscription.planId !== "free" ? (
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="glass-pill flex items-center gap-1.5 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-red-400 hover:border-red-500/40"
          >
            <XCircle className="h-3.5 w-3.5" /> {t("membership.cancel")}
          </button>
        ) : null}
      </GlassSurface>
      ) : null}

      {checkoutPlanId ? (
        <GlassSurface className="panel glass-shine rounded-[1.75rem] p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="eyebrow">{t("membership.billingDetails")}</div>
              <p className="mt-1 text-xs text-[var(--color-sand-2)]">{t("membership.billingDisclosure")}</p>
            </div>
            <button type="button" onClick={() => setCheckoutPlanId(null)} className="text-xs text-[var(--color-sand-2)] hover:text-white">
              {t("common.cancel")}
            </button>
          </div>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void beginCheckout();
            }}
          >
            <label className="text-xs font-semibold">
              {t("membership.buyerName")}
              <input
                autoComplete="name"
                required
                maxLength={120}
                value={checkoutDetails.buyerName}
                onChange={(event) => setCheckoutDetails((current) => ({ ...current, buyerName: event.target.value }))}
                className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2"
              />
            </label>
            <label className="text-xs font-semibold">
              {t("membership.buyerEmail")}
              <input
                autoComplete="email"
                type="email"
                required
                maxLength={254}
                value={checkoutDetails.buyerEmail}
                onChange={(event) => setCheckoutDetails((current) => ({ ...current, buyerEmail: event.target.value }))}
                className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2"
              />
            </label>
            <label className="text-xs font-semibold sm:col-span-2">
              {t("membership.addressLine1")}
              <input
                autoComplete="address-line1"
                required
                maxLength={150}
                value={checkoutDetails.billingAddress.line1}
                onChange={(event) => updateCheckoutAddress("line1", event.target.value)}
                className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2"
              />
            </label>
            <label className="text-xs font-semibold sm:col-span-2">
              {t("membership.addressLine2")}
              <input
                autoComplete="address-line2"
                maxLength={150}
                value={checkoutDetails.billingAddress.line2 ?? ""}
                onChange={(event) => updateCheckoutAddress("line2", event.target.value)}
                className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2"
              />
            </label>
            <label className="text-xs font-semibold">
              {t("membership.city")}
              <input autoComplete="address-level2" required maxLength={100} value={checkoutDetails.billingAddress.city} onChange={(event) => updateCheckoutAddress("city", event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2" />
            </label>
            <label className="text-xs font-semibold">
              {t("membership.region")}
              <input autoComplete="address-level1" required maxLength={100} value={checkoutDetails.billingAddress.region} onChange={(event) => updateCheckoutAddress("region", event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2" />
            </label>
            <label className="text-xs font-semibold">
              {t("membership.postalCode")}
              <input autoComplete="postal-code" required maxLength={30} value={checkoutDetails.billingAddress.postalCode} onChange={(event) => updateCheckoutAddress("postalCode", event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2" />
            </label>
            <label className="text-xs font-semibold">
              {t("membership.countryCode")}
              <input autoComplete="country" required minLength={2} maxLength={2} pattern="[A-Za-z]{2}" value={checkoutDetails.billingAddress.country} onChange={(event) => updateCheckoutAddress("country", event.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 uppercase" />
            </label>
            <label className="flex items-start gap-2 text-xs text-[var(--color-sand-2)] sm:col-span-2">
              <input
                type="checkbox"
                checked={checkoutDetails.marketingOptIn}
                onChange={(event) => setCheckoutDetails((current) => ({ ...current, marketingOptIn: event.target.checked }))}
                className="mt-0.5 accent-[var(--color-brass)]"
              />
              <span>{t("membership.marketingConsent")}</span>
            </label>
            <button
              type="submit"
              disabled={busyPlan === checkoutPlanId}
              className="rounded-xl bg-[var(--color-brass)] px-4 py-2.5 text-xs font-black uppercase tracking-widest text-black transition hover:brightness-110 disabled:opacity-40 sm:col-span-2"
            >
              {busyPlan === checkoutPlanId ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : t("membership.continueToPayment")}
            </button>
          </form>
        </GlassSurface>
      ) : null}

      {/* Plans */}
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = activePlanId === plan.id;
          const busy = busyPlan === plan.id;
          return (
            <GlassSurface
              key={plan.id}
              className={`panel glass-shine flex flex-col rounded-[1.75rem] p-5 ${
                isCurrent ? "border-[var(--color-brass)]" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black">{plan.name}</h3>
                {isCurrent ? (
                  <span className="flex items-center gap-1 rounded-full bg-[var(--color-brass)]/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-[var(--color-brass)]">
                    <BadgeCheck className="h-3.5 w-3.5" /> {t("membership.currentPlan")}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 min-h-10 text-xs text-[var(--color-sand-2)]">{plan.description}</p>
              <div className="mt-2 flex items-baseline gap-1">
                <span className="text-3xl font-black">{formatPrice(plan.priceCents, plan.currency)}</span>
                <span className="text-xs font-bold text-[var(--color-sand-2)]">
                  {plan.billingInterval === "monthly" ? t("membership.perMonth") : plan.priceCents === 0 ? t("membership.forever") : t("membership.oneTime")}
                </span>
              </div>
              <ul className="mt-3 flex-1 space-y-1.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-1.5 text-xs">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-mint)]" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={busy || isCurrent}
                onClick={() => void handlePlanAction(plan)}
                className="mt-4 w-full rounded-xl bg-[var(--color-brass)] px-4 py-2.5 text-xs font-black uppercase tracking-widest text-black transition hover:brightness-110 disabled:opacity-40"
              >
                {busy ? (
                  <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                ) : isCurrent ? (
                  t("membership.currentPlan")
                ) : !isAuthenticated ? (
                  t("membership.signInToSelect")
                ) : plan.priceCents === 0 ? (
                  t("membership.chooseFree")
                ) : plan.billingInterval === "monthly" ? (
                  t("membership.subscribeWithPaypal")
                ) : (
                  t("membership.payWithPaypal")
                )}
              </button>
              {payingPlanId === plan.id ? (
                <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
                  <div ref={paypalButtonsRef} />
                  <button
                    type="button"
                    onClick={() => setPayingPlanId(null)}
                    className="mt-2 w-full text-center text-[11px] font-bold text-[var(--color-sand-2)] hover:text-white"
                  >
                    {t("membership.cancelCheckout")}
                  </button>
                </div>
              ) : null}
            </GlassSurface>
          );
        })}
      </div>

      {isAuthenticated ? (
      <GlassSurface className="panel glass-shine rounded-[1.75rem] p-5">
        <div className="eyebrow mb-3">{t("membership.paymentHistory")}</div>
        {payments.length === 0 ? (
          <p className="text-xs text-[var(--color-sand-2)]">{t("membership.noPayments")}</p>
        ) : (
          <div className="space-y-2">
            {payments.map((payment) => (
              <div
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-black/15 px-3 py-2 text-xs"
              >
                <span className="font-bold">{formatPrice(payment.amountCents, payment.currency)}</span>
                <span className="text-[var(--color-sand-2)]">{payment.planId}</span>
                <span className="uppercase tracking-widest text-[10px] font-black text-[var(--color-sand-2)]">
                  {payment.status}
                </span>
                <span className="font-mono text-[10px] text-[var(--color-sand-2)]">
                  {new Date(payment.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[var(--color-sand-2)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-mint)]" />
          {t("membership.securedNote")}
        </p>
      </GlassSurface>
      ) : null}
    </div>
  );
}
