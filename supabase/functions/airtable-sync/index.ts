// Keeps an Airtable "Projects" table in step with Supabase.
// Called by a Supabase Database Webhook on insert and update of public.projects.
// Uses Airtable's upsert, so the same project never creates two rows.
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const AIRTABLE_TOKEN = Deno.env.get("AIRTABLE_TOKEN")!;
const AIRTABLE_BASE = Deno.env.get("AIRTABLE_BASE_ID")!;
const AIRTABLE_TABLE = Deno.env.get("AIRTABLE_TABLE") ?? "Projects";

type ProjectRow = { id: string; org_id: string; name: string; status: string; due_date: string | null };

Deno.serve(async (req) => {
  // Shared secret set on the Database Webhook, so random callers are rejected.
  if (req.headers.get("x-webhook-secret") !== Deno.env.get("WEBHOOK_SECRET")) {
    return new Response("Unauthorized", { status: 401 });
  }

  const payload = await req.json();
  const project = payload.record as ProjectRow | undefined;
  if (!project) return new Response("No record", { status: 400 });

  const { data: org } = await admin.from("organizations").select("name").eq("id", project.org_id).single();

  const res = await fetch(`https://api.airtable.com/v0/${AIRTABLE_BASE}/${encodeURIComponent(AIRTABLE_TABLE)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${AIRTABLE_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      performUpsert: { fieldsToMergeOn: ["Project ID"] },
      typecast: true,
      records: [{
        fields: {
          "Project ID": project.id,
          "Name": project.name,
          "Client": org?.name ?? "",
          "Status": project.status,
          "Due date": project.due_date,
        },
      }],
    }),
  });

  if (!res.ok) {
    // Logged in Supabase so a failed sync is visible, not silent.
    console.error("Airtable sync failed", res.status, await res.text());
    return new Response("Airtable error", { status: 502 });
  }

  const { records } = await res.json();
  const recordId = records?.[0]?.id;
  if (recordId) await admin.from("projects").update({ airtable_record_id: recordId }).eq("id", project.id);

  return new Response(JSON.stringify({ synced: project.id, airtable_record_id: recordId }), {
    headers: { "Content-Type": "application/json" },
  });
});
