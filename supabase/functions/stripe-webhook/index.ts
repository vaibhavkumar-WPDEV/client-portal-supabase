// Receives Stripe events and marks the invoice as paid.
// The signature check means only Stripe can call this. It uses the service role key,
// which never leaves the server, because clients are not allowed to change invoices.
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { apiVersion: "2024-06-20" });
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
  const signature = req.headers.get("stripe-signature");
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature ?? "", Deno.env.get("STRIPE_WEBHOOK_SECRET")!);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const invoiceId = session.metadata?.invoice_id;

    if (invoiceId && session.payment_status === "paid") {
      // Idempotent: a repeated event does not change an invoice that is already paid.
      const { error } = await admin
        .from("invoices")
        .update({ status: "paid", paid_at: new Date().toISOString(), stripe_checkout_session_id: session.id })
        .eq("id", invoiceId)
        .neq("status", "paid");
      if (error) return new Response(error.message, { status: 500 });
    }
  }

  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
