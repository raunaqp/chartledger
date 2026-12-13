import { envReport } from "@/lib/env";
import { storedStripeConfig } from "@/lib/stripe-setup";
import { STRIPE_API_VERSION, dashboardUrl } from "@/lib/stripe";
import { OUTCOME_LIST, CUSTOMER_NAME } from "@/lib/pricing";
import { query } from "@/lib/db";
import {
  Card,
  CardHeader,
  Mono,
  SectionTitle,
  Table,
  Td,
  Th,
  Badge,
  Empty,
} from "@/components/ui/primitives";
import { ActionButton } from "@/components/actions";
import { dateTime } from "@/lib/format";
import { ExternalLink, Zap, Database } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function SettingsPage(props: PageProps<"/settings">) {
  const sp = await props.searchParams;
  const adminMode = (Array.isArray(sp.admin) ? sp.admin[0] : sp.admin) === "1";
  const env = envReport();
  let cfg = null;
  let events: { id: string; type: string; received_at: string; handled: boolean; note: string | null }[] = [];
  let dbError: string | null = null;

  if (env.databaseUrlPresent) {
    try {
      cfg = await storedStripeConfig();
      events = await query(
        "select id, type, received_at, handled, note from stripe_events order by received_at desc limit 10",
      );
    } catch (err) {
      dbError = err instanceof Error ? err.message : "Database unreachable";
    }
  }

  const provisioned = Boolean(cfg?.customerId && cfg?.subscriptionId);

  return (
    <div className="space-y-6">
      <SectionTitle sub="Connected services and the Stripe objects provisioned for this deployment.">
        Stripe Integration
      </SectionTitle>

      <Card>
        <CardHeader title="Environment" subtitle="Server-side configuration." />
        <Table>
          <thead>
            <tr>
              <Th>Setting</Th>
              <Th>Status</Th>
              <Th>Detail</Th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <Td><Mono>STRIPE_SECRET_KEY</Mono></Td>
              <Td>
                {env.stripeKeyMode === "test" ? (
                  <Badge tone="green">Test key present</Badge>
                ) : env.stripeKeyMode === "live" ? (
                  <Badge tone="red">LIVE key — replace with a test key</Badge>
                ) : env.stripeKeyMode === "unknown" ? (
                  <Badge tone="amber">Unrecognised key prefix</Badge>
                ) : (
                  <Badge tone="red">Missing</Badge>
                )}
              </Td>
              <Td className="text-[12.5px] text-navy-500">
                Stripe API version <Mono>{STRIPE_API_VERSION}</Mono>
              </Td>
            </tr>
            <tr>
              <Td><Mono>STRIPE_WEBHOOK_SECRET</Mono></Td>
              <Td>
                {env.webhookSecretPresent ? (
                  <Badge tone="green">Present</Badge>
                ) : (
                  <Badge tone="amber">Not set — webhooks will be rejected</Badge>
                )}
              </Td>
              <Td className="text-[12.5px] text-navy-500">
                Endpoint <Mono>/api/webhooks/stripe</Mono>, signature verified on every request
              </Td>
            </tr>
            <tr>
              <Td><Mono>DATABASE_URL</Mono></Td>
              <Td>
                {dbError ? (
                  <Badge tone="red">Error</Badge>
                ) : env.databaseUrlPresent ? (
                  <Badge tone="green">Connected</Badge>
                ) : (
                  <Badge tone="red">Missing</Badge>
                )}
              </Td>
              <Td className="text-[12.5px] text-navy-500">
                {dbError ?? "Postgres chart ledger"}
              </Td>
            </tr>
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardHeader
          title="Stripe Billing objects"
          subtitle="Re-running provisioning reuses these objects rather than creating duplicates."
          action={
            <ActionButton
              endpoint="/api/stripe/setup"
              label={provisioned ? "Re-verify Stripe setup" : "Provision Stripe Billing"}
              pendingLabel="Talking to Stripe…"
              variant="primary"
              icon={<Zap className="size-3.5" />}
            />
          }
        />
        {!cfg ? (
          <Empty>Configure the database to see provisioned Stripe objects.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Object</Th>
                <Th>Stripe ID</Th>
                <Th>Purpose</Th>
              </tr>
            </thead>
            <tbody>
              <ObjectRow
                label="Customer"
                id={cfg.customerId}
                path="customers"
                purpose={`${CUSTOMER_NAME} — US healthcare billing company, billed in USD`}
              />
              <ObjectRow
                label="Product"
                id={cfg.productId}
                path="products"
                purpose="Outcome-based medical coding delivery"
              />
              <ObjectRow
                label="Subscription"
                id={cfg.subscriptionId}
                path="subscriptions"
                purpose="Active monthly subscription carrying all three metered prices"
              />
              {OUTCOME_LIST.map((spec) => (
                <ObjectRow
                  key={`m-${spec.key}`}
                  label={`Billing meter · ${spec.label}`}
                  id={cfg.meters[spec.key]}
                  path="billing/meters"
                  purpose={
                    <>
                      Counts <Mono>{spec.eventName}</Mono> events, mapped to the
                      customer by <Mono>stripe_customer_id</Mono>
                    </>
                  }
                />
              ))}
              {OUTCOME_LIST.map((spec) => (
                <ObjectRow
                  key={`p-${spec.key}`}
                  label={`Metered price · ${spec.label}`}
                  id={cfg.prices[spec.key]}
                  path="prices"
                  purpose={`$${(spec.unitAmountCents / 100).toFixed(2)} per chart, monthly, usage_type=metered`}
                />
              ))}
            </tbody>
          </Table>
        )}
        {cfg?.configuredAt ? (
          <p className="px-5 py-3 text-[11px] text-navy-400">
            Last verified {dateTime(cfg.configuredAt)}
          </p>
        ) : null}
      </Card>

      <Card>
        <CardHeader
          title="Webhook events"
          subtitle="Recent events from Stripe. Replayed events are ignored."
        />
        {events.length === 0 ? (
          <Empty>
            No webhook events received yet. Point a Stripe webhook endpoint at{" "}
            <Mono>/api/webhooks/stripe</Mono> and set{" "}
            <Mono>STRIPE_WEBHOOK_SECRET</Mono>.
          </Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Event ID</Th>
                <Th>Type</Th>
                <Th>Received</Th>
                <Th>Handling</Th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <Td><Mono>{e.id}</Mono></Td>
                  <Td><Badge tone="blue">{e.type}</Badge></Td>
                  <Td className="text-[12.5px]">{dateTime(e.received_at)}</Td>
                  <Td className="text-[12.5px] text-navy-500">
                    {e.handled ? (e.note ?? "handled") : "received"}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <div className="border-t border-navy-100 px-5 py-4 text-[12.5px] leading-relaxed text-navy-600">
          <p className="font-semibold text-navy-900">Handled events</p>
          <p className="mt-1">
            <Mono>invoice.finalized</Mono> · <Mono>invoice.paid</Mono> ·{" "}
            <Mono>invoice.payment_failed</Mono> · <Mono>credit_note.created</Mono> ·{" "}
            <Mono>checkout.session.completed</Mono>
          </p>
          <p className="mt-3 font-semibold text-navy-900">Local forwarding</p>
          <p className="mt-1">
            <Mono>
              stripe listen --forward-to localhost:3000/api/webhooks/stripe
            </Mono>
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Demonstration data"
          subtitle="Reseeding rebuilds the chart ledger from scratch. Stripe objects are not affected."
          action={
            adminMode ? (
              <ActionButton
                endpoint="/api/demo/seed"
                payload={{ force: true }}
                label="Reset &amp; reseed ledger"
                pendingLabel="Reseeding…"
                variant="danger"
                icon={<Database className="size-3.5" />}
                confirm="This permanently deletes every chart, audit and invoice record in the ledger and rebuilds the demonstration workload. This cannot be undone. Continue?"
              />
            ) : (
              <Badge tone="slate">Locked</Badge>
            )
          }
        />
        <div className="px-5 py-4 text-[12.5px] leading-relaxed text-navy-600">
          Seeded charts are marked{" "}
          <Badge tone="slate">Seeded demo data</Badge>, carry no Stripe object ids
          and are never presented as Stripe transactions. Charts processed after
          seeding generate real test-mode meter events, invoices and credit notes.
          {!adminMode ? (
            <p className="mt-3 text-[12px] text-navy-400">
              The reset control is disabled so the demonstration ledger cannot be
              erased by accident. Append <Mono>?admin=1</Mono> to this page&rsquo;s
              URL to enable it.
            </p>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

function ObjectRow({
  label,
  id,
  path,
  purpose,
}: {
  label: string;
  id: string | null;
  path: string;
  purpose: React.ReactNode;
}) {
  return (
    <tr>
      <Td className="whitespace-nowrap">{label}</Td>
      <Td>
        {id ? (
          <a
            href={dashboardUrl(`${path}/${id}`)}
            target="_blank"
            rel="noreferrer"
            className="mono inline-flex items-center gap-1 text-[12px] text-accent-700 hover:underline"
          >
            {id} <ExternalLink className="size-3" />
          </a>
        ) : (
          <Badge tone="amber">Not provisioned</Badge>
        )}
      </Td>
      <Td className="text-[12.5px] text-navy-500">{purpose}</Td>
    </tr>
  );
}
