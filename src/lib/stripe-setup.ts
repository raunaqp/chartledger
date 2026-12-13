import type Stripe from "stripe";
import { stripe } from "./stripe";
import { getConfigMap, setConfig, logActivity } from "./db";
import {
  CUSTOMER_EMAIL,
  CUSTOMER_NAME,
  OUTCOME_LIST,
  PRODUCT_NAME,
  SUBSCRIPTION_NICKNAME,
} from "./pricing";

export interface SetupResult {
  customerId: string;
  productId: string;
  subscriptionId: string;
  meters: Record<string, string>;
  prices: Record<string, string>;
  created: string[];
  reused: string[];
}

async function retrieveOrNull<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

/**
 * Provisions the full Stripe Billing stack for ChartLedger, idempotently.
 *
 * Safe to call repeatedly: every object is looked up by its stored id first,
 * then by a deterministic natural key (meter event_name, product metadata),
 * and only created when genuinely absent.
 */
export async function ensureStripeSetup(): Promise<SetupResult> {
  const s = stripe();
  const cfg = await getConfigMap();
  const created: string[] = [];
  const reused: string[] = [];

  /* ----------------------------------------------------------- customer */
  let customer: Stripe.Customer | null = null;
  if (cfg.customer_id) {
    const found = await retrieveOrNull(() => s.customers.retrieve(cfg.customer_id));
    if (found && !found.deleted) {
      customer = found as Stripe.Customer;
      reused.push(`customer ${customer.id}`);
    }
  }
  if (!customer) {
    customer = await s.customers.create(
      {
        name: CUSTOMER_NAME,
        email: CUSTOMER_EMAIL,
        description:
          "US healthcare billing company purchasing outcome-based medical coding from India-based vendors.",
        metadata: {
          chartledger: "true",
          buyer_type: "us_healthcare_billing_company",
          delivery_region: "IN",
          billing_region: "US",
        },
        address: {
          line1: "1200 Market Street, Suite 410",
          city: "Philadelphia",
          state: "PA",
          postal_code: "19107",
          country: "US",
        },
      },
      { idempotencyKey: "chartledger_customer_acme_us_billing_v1" },
    );
    created.push(`customer ${customer.id}`);
    await setConfig("customer_id", customer.id);
  }

  /* ---------------------------------------- default test payment method */
  if (!customer.invoice_settings?.default_payment_method) {
    try {
      const pm = await s.paymentMethods.attach("pm_card_visa", {
        customer: customer.id,
      });
      customer = await s.customers.update(customer.id, {
        invoice_settings: { default_payment_method: pm.id },
      });
      created.push(`default payment method ${pm.id}`);
    } catch {
      // Not fatal — invoices can still be finalized and inspected without it.
    }
  }

  /* ------------------------------------------------------------ product */
  let productId = cfg.product_id ?? "";
  if (productId) {
    const found = await retrieveOrNull(() => s.products.retrieve(productId));
    if (!found || found.deleted || found.active === false) productId = "";
    else reused.push(`product ${productId}`);
  }
  if (!productId) {
    const product = await s.products.create(
      {
        name: PRODUCT_NAME,
        description:
          "Per-chart medical coding delivery, priced by coding outcome.",
        metadata: { chartledger: "true" },
      },
      { idempotencyKey: "chartledger_product_v1" },
    );
    productId = product.id;
    created.push(`product ${productId}`);
    await setConfig("product_id", productId);
  }

  /* -------------------------------------------------- meters and prices */
  const meters: Record<string, string> = {};
  const prices: Record<string, string> = {};

  // One list call instead of N lookups; meters are matched on event_name,
  // which is the natural key Stripe enforces for meter events.
  const existingMeters = await s.billing.meters.list({ limit: 100 });

  for (const spec of OUTCOME_LIST) {
    let meterId = cfg[spec.meterConfigKey] ?? "";
    if (meterId) {
      const found = await retrieveOrNull(() => s.billing.meters.retrieve(meterId));
      if (!found || found.status !== "active") meterId = "";
    }
    if (!meterId) {
      const match = existingMeters.data.find(
        (m) => m.event_name === spec.eventName && m.status === "active",
      );
      if (match) meterId = match.id;
    }
    if (!meterId) {
      const meter = await s.billing.meters.create(
        {
          display_name: `ChartLedger · ${spec.label} charts`,
          event_name: spec.eventName,
          default_aggregation: { formula: "count" },
          customer_mapping: {
            type: "by_id",
            event_payload_key: "stripe_customer_id",
          },
          value_settings: { event_payload_key: "value" },
        },
        { idempotencyKey: `chartledger_meter_${spec.key}_v1` },
      );
      meterId = meter.id;
      created.push(`meter ${spec.label} (${meterId})`);
    } else {
      reused.push(`meter ${spec.label} (${meterId})`);
    }
    meters[spec.key] = meterId;
    await setConfig(spec.meterConfigKey, meterId);

    /* ------------------------------------------------------------ price */
    let priceId = cfg[spec.priceConfigKey] ?? "";
    if (priceId) {
      const found = await retrieveOrNull(() => s.prices.retrieve(priceId));
      if (
        !found ||
        !found.active ||
        found.recurring?.meter !== meterId ||
        found.unit_amount !== spec.unitAmountCents
      ) {
        priceId = "";
      } else {
        reused.push(`price ${spec.label} (${priceId})`);
      }
    }
    if (!priceId) {
      const price = await s.prices.create(
        {
          currency: "usd",
          unit_amount: spec.unitAmountCents,
          product: productId,
          nickname: `${spec.label} — $${(spec.unitAmountCents / 100).toFixed(2)} per chart`,
          recurring: {
            interval: "month",
            usage_type: "metered",
            meter: meterId,
          },
          metadata: { chartledger_outcome: spec.key },
        },
        { idempotencyKey: `chartledger_price_${spec.key}_${meterId}` },
      );
      priceId = price.id;
      created.push(`price ${spec.label} (${priceId})`);
    }
    prices[spec.key] = priceId;
    await setConfig(spec.priceConfigKey, priceId);
  }

  /* ------------------------------------------------------- subscription */
  let subscriptionId = cfg.subscription_id ?? "";
  if (subscriptionId) {
    const found = await retrieveOrNull(() =>
      s.subscriptions.retrieve(subscriptionId),
    );
    const live = found && ["active", "trialing", "past_due"].includes(found.status);
    const priceSet = new Set(Object.values(prices));
    const itemsMatch =
      found && found.items.data.every((i) => i.price && priceSet.has(i.price.id)) &&
      found.items.data.length === priceSet.size;
    if (!live || !itemsMatch) subscriptionId = "";
    else reused.push(`subscription ${subscriptionId}`);
  }
  if (!subscriptionId) {
    const subscription = await s.subscriptions.create(
      {
        customer: customer.id,
        items: OUTCOME_LIST.map((spec) => ({ price: prices[spec.key] })),
        collection_method: "charge_automatically",
        description: SUBSCRIPTION_NICKNAME,
        metadata: { chartledger: "true" },
      },
      { idempotencyKey: `chartledger_subscription_${Object.values(prices).join("_")}` },
    );
    subscriptionId = subscription.id;
    created.push(`subscription ${subscriptionId}`);
  }
  await setConfig("subscription_id", subscriptionId);
  await setConfig("configured_at", new Date().toISOString());

  if (created.length) {
    await logActivity(
      "stripe_setup",
      `Stripe Billing provisioned: ${created.join(", ")}`,
      subscriptionId,
    );
  }

  return {
    customerId: customer.id,
    productId,
    subscriptionId,
    meters,
    prices,
    created,
    reused,
  };
}

/** Reads the provisioned ids without calling Stripe. */
export async function storedStripeConfig() {
  const cfg = await getConfigMap();
  return {
    customerId: cfg.customer_id ?? null,
    productId: cfg.product_id ?? null,
    subscriptionId: cfg.subscription_id ?? null,
    configuredAt: cfg.configured_at ?? null,
    meters: Object.fromEntries(
      OUTCOME_LIST.map((s) => [s.key, cfg[s.meterConfigKey] ?? null]),
    ) as Record<string, string | null>,
    prices: Object.fromEntries(
      OUTCOME_LIST.map((s) => [s.key, cfg[s.priceConfigKey] ?? null]),
    ) as Record<string, string | null>,
  };
}
