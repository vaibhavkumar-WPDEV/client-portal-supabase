// Same records as supabase/seed.sql. All names and numbers are made up.
const ACME = '10000000-0000-4000-a000-000000000001'
const NORTH = '10000000-0000-4000-a000-000000000002'
const P = (n) => `20000000-0000-4000-a000-00000000000${n}`

export const USERS = {
  alice: { id: '00000000-0000-4000-a000-000000000001', name: 'Alice Moreno', email: 'alice@acme-plumbing.test', role: 'client', org_id: ACME },
  ben: { id: '00000000-0000-4000-a000-000000000002', name: 'Ben Okafor', email: 'ben@northside-dental.test', role: 'client', org_id: NORTH },
  sam: { id: '00000000-0000-4000-a000-000000000003', name: 'Sam Patel', email: 'sam@studio.test', role: 'staff', org_id: null },
}

export const seed = {
  organizations: [
    { id: ACME, name: 'Acme Plumbing' },
    { id: NORTH, name: 'Northside Dental' },
  ],
  projects: [
    { id: P(1), org_id: ACME, name: 'Website rebuild', status: 'in_progress', due_date: '2026-12-19' },
    { id: P(2), org_id: ACME, name: 'Booking form and CRM sync', status: 'review', due_date: '2026-12-12' },
    { id: P(3), org_id: NORTH, name: 'Patient intake portal', status: 'in_progress', due_date: '2027-01-15' },
    { id: P(4), org_id: NORTH, name: 'Local SEO and reviews', status: 'planning', due_date: '2027-01-30' },
    { id: P(5), org_id: NORTH, name: 'Monthly report setup', status: 'done', due_date: '2026-11-28' },
  ],
  tasks: [
    { id: 't1', project_id: P(1), title: 'Approve home page design', status: 'done', assignee: 'Alice', due_date: '2026-12-04' },
    { id: 't2', project_id: P(1), title: 'Send service area photos', status: 'todo', assignee: 'Alice', due_date: '2026-12-10' },
    { id: 't3', project_id: P(1), title: 'Build service pages', status: 'doing', assignee: 'Sam', due_date: '2026-12-15' },
    { id: 't4', project_id: P(2), title: 'Test booking form on mobile', status: 'doing', assignee: 'Sam', due_date: '2026-12-09' },
    { id: 't5', project_id: P(2), title: 'Map form fields to CRM', status: 'done', assignee: 'Sam', due_date: '2026-12-06' },
    { id: 't6', project_id: P(3), title: 'Agree intake questions', status: 'done', assignee: 'Ben', due_date: '2026-12-03' },
    { id: 't7', project_id: P(3), title: 'Secure file upload for ID scans', status: 'doing', assignee: 'Sam', due_date: '2026-12-18' },
    { id: 't8', project_id: P(4), title: 'Audit Google Business Profile', status: 'todo', assignee: 'Sam', due_date: '2027-01-08' },
  ],
  files: [
    { id: 'f1', project_id: P(1), file_name: 'logo.svg', storage_path: `${ACME}/${P(1)}/logo.svg`, uploaded_by: USERS.alice.id, created_at: '2026-12-02' },
    { id: 'f2', project_id: P(3), file_name: 'intake-form.pdf', storage_path: `${NORTH}/${P(3)}/intake-form.pdf`, uploaded_by: USERS.ben.id, created_at: '2026-12-03' },
  ],
  invoices: [
    { id: 'i1', org_id: ACME, project_id: P(1), number: 'INV-1041', amount_cents: 120000, status: 'paid', due_date: '2026-11-20', paid_at: '2026-11-18' },
    { id: 'i2', org_id: ACME, project_id: P(2), number: 'INV-1052', amount_cents: 48000, status: 'open', due_date: '2026-12-15', paid_at: null },
    { id: 'i3', org_id: NORTH, project_id: P(3), number: 'INV-1053', amount_cents: 210000, status: 'open', due_date: '2026-12-20', paid_at: null },
    { id: 'i4', org_id: NORTH, project_id: P(5), number: 'INV-1039', amount_cents: 36000, status: 'paid', due_date: '2026-11-30', paid_at: '2026-11-29' },
  ],
}

// The 14 checks in tests/rls.test.mjs, run against the real migration in PGlite.
export const TEST_CHECKS = [
  'Alice (client) sees only her 2 projects',
  'Ben (client) sees only his 3 projects',
  'Sam (staff) sees all 5 projects',
  "Alice cannot read Northside Dental's project",
  'Alice sees only tasks on her own projects (5)',
  'Alice sees only her own invoices (2)',
  'Sam (staff) sees all 4 invoices',
  "Alice cannot see Ben's profile",
  'Alice cannot mark her own invoice as paid',
  'Alice cannot create a project',
  'Alice can upload a file to her own project',
  "Alice cannot upload a file to Northside Dental's project",
  'Alice cannot upload a file pretending to be Ben',
  'Staff can move a project to review',
]
