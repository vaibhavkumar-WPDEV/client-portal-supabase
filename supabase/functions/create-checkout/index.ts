// Creates a Stripe Checkout session for one open invoice.
// The invoice is read with the signed-in user's own token, so row level security
// guarantees a client can only pay invoices that belong to their organisation.
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { apiVersion: "2024-06-20" });
const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });

  const { invoice_id, return_url } = await req.json().catch(() => ({}));
  if (!invoice_id || !return_url) return json({ error: "invoice_id and return_url are required" }, 400);

  const { data: invoice, error } = await userClient
    .from("invoices")
    .select("id, number, amount_cents, currency, status")
    .eq("id", invoice_id)
    .maybeSingle();

  if (error) return json({ error: error.message }, 500);
  if (!invoice) return json({ error: "Invoice not found" }, 404);
  if (invoice.status !== "open") return json({ error: "This invoice is not open" }, 409);

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{
      quantity: 1,
      price_data: {
        currency: invoice.currency,
        unit_amount: invoice.amount_cents,
        product_data: { name: `Invoice ${invoice.number}` },
      },
    }],
    metadata: { invoice_id: invoice.id },
    success_url: `${return_url}?paid=${invoice.id}`,
    cancel_url: return_url,
  });

  return json({ url: session.url });
});
