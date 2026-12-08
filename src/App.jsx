import { useEffect, useMemo, useState } from 'react'
import { LIVE, supabase, demo, live, onLog, getLog, resetDemo, RlsError } from './data.js'
import { USERS, TEST_CHECKS } from './demoData.js'

const money = (c) => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })
const day = (d) => {
  if (!d) return ''
  const s = String(d)
  return new Date(s.length === 10 ? s + 'T00:00:00' : s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
const LABEL = { in_progress: 'In progress', review: 'In review', planning: 'Planning', done: 'Done', todo: 'To do', doing: 'Doing', open: 'Open', paid: 'Paid' }
const Pill = ({ s }) => <span className={`pill s-${s}`}>{LABEL[s] || s}</span>

function useData(user, tick, onError) {
  const [liveData, setLiveData] = useState(null)
  useEffect(() => {
    if (!LIVE || !user) return
    Promise.all(['organizations', 'projects', 'tasks', 'files', 'invoices'].map(live.table))
      .then(([organizations, projects, tasks, files, invoices]) => setLiveData({ organizations, projects, tasks, files, invoices }))
      .catch((e) => onError(e.message))
  }, [user, tick])
  return useMemo(() => {
    if (!user) return null
    if (LIVE) return liveData
    return { organizations: demo.organizations(user), projects: demo.projects(user), tasks: demo.tasks(user), files: demo.files(user), invoices: demo.invoices(user) }
  }, [user, tick, liveData])
}

export default function App() {
  const [user, setUser] = useState(null)
  const [view, setView] = useState('overview')
  const [tick, setTick] = useState(0)
  const [toast, setToast] = useState(null)
  const [paying, setPaying] = useState(null)
  const refresh = () => setTick((t) => t + 1)
  const say = (text, bad = false) => { setToast({ text, bad }); setTimeout(() => setToast(null), 4200) }
  const data = useData(user, tick, (m) => say(m, true))

  useEffect(() => {
    if (!LIVE) return
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      const { data: p } = await supabase.from('profiles').select('*').eq('id', session.user.id).single()
      if (p) setUser({ id: p.id, name: p.full_name || session.user.email, role: p.role, org_id: p.org_id, email: session.user.email })
    })
    // Back from Stripe Checkout: the webhook marks the invoice paid on the server.
    if (new URLSearchParams(location.search).has('paid')) {
      say('Payment received. The invoice shows as paid once Stripe confirms it.')
      history.replaceState(null, '', location.pathname)
    }
  }, [])

  if (!user) return <SignIn onPick={(u) => { setUser(u); setView('overview') }} />
  if (!data) return <div className="loading">Loading your portal…</div>

  const orgName = (id) => data.organizations.find((o) => o.id === id)?.name || 'Fieldnote Studio'
  const projectName = (id) => data.projects.find((p) => p.id === id)?.name || ''
  const actions = {
    async setTask(id, status) {
      try { LIVE ? await live.setTaskStatus(id, status) : demo.setTaskStatus(user, id, status); refresh(); say('Task updated') }
      catch (e) { say(e.message, true) }
    },
    pay(inv) {
      try { if (LIVE) return live.createCheckout(inv.id); const r = demo.createCheckout(user, inv.id); setPaying(r) }
      catch (e) { say(e.message, true) }
    },
    async markPaid(inv) {
      try {
        const n = LIVE ? await live.markInvoicePaid(inv.id) : demo.markInvoicePaid(user, inv.id)
        refresh(); say(n ? `${inv.number} marked paid` : '0 rows updated: only staff can change invoices', !n)
      } catch (e) { say(e.message, true) }
    },
    async upload(projectId, file) {
      try {
        LIVE ? await live.uploadFile(data.projects.find((p) => p.id === projectId), file) : demo.uploadFile(user, projectId, file.name)
        refresh(); say(`Uploaded ${file.name}`)
      } catch (e) { say(e.message, true) }
    },
    async createProject(org_id, name, due_date) {
      try {
        LIVE ? await live.createProject({ org_id, name, due_date }) : demo.createProject(user, { org_id, name, due_date })
        refresh(); say(`Project "${name}" created`)
      } catch (e) { say(e.message, true) }
    },
  }

  const nav = [['overview', 'Overview'], ['projects', 'Projects'], ['invoices', 'Invoices'], ['files', 'Files'], ['rules', 'Data rules']]
  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand"><span className="mark" aria-hidden>F</span><div><strong>Fieldnote Studio</strong><small>Client portal</small></div></div>
        <nav>{nav.map(([k, t]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{t}</button>)}</nav>
        <div className="mode">{LIVE ? 'Live: Supabase' : 'Demo mode: sample data, runs in your browser'}</div>
      </aside>
      <main>
        <header className="top">
          <div>
            <h1>{nav.find(([k]) => k === view)[1]}</h1>
            <p className="who"><span className={`role r-${user.role}`}>{user.role === 'staff' ? 'Staff' : 'Client'}</span> {user.name}, {user.role === 'staff' ? 'sees every client' : orgName(user.org_id)}</p>
          </div>
          <div className="top-actions">
            {!LIVE && <button className="ghost" onClick={() => { resetDemo(); refresh(); say('Sample data reset') }}>Reset data</button>}
            <button className="ghost" onClick={() => (LIVE ? supabase.auth.signOut().then(() => setUser(null)) : setUser(null))}>Switch user</button>
          </div>
        </header>
        {view === 'overview' && <Overview data={data} user={user} projectName={projectName} go={setView} />}
        {view === 'projects' && <Projects data={data} user={user} orgName={orgName} actions={actions} />}
        {view === 'invoices' && <Invoices data={data} user={user} orgName={orgName} projectName={projectName} actions={actions} />}
        {view === 'files' && <Files data={data} user={user} projectName={projectName} actions={actions} />}
        {view === 'rules' && <Rules user={user} refresh={refresh} />}
        {!LIVE && <QueryLog />}
      </main>
      {paying && <Checkout r={paying} onClose={() => setPaying(null)} onPaid={() => { demo.webhookPaid(paying.invoice.id); setPaying(null); refresh(); say(`Payment received. The Stripe webhook marked ${paying.invoice.number} paid.`) }} />}
      {toast && <div className={`toast ${toast.bad ? 'bad' : ''}`} role="status">{toast.text}</div>}
    </div>
  )
}

function SignIn({ onPick }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState('')
  const people = [
    [USERS.alice, 'Client at Acme Plumbing', 'Sees 2 projects and 2 invoices'],
    [USERS.ben, 'Client at Northside Dental', 'Sees 3 projects and 2 invoices'],
    [USERS.sam, 'Staff at Fieldnote Studio', 'Sees every client and can edit'],
  ]
  return (
    <div className="signin">
      <div className="signin-card">
        <div className="brand big"><span className="mark" aria-hidden>F</span><div><strong>Fieldnote Studio</strong><small>Client portal</small></div></div>
        <h1>Projects, files and invoices for each client, in one secure place.</h1>
        <p className="lede">Built on React and Supabase. Every client sees only their own records because Postgres row level security checks each query, not the browser.</p>
        {LIVE ? (
          sent ? <p className="note">Check your inbox for the sign-in link.</p> :
          <form onSubmit={async (e) => { e.preventDefault(); setErr(''); const { error } = await live.signIn(email); error ? setErr(error.message) : setSent(true) }}>
            <label htmlFor="em">Email</label>
            <div className="row"><input id="em" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /><button className="primary">Email me a link</button></div>
            {err && <p className="note bad-text" role="alert">{err}</p>}
          </form>
        ) : (
          <>
            <p className="pick-label">Sign in as one of the sample users</p>
            <div className="people">
              {people.map(([u, title, sees]) => (
                <button key={u.id} className="person" onClick={() => onPick(u)}>
                  <span className={`avatar r-${u.role}`}>{u.name[0]}</span>
                  <span><strong>{u.name}</strong><small>{title}</small><em>{sees}</em></span>
                </button>
              ))}
            </div>
            <p className="note">Demo mode: sample data stays in your browser. Payments use a Stripe test flow, so no card is charged.</p>
          </>
        )}
      </div>
    </div>
  )
}

function Overview({ data, user, projectName, go }) {
  const open = data.invoices.filter((i) => i.status === 'open')
  const due = open.reduce((s, i) => s + i.amount_cents, 0)
  const openTasks = data.tasks.filter((t) => t.status !== 'done')
  const active = data.projects.filter((p) => p.status !== 'done')
  return (
    <section className="grid">
      <div className="stat"><span>Active projects</span><b>{active.length}</b></div>
      <div className="stat"><span>Open tasks</span><b>{openTasks.length}</b></div>
      <div className="stat"><span>Amount due</span><b>{money(due)}</b>{open.length > 0 && <button className="link" onClick={() => go('invoices')}>Pay invoices</button>}</div>
      <div className="panel wide">
        <h2>Next up</h2>
        <ul className="list">
          {openTasks.sort((a, b) => a.due_date.localeCompare(b.due_date)).map((t) => (
            <li key={t.id}><Pill s={t.status} /><span className="grow">{t.title}<small>{projectName(t.project_id)}</small></span><span className="muted">{t.assignee}, {day(t.due_date)}</span></li>
          ))}
          {openTasks.length === 0 && <li className="muted">Nothing open. Nice.</li>}
        </ul>
      </div>
      {user.role === 'client' && <p className="hint wide">You are seeing only {data.projects.length} projects because the database filters every query by your organisation.</p>}
    </section>
  )
}

function Projects({ data, user, orgName, actions }) {
  const staff = user.role === 'staff'
  const [name, setName] = useState('')
  const [org, setOrg] = useState(data.organizations[0]?.id)
  return (
    <section className="stack">
      {staff && (
        <form className="panel inline" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { actions.createProject(org, name.trim(), '2027-02-01'); setName('') } }}>
          <strong>New project</strong>
          <select value={org} onChange={(e) => setOrg(e.target.value)} aria-label="Client">{data.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          <input placeholder="Project name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" />
          <button className="primary">Create</button>
        </form>
      )}
      {data.projects.map((p) => (
        <article key={p.id} className="panel">
          <div className="phead"><div><h2>{p.name}</h2>{staff && <small className="muted">{orgName(p.org_id)}</small>}</div><div className="pmeta"><Pill s={p.status} /><span className="muted">Due {day(p.due_date)}</span></div></div>
          <ul className="list">
            {data.tasks.filter((t) => t.project_id === p.id).map((t) => (
              <li key={t.id}>
                {staff ? (
                  <select className={`pill s-${t.status}`} value={t.status} onChange={(e) => actions.setTask(t.id, e.target.value)} aria-label={`Status of ${t.title}`}>
                    <option value="todo">To do</option><option value="doing">Doing</option><option value="done">Done</option>
                  </select>
                ) : <Pill s={t.status} />}
                <span className="grow">{t.title}</span><span className="muted">{t.assignee}, {day(t.due_date)}</span>
              </li>
            ))}
            {data.tasks.filter((t) => t.project_id === p.id).length === 0 && <li className="muted">No tasks yet.</li>}
          </ul>
        </article>
      ))}
      {!staff && <p className="hint">Only staff can change task status. The database enforces this, so a client cannot do it even by calling the API directly.</p>}
    </section>
  )
}

function Invoices({ data, user, orgName, projectName, actions }) {
  const staff = user.role === 'staff'
  return (
    <section className="panel">
      <table>
        <thead><tr><th>Invoice</th>{staff && <th>Client</th>}<th>Project</th><th className="num">Amount</th><th>Due</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {data.invoices.map((i) => (
            <tr key={i.id}>
              <td><strong>{i.number}</strong></td>{staff && <td>{orgName(i.org_id)}</td>}<td>{projectName(i.project_id)}</td>
              <td className="num">{money(i.amount_cents)}</td><td>{day(i.due_date)}</td>
              <td><Pill s={i.status} />{i.paid_at && <small className="muted"> {day(i.paid_at)}</small>}</td>
              <td className="act">
                {i.status === 'open' && !staff && <button className="primary sm" onClick={() => actions.pay(i)}>Pay {money(i.amount_cents)}</button>}
                {i.status === 'open' && staff && <button className="ghost sm" onClick={() => actions.markPaid(i)}>Mark paid</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Paying opens Stripe Checkout. When Stripe confirms, a signed webhook marks the invoice paid on the server. The browser never sets an invoice to paid.</p>
    </section>
  )
}

function Files({ data, user, projectName, actions }) {
  const [pid, setPid] = useState(data.projects[0]?.id)
  return (
    <section className="stack">
      <form className="panel inline" onSubmit={(e) => { e.preventDefault(); const f = e.target.file.files[0]; if (f) { actions.upload(pid, f); e.target.reset() } }}>
        <strong>Upload a file</strong>
        <select value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Project">{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <input name="file" type="file" aria-label="File" />
        <button className="primary">Upload</button>
      </form>
      <div className="panel">
        <ul className="list">
          {data.files.map((f) => (
            <li key={f.id}><span className="fileicon" aria-hidden>{f.file_name.split('.').pop()}</span><span className="grow">{f.file_name}<small>{projectName(f.project_id)}</small></span><code className="path">client-files/{f.storage_path.slice(-28)}</code><span className="muted">{day(f.created_at)}</span></li>
          ))}
        </ul>
      </div>
      <p className="hint">Files go to a private storage bucket, in a folder per client. Storage policies only allow access to your own organisation's folder.</p>
    </section>
  )
}

const ATTEMPTS = [
  { id: 'read-proj', label: 'Read all projects', run: (u) => demo.tryRead(u, 'projects') },
  { id: 'read-inv', label: 'Read all invoices', run: (u) => demo.tryRead(u, 'invoices') },
  { id: 'peek', label: "Open Northside Dental's intake project", run: (u) => demo.readProject(u, '20000000-0000-4000-a000-000000000003') },
  { id: 'paid', label: 'Mark INV-1052 as paid', run: (u) => demo.markInvoicePaid(u, 'i2') },
  { id: 'create', label: 'Create a new project', run: (u) => demo.createProject(u, { org_id: '10000000-0000-4000-a000-000000000001', name: 'Test project', due_date: '2027-03-01' }) },
  { id: 'spoof', label: 'Upload a file pretending to be someone else', run: (u) => demo.uploadFile(u, '20000000-0000-4000-a000-000000000001', 'spoof.pdf', u.id === USERS.ben.id ? USERS.alice.id : USERS.ben.id) },
]

function Rules({ user, refresh }) {
  const [as, setAs] = useState(Object.keys(USERS).find((k) => USERS[k].id === user.id) || 'alice')
  const [result, setResult] = useState(null)
  const run = (a) => {
    const u = USERS[as]
    let res
    try {
      const r = a.run(u)
      if (Array.isArray(r) && r.total && r.length < r.total) res = { kind: 'filtered', label: 'Filtered', text: `${r.length} of ${r.total} rows returned. The other ${r.total - r.length} belong to another client.` }
      else if (Array.isArray(r)) res = r.length ? { kind: 'ok', label: 'Allowed', text: `${r.length} row(s) returned` } : { kind: 'no', label: 'Blocked', text: '0 rows returned' }
      else if (typeof r === 'number') res = r ? { kind: 'ok', label: 'Allowed', text: '1 row updated' } : { kind: 'no', label: 'Blocked', text: '0 rows updated' }
      else res = { kind: 'ok', label: 'Allowed', text: '1 row written' }
    } catch (e) {
      res = { kind: 'no', label: 'Blocked', text: e instanceof RlsError ? `ERROR 42501: ${e.message}` : e.message }
    }
    setResult({ ...res, a: a.label, who: u.name })
    refresh()
  }
  const policies = [
    ['Each client reads only their own records', 'using (org_id = my_org() or is_staff())'],
    ['Only staff can create or edit projects, tasks and invoices', 'with check (is_staff())'],
    ['Clients upload only to their own projects, as themselves', 'with check (uploaded_by = auth.uid() and can_see_project(project_id))'],
    ['Files sit in a private bucket, one folder per client', "(storage.foldername(name))[1] = my_org()::text"],
    ['Invoices turn paid only through the signed Stripe webhook', 'service role, signature checked, idempotent'],
  ]
  return (
    <section className="rules">
      <div className="panel">
        <h2>How the data is protected</h2>
        <ul className="policies">{policies.map(([t, sql]) => <li key={t}><span>{t}</span><code>{sql}</code></li>)}</ul>
        <h2 className="mt">Automated checks</h2>
        <p className="muted">tests/rls.test.mjs runs the real migration in PGlite (Postgres in WebAssembly) and signs in as each user. 14 of 14 checks pass.</p>
        <ul className="checks">{TEST_CHECKS.map((c) => <li key={c}><span aria-hidden>✓</span>{c}</li>)}</ul>
      </div>
      <div className="panel console">
        <h2>Try to break it</h2>
        {LIVE ? <p className="muted">The console runs in demo mode only.</p> : (<>
          <div className="seg" role="radiogroup" aria-label="Run as">
            {['alice', 'ben', 'sam'].map((k) => <button key={k} role="radio" aria-checked={as === k} className={as === k ? 'on' : ''} onClick={() => setAs(k)}>{USERS[k].name.split(' ')[0]} <small>{USERS[k].role}</small></button>)}
          </div>
          <div className="attempts">{ATTEMPTS.map((a) => <button key={a.id} onClick={() => run(a)}>{a.label}</button>)}</div>
          {result && <div className={`result ${result.kind}`} role="status"><small>{result.who}: {result.a}</small><b>{result.label}</b><code>{result.text}</code></div>}
        </>)}
      </div>
    </section>
  )
}

function QueryLog() {
  const [, force] = useState(0)
  useEffect(() => onLog(() => force((n) => n + 1)), [])
  const rows = getLog()
  return (
    <details className="qlog" open={rows.length > 0}>
      <summary>Database activity <small>{rows.length ? `${rows.length} recent` : 'actions you take show here'}</small></summary>
      <ul>{rows.map((r, i) => <li key={i} className={r.ok ? '' : 'no'}><span className="t">{r.at}</span><span className="w">{r.who}</span><code>{r.sql}</code><span className="o">{r.outcome}</span></li>)}</ul>
    </details>
  )
}

function Checkout({ r, onClose, onPaid }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Stripe test checkout">
      <div className="checkout">
        <div className="co-head"><span>Fieldnote Studio</span><button className="x" onClick={onClose} aria-label="Close">×</button></div>
        <p className="muted">{r.invoice.number}</p>
        <div className="co-amount">{money(r.invoice.amount_cents)}</div>
        <label>Card number</label><input value="4242 4242 4242 4242" readOnly />
        <div className="row"><div><label>Expiry</label><input value="12 / 34" readOnly /></div><div><label>CVC</label><input value="123" readOnly /></div></div>
        <button className="primary block" disabled={busy} onClick={() => { setBusy(true); setTimeout(onPaid, 900) }}>{busy ? 'Processing…' : `Pay ${money(r.invoice.amount_cents)}`}</button>
        <p className="co-note">Stripe test mode. Session {r.session}. No real card is charged.</p>
      </div>
    </div>
  )
}
