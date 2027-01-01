import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { setup, host, row } from './sdk.mjs'
registerHooks({
  resolve(s, c, next) {
    return s === '@hermes/plugin-sdk'
      ? { url: new URL('sdk.mjs', import.meta.url).href, shortCircuit: true }
      : next(s, c)
  },
})
const { readRoster, readLive, readMarkers, summary } = await import('../desktop/plugin.js')
const owner = { connection: 'demo', profile: 'default' }
const load = () => readRoster(owner, () => true)
const rows = (r) => r.cards.flatMap((c) => c.rows)
test('authoritative lanes, shelf dedup, Home as singletons, no stored preview', async () => {
  const m = setup(),
    data = await load()
  assert.equal(data.partial, false)
  assert.equal(data.cards.length, 6)
  assert.equal(rows(data).length, m.rows().length)
  assert.equal(data.cards.find((c) => c.label === 'Spring conference').rows.length, 19)
  assert.equal(data.cards.filter((c) => c.single).length, 2)
  assert.doesNotMatch(JSON.stringify(data), /EXCLUDED|INTERNAL/)
  assert(m.calls.some(([, p]) => p?.cursor === '11'))
})
test('native Home folder fallback: a deleted project reference does not sink its neighbors', async () => {
  const m = setup(), home = m.projects.at(-1)
  const original = m.tree
  m.tree = () => {
    const tree = original()
    tree.projects.at(-1).folders = ['/example']
    return tree
  }
  home.rows.push(row('older', 'Older conversation', 'p_12345678', 90))
  const data = await load()
  assert.equal(data.partial, false)
  assert.deepEqual(data.cards.filter(c => c.single).map(c => c.rows[0].id).sort(), ['older','solo','solo2'])
  home.rows.at(-1).project_id = 'p_studio'
  const conflict = await load()
  assert(!rows(conflict).some(r => r.id === 'older'))
  assert(rows(conflict).some(r => r.id === 'solo'))
  assert.equal(conflict.partial, true)
})
test('compression tip is not a fork, movement and archiving follow the owner', async () => {
  const m = setup()
  const r = m.projects[0].rows[0]
  r._lineage_root_id = 'parent'
  r._lineage_ids = ['parent', 'sales']
  m.projects[0].rows.push(row('fork', 'New direction', 'p_field', 40, { parent_session_id: 'parent' }))
  const before = await load()
  assert.deepEqual(
    rows(before)
      .filter((s) => ['parent', 'fork'].includes(s.root))
      .map((s) => s.id),
    ['sales', 'fork'],
  )
  m.projects[1].rows.push(m.projects[0].rows.shift())
  r.project_id = 'p_studio'
  assert((await load()).cards.find((c) => c.label === 'Studio launch').rows.some((x) => x.id === 'sales'))
  m.projects[1].rows.pop()
  assert.equal(
    rows(await load()).some((x) => x.id === 'sales'),
    false,
  )
})
test('reject hidden or foreign sources, ambiguous lineages, mismatched project and mixed owners', async () => {
  for (const invalid of [
    { hidden: true },
    { archived: true },
    { source: 'slack' },
    { source: 'cron' },
    { source: 'subagent' },
    { profile: 'other' },
    { project_id: 'p_wrong' },
    { _lineage_root_id: 'costs' },
  ]) {
    const m = setup()
    Object.assign(m.projects[0].rows[0], invalid)
    const data = await load()
    assert(!rows(data).some((r) => r.id === 'sales'))
    assert(rows(data).some((r) => r.id === 'proof'))
  }
})
test('bad cursor, ID or count invalidates one group only', async () => {
  for (const mode of ['loop', 'swap', 'count']) {
    const m = setup(),
      real = m.page
    m.page = (q) => {
      let r = real(q)
      if (q.project_id === 'p_large') {
        if (mode === 'loop') Object.assign(r.project, { hasMore: true, nextCursor: '11' })
        if (mode === 'swap') r.project.sessionIds[0] = 'different'
        if (mode === 'count') r.project.sessionCount++
      }
      return r
    }
    const data = await load()
    assert(data.partial)
    assert(!rows(data).some((r) => r.id === 'conf-0'))
    assert(rows(data).some((r) => r.id === 'costs'))
  }
})
test('incomplete route stops before any read', async () => {
  const m = setup()
  m.routes = () => []
  await assert.rejects(load())
  assert.equal(m.calls.length, 0)
})
test('overlay ignores unknown and duplicate IDs; separate read state, one waiting and one working', async () => {
  const m = setup(),
    data = await load()
  m.waits.set('leaked', 'waiting')
  let raw = m.active()
  raw.sessions.push({ ...raw.sessions.find((s) => s.id === 'images'), status: 'waiting' })
  m.active = () => raw
  const allow = new Set(rows(data).map((r) => r.id))
  const states = await readLive(owner, () => true, allow),
    marks = await readMarkers(owner, () => true, allow)
  assert(!states.has('leaked'))
  const list = summary(data, states, {}, marks)
  const a = list.find((c) => c.label === 'Annual budget')
  assert.equal(a.rows[0].state, 'waiting')
  assert.equal(a.rows[1].state, 'working')
  assert.equal(a.rows[2].unread, true)
  assert.equal(a.rows[0].unread, false)
  assert(!JSON.stringify(list).match(/leaked|INTERNAL|EXCLUDED/))
  assert.equal(list.find((c) => c.label === 'Studio launch').rows[1].state, 'unknown')
  assert(m.calls.filter(([t]) => t === 'session.active_list').length === 1)
  assert(!m.forbidden.length)
})