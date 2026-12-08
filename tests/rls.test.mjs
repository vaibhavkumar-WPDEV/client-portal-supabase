// Proves the row level security rules with a real Postgres engine (PGlite, Postgres compiled to WebAssembly).
// It recreates the small part of Supabase the policies rely on: the auth schema, auth.uid() and the
// "authenticated" role. Then it runs the real migration and seed, and checks what each user can see and change.
// Run: npm test

import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const db = new PGlite();

await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}');
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create role authenticated nologin;
`);
await db.exec(read('../supabase/migrations/20261208000000_init.sql'));
await db.exec(`
  grant usage on schema public, auth to authenticated;
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant execute on all functions in schema public, auth to authenticated;
`);
await db.exec(read('../supabase/seed.sql'));

const USERS = {
  alice: '00000000-0000-4000-a000-000000000001', // client, Acme Plumbing
  ben:   '00000000-0000-4000-a000-000000000002', // client, Northside Dental
  sam:   '00000000-0000-4000-a000-000000000003', // staff
};
const ACME_PROJECT = '20000000-0000-4000-a000-000000000001';
const NORTHSIDE_PROJECT = '20000000-0000-4000-a000-000000000003';

// Run fn as a signed-in user, the same way Supabase does: role authenticated + JWT subject.
async function as(user, fn) {
  return db.transaction(async (tx) => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [USERS[user]]);
    return fn(tx);
  });
}
const count = (user, sql) => as(user, async (tx) => (await tx.query(sql)).rows.length);
async function fails(user, sql, params = []) {
  try { await as(user, (tx) => tx.query(sql, params)); return false; }
  catch (e) { return /row-level security/i.test(e.message); }
}

const results = [];
const check = (name, ok) => results.push({ name, ok });

check('Alice (client) sees only her 2 projects',            (await count('alice', 'select * from projects')) === 2);
check('Ben (client) sees only his 3 projects',               (await count('ben',   'select * from projects')) === 3);
check('Sam (staff) sees all 5 projects',                      (await count('sam',   'select * from projects')) === 5);
check("Alice cannot read Northside Dental's project",        (await count('alice', `select * from projects where id = '${NORTHSIDE_PROJECT}'`)) === 0);
check('Alice sees only tasks on her own projects (5)',       (await count('alice', 'select * from tasks')) === 5);
check('Alice sees only her own invoices (2)',                (await count('alice', 'select * from invoices')) === 2);
check('Sam (staff) sees all 4 invoices',                      (await count('sam',   'select * from invoices')) === 4);
check("Alice cannot see Ben's profile",                       (await count('alice', `select * from profiles where id = '${USERS.ben}'`)) === 0);

const updated = await as('alice', async (tx) => (await tx.query("update invoices set status = 'paid' where number = 'INV-1052' returning id")).rows.length);
const stillOpen = (await db.query("select status from invoices where number = 'INV-1052'")).rows[0].status === 'open';
check('Alice cannot mark her own invoice as paid', updated === 0 && stillOpen);

check('Alice cannot create a project', await fails('alice',
  "insert into projects (org_id, name) values ('10000000-0000-4000-a000-000000000001', 'Sneaky project')"));

const ownFile = await as('alice', async (tx) => (await tx.query(
  'insert into files (project_id, storage_path, file_name, uploaded_by) values ($1, $2, $3, $4) returning id',
  [ACME_PROJECT, `acme/${ACME_PROJECT}/photos.zip`, 'photos.zip', USERS.alice])).rows.length);
check('Alice can upload a file to her own project', ownFile === 1);

check("Alice cannot upload a file to Northside Dental's project", await fails('alice',
  'insert into files (project_id, storage_path, file_name, uploaded_by) values ($1, $2, $3, $4)',
  [NORTHSIDE_PROJECT, `northside/${NORTHSIDE_PROJECT}/x.pdf`, 'x.pdf', USERS.alice]));

check('Alice cannot upload a file pretending to be Ben', await fails('alice',
  'insert into files (project_id, storage_path, file_name, uploaded_by) values ($1, $2, $3, $4)',
  [ACME_PROJECT, `acme/${ACME_PROJECT}/y.pdf`, 'y.pdf', USERS.ben]));

check('Staff can move a project to review', (await as('sam', async (tx) =>
  (await tx.query(`update projects set status = 'review' where id = '${NORTHSIDE_PROJECT}' returning id`)).rows.length)) === 1);

let failed = 0;
for (const r of results) { console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`); if (!r.ok) failed++; }
console.log(`\n${results.length - failed} of ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
