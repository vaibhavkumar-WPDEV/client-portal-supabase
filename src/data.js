// Data layer. Live mode talks to Supabase (Postgres + RLS + Edge Functions).
// Demo mode runs in the browser with sample data and applies the SAME rules as
// supabase/migrations/20261208000000_init.sql, so the free GitHub Pages demo
// behaves like the real back end.
import { createClient } from '@supabase/supabase-js'
import { seed } from './demoData.js'

const url = import.meta.env.VITE_SUPABASE_URL
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY
export const LIVE = Boolean(url && anon)
export const supabase = LIVE ? createClient(url, anon) : null

export class RlsError extends Error {
  constructor(table) {
    super(`new row violates row-level security policy for table "${table}"`)
    this.code = '42501'
  }
}

let db = structuredClone(seed)
const log = []
const listeners = new Set()
export const onLog = (fn) => (listeners.add(fn), () => listeners.delete(fn))
export const getLog = () => log
function record(user, sql, outcome, ok = true) {
  log.unshift({ at: new Date().toLocaleTimeString(), who: user ? user.name.split(' ')[0] : 'Stripe webhook', sql, outcome, ok })
  log.length = Math.min(log.length, 12)
  listeners.forEach((fn) => fn())
}
export function resetDemo() { db = structuredClone(seed); log.length = 0; listeners.forEach((fn) => fn()) }

// The SQL helper functions from the migration, written in JS.
const isStaff = (u) => u.role === 'staff'
const myOrg = (u) => u.org_id
const canSeeProject = (u, pid) => {
  const p = db.projects.find((x) => x.id === pid)
  return Boolean(p) && (isStaff(u) || p.org_id === myOrg(u))
}

export const demo = {
  organizations(u) { return db.organizations.filter((o) => isStaff(u) || o.id === myOrg(u)) },
  projects(u) { return db.projects.filter((p) => isStaff(u) || p.org_id === myOrg(u)) },
  tasks(u) { return db.tasks.filter((t) => canSeeProject(u, t.project_id)) },
  files(u) { return db.files.filter((f) => canSeeProject(u, f.project_id)) },
  invoices(u) { return db.invoices.filter((i) => isStaff(u) || i.org_id === myOrg(u)) },
  // Logged read, used by the Data rules console.
  tryRead(u, table) {
    const rows = this[table](u)
    record(u, `select * from ${table}`, `${rows.length} of ${db[table].length} row(s) visible`)
    rows.total = db[table].length
    return rows
  },
  readProject(u, pid) {
    const rows = db.projects.filter((p) => p.id === pid && (isStaff(u) || p.org_id === myOrg(u)))
    record(u, `select * from projects where id = '${pid.slice(-4)}…'`, `${rows.length} row(s)`, rows.length > 0)
    return rows
  },
  setTaskStatus(u, id, status) {
    if (!isStaff(u)) { record(u, `update tasks set status = '${status}'`, '0 rows updated (staff only)', false); throw new RlsError('tasks') }
    db.tasks = db.tasks.map((t) => (t.id === id ? { ...t, status } : t))
    record(u, `update tasks set status = '${status}' where id = '${id}'`, '1 row updated')
  },
  setProjectStatus(u, id, status) {
    if (!isStaff(u)) { record(u, `update projects set status = '${status}'`, '0 rows updated (staff only)', false); return 0 }
    db.projects = db.projects.map((p) => (p.id === id ? { ...p, status } : p))
    record(u, `update projects set status = '${status}'`, '1 row updated')
    return 1
  },
  // Postgres RLS silently filters UPDATE: a client gets "0 rows", not an error.
  markInvoicePaid(u, id) {
    const inv = db.invoices.find((i) => i.id === id)
    if (!isStaff(u)) { record(u, `update invoices set status = 'paid' where number = '${inv.number}'`, '0 rows updated', false); return 0 }
    inv.status = 'paid'; inv.paid_at = new Date().toISOString().slice(0, 10)
    record(u, `update invoices set status = 'paid' where number = '${inv.number}'`, '1 row updated')
    return 1
  },
  createProject(u, project) {
    if (!isStaff(u)) { record(u, `insert into projects (name) values ('${project.name}')`, 'blocked by RLS', false); throw new RlsError('projects') }
    const row = { id: crypto.randomUUID(), status: 'planning', ...project }
    db.projects.push(row)
    record(u, `insert into projects (name) values ('${project.name}')`, '1 row inserted')
    return row
  },
  uploadFile(u, projectId, fileName, uploadedBy = u.id) {
    if (uploadedBy !== u.id || !canSeeProject(u, projectId)) {
      record(u, `insert into files (project_id, uploaded_by) values (…)`, 'blocked by RLS', false)
      throw new RlsError('files')
    }
    const p = db.projects.find((x) => x.id === projectId)
    const row = { id: crypto.randomUUID(), project_id: projectId, file_name: fileName, storage_path: `${p.org_id}/${projectId}/${fileName}`, uploaded_by: u.id, created_at: new Date().toISOString().slice(0, 10) }
    db.files.push(row)
    record(u, `storage.upload('client-files/${p.org_id.slice(-4)}…/${fileName}')`, 'uploaded to own org folder')
    return row
  },
  // Edge function create-checkout: reads the invoice WITH THE USER'S JWT, so RLS applies.
  createCheckout(u, invoiceId) {
    const inv = db.invoices.find((i) => i.id === invoiceId && (isStaff(u) || i.org_id === myOrg(u)))
    if (!inv) throw new Error('Invoice not found')
    if (inv.status !== 'open') throw new Error('Invoice is not open')
    const session = 'cs_test_' + Math.random().toString(36).slice(2, 12)
    record(u, `functions.invoke('create-checkout', { invoice: '${inv.number}' })`, `Stripe Checkout session ${session}`)
    return { session, invoice: inv }
  },
  // Edge function stripe-webhook: verified signature, service role, idempotent.
  webhookPaid(invoiceId) {
    const inv = db.invoices.find((i) => i.id === invoiceId)
    if (inv.status === 'paid') { record(null, `checkout.session.completed (${inv.number})`, 'already paid, ignored'); return 0 }
    inv.status = 'paid'; inv.paid_at = new Date().toISOString().slice(0, 10)
    record(null, `checkout.session.completed → update invoices set status = 'paid'`, `${inv.number} marked paid`)
    return 1
  },
}

// Live mode (used when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set).
export const live = {
  async signIn(email) { return supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: location.href } }) },
  async table(name) {
    const { data, error } = await supabase.from(name).select('*')
    if (error) throw error
    return data
  },
  async setTaskStatus(id, status) {
    const { data, error } = await supabase.from('tasks').update({ status }).eq('id', id).select('id')
    if (error) throw error
    if (data.length === 0) throw new RlsError('tasks')
  },
  // Returns the number of rows changed. RLS makes this 0 for a client.
  async markInvoicePaid(id) {
    const { data, error } = await supabase.from('invoices').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', id).select('id')
    if (error) throw error
    return data.length
  },
  async createProject(project) {
    const { error } = await supabase.from('projects').insert(project)
    if (error) throw error
  },
  async uploadFile(project, file) {
    const { data: { user } } = await supabase.auth.getUser()
    const path = `${project.org_id}/${project.id}/${file.name}`
    const up = await supabase.storage.from('client-files').upload(path, file)
    if (up.error) throw up.error
    const { error } = await supabase.from('files').insert({ project_id: project.id, file_name: file.name, storage_path: path, uploaded_by: user.id })
    if (error) throw error
  },
  async createCheckout(invoiceId) {
    const { data, error } = await supabase.functions.invoke('create-checkout', {
      body: { invoice_id: invoiceId, return_url: location.origin + location.pathname },
    })
    if (error) throw error
    location.assign(data.url)
  },
}
