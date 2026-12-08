-- Sample data: two client organisations and one staff member. All names are made up.
-- In a real Supabase project, users are created through Auth; here we insert them directly for local testing.

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-a000-000000000001', 'alice@acme-plumbing.test',   '{"full_name":"Alice Moreno"}'),
  ('00000000-0000-4000-a000-000000000002', 'ben@northside-dental.test', '{"full_name":"Ben Okafor"}'),
  ('00000000-0000-4000-a000-000000000003', 'sam@studio.test',           '{"full_name":"Sam Patel"}');

insert into public.organizations (id, name) values
  ('10000000-0000-4000-a000-000000000001', 'Acme Plumbing'),
  ('10000000-0000-4000-a000-000000000002', 'Northside Dental');

update public.profiles set org_id = '10000000-0000-4000-a000-000000000001' where id = '00000000-0000-4000-a000-000000000001';
update public.profiles set org_id = '10000000-0000-4000-a000-000000000002' where id = '00000000-0000-4000-a000-000000000002';
update public.profiles set role = 'staff' where id = '00000000-0000-4000-a000-000000000003';

insert into public.projects (id, org_id, name, status, due_date) values
  ('20000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', 'Website rebuild',            'in_progress', '2026-12-19'),
  ('20000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', 'Booking form and CRM sync',  'review',      '2026-12-12'),
  ('20000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000002', 'Patient intake portal',      'in_progress', '2027-01-15'),
  ('20000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000002', 'Local SEO and reviews',      'planning',    '2027-01-30'),
  ('20000000-0000-4000-a000-000000000005', '10000000-0000-4000-a000-000000000002', 'Monthly report setup',       'done',        '2026-11-28');

insert into public.tasks (project_id, title, status, assignee, due_date) values
  ('20000000-0000-4000-a000-000000000001', 'Approve home page design',          'done',  'Alice', '2026-12-04'),
  ('20000000-0000-4000-a000-000000000001', 'Send service area photos',          'todo',  'Alice', '2026-12-10'),
  ('20000000-0000-4000-a000-000000000001', 'Build service pages',               'doing', 'Sam',   '2026-12-15'),
  ('20000000-0000-4000-a000-000000000002', 'Test booking form on mobile',       'doing', 'Sam',   '2026-12-09'),
  ('20000000-0000-4000-a000-000000000002', 'Map form fields to CRM',            'done',  'Sam',   '2026-12-06'),
  ('20000000-0000-4000-a000-000000000003', 'Agree intake questions',            'done',  'Ben',   '2026-12-03'),
  ('20000000-0000-4000-a000-000000000003', 'Secure file upload for ID scans',   'doing', 'Sam',   '2026-12-18'),
  ('20000000-0000-4000-a000-000000000004', 'Audit Google Business Profile',     'todo',  'Sam',   '2027-01-08');

insert into public.files (project_id, storage_path, file_name, uploaded_by) values
  ('20000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001/20000000-0000-4000-a000-000000000001/logo.svg',        'logo.svg',        '00000000-0000-4000-a000-000000000001'),
  ('20000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000002/20000000-0000-4000-a000-000000000003/intake-form.pdf', 'intake-form.pdf', '00000000-0000-4000-a000-000000000002');

insert into public.invoices (id, org_id, project_id, number, amount_cents, status, due_date, paid_at) values
  ('30000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000001', 'INV-1041', 120000, 'paid', '2026-11-20', '2026-11-18'),
  ('30000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', '20000000-0000-4000-a000-000000000002', 'INV-1052',  48000, 'open', '2026-12-15', null),
  ('30000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000002', '20000000-0000-4000-a000-000000000003', 'INV-1053', 210000, 'open', '2026-12-20', null),
  ('30000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000002', '20000000-0000-4000-a000-000000000005', 'INV-1039',  36000, 'paid', '2026-11-30', '2026-11-29');
