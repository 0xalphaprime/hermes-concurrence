import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mount, ready, act, waitFor, fireEvent, host } from './mount.mjs'
import { deferred } from './sdk.mjs'
async function pick(t) {
  const m = await ready(mount(t))
  if (m.find('Expand Field Summit')) m.click('Expand Field Summit')
  m.click('Continue Field Summit')
  for (const name of ['Choose the venue', 'Speaker availability'])
    fireEvent.click(m.ui.getByRole('checkbox', { name }))
  return m
}
const count = (m, type) => m.calls.filter(([k]) => k === type).length,
  go = (m) => m.click('Continue with 2 chats')
test('project-bound editable prefix, no extras, send or subsequent move', async (t) => {
  const m = await pick(t)
  go(m)
  await waitFor(() => assert.equal(count(m, 'insert'), 1))
  const entry = m.calls.find(([k]) => k === 'insert')
  const creates = m.calls.filter(([k]) => k === 'session.create')
  assert.equal(creates.length, 1, 'Continue must create inside the originating project')
  assert.equal(creates[0][1].project_id, 'p_field')
  assert.equal(count(m, 'new'), 0)
  assert.equal(count(m, 'session.mutate'), 0)
  assert.equal(count(m, 'context'), 0)
  assert.equal(entry[1], m.state.focusedStoredSessionId.get())
  assert.equal(m.created.get(entry[1]).project_id, 'p_field')
  assert.equal(entry[3].mode, 'prefix')
  assert.deepEqual(m.draft.match(/@session:\S+/g), ['@session:default/venue', '@session:default/speaker'])
  assert.match(m.draft, /session_search/)
  assert.doesNotMatch(m.draft, /coherence|chapter|costs|EXCLUDED/i)
  assert.equal(count(m, 'open'), 1)
})
test('plain New chat starts empty, no insert even on repeat', async (t) => {
  const m = await ready(mount(t))
  const b = m.find('New chat')
  act(() => {
    b.click()
    b.click()
  })
  await waitFor(() => assert.equal(m.view.get(), 'new'))
  assert.equal(count(m, 'new'), 1)
  assert.equal(count(m, 'insert'), 0)
  assert.equal(count(m, 'session.create'), 0)
})
test('a renamed or removed selection cannot be silently substituted', async (t) => {
  const m = await pick(t)
  m.projects[0].rows.shift()
  go(m)
  await waitFor(() => assert.match(m.txt(), /changed|could not|couldn’t/i))
  assert.equal(count(m, 'session.create') + count(m, 'new'), 0)
})
test('second button and duplicate click cannot win a pending launch', async (t) => {
  const m = await pick(t),
    d = deferred(),
    old = host.openSession
  host.openSession = async (...args) => {
    await old(...args)
    await d.promise
  }
  const b = m.find('Continue with 2 chats'),
    n = m.find('New chat')
  act(() => {
    b.click()
    b.click()
    n.click()
  })
  await waitFor(() => assert.equal(count(m, 'open'), 1))
  await act(async () => d.resolve())
  await waitFor(() => assert.equal(count(m, 'insert'), 1))
  assert.equal(count(m, 'session.create') + count(m, 'new'), 1)
})
test('pre-dispatch A-B-A aborts even after delayed route answer', async (t) => {
  const m = await pick(t),
    d = deferred(),
    old = m.routes
  m.routes = () => d.promise
  go(m)
  act(() => {
    m.focus('other')
    m.focus('index')
  })
  m.routes = old
  await act(async () => d.resolve(old()))
  assert.equal(count(m, 'session.create') + count(m, 'new'), 0)
})
for (const why of ['hide', 'switch', 'replacement', 'typed', 'move', 'lost acknowledgement'])
  test('after dispatch: ' + why, async (t) => {
    const m = await pick(t),
      d = deferred(),
      old = host.openSession
    host.openSession = async (...args) => {
      await old(...args)
      await d.promise
    }
    go(m)
    await waitFor(() => assert.equal(count(m, 'open'), 1))
    act(() => {
      if (why === 'hide') m.visible.set(false)
      if (why === 'switch') {
        m.change('b')
        m.change('demo')
      }
      if (why === 'replacement') {
        m.focus('other')
        m.focus(null)
      }
      if (why === 'typed') m.draft = 'Keep this text'
      if (why === 'move') m.projects[0].rows.shift()
      if (why === 'lost acknowledgement')
        host.composer.insertText = async () => {
          m.calls.push(['insert'])
          return false
        }
    })
    await act(async () => d.resolve())
    assert.equal(count(m, 'insert'), why === 'lost acknowledgement' ? 1 : 0)
    assert.equal(count(m, 'session.create') + count(m, 'new'), 1)
    assert.equal(m.draft, why === 'typed' ? 'Keep this text' : '')
  })
test('a clean standalone draft is a starting point, never an insertion target', async (t) => {
  const m = await pick(t)
  act(() => m.focus(null))
  go(m)
  await waitFor(() => assert.equal(count(m, 'insert'), 1))
  const id = m.calls.find(([k]) => k === 'insert')[1]
  assert.equal(m.created.get(id).project_id, 'p_field')
  assert.equal(count(m, 'session.create'), 1)
  assert.equal(count(m, 'new'), 0)
})
for (const why of ['typed', 'unavailable', 'mixed focus', 'typed during create'])
  test('continue from blank refuses ' + why, async (t) => {
    const m = await pick(t),
      create = m.createSession
    act(() => m.focus(null))
    if (why === 'mixed focus') m.state.activeSessionId.set('running')
    if (why === 'typed') m.draft = 'Keep this'
    if (why === 'unavailable') host.composer.getDraft = async () => null
    if (why === 'typed during create')
      m.createSession = (params) => {
        m.draft = 'Keep this'
        return create(params)
      }
    go(m)
    await waitFor(() => assert.match(m.txt(), /Keep your draft|Nothing was sent/))
    assert.equal(count(m, 'session.create'), why === 'typed during create' ? 1 : 0)
    assert.equal(count(m, 'open') + count(m, 'new') + count(m, 'insert'), 0)
    if (why.startsWith('typed')) assert.equal(m.draft, 'Keep this')
  })

// Desktop's empty-session hydration can resolve when only the stored ID has
// changed. The old runtime clears, the new one binds, then its editor mounts.
for (const outcome of [
  'late editor',
  'wrong runtime',
  'focus away and back',
  'typed',
  'busy',
  'project moved',
  'pane hidden',
])
  test('cold two-chat Continue: ' + outcome, async (t) => {
    const m = await pick(t),
      s = m.state,
      read = host.composer.getDraft
    let sid,
      reads = 0
    host.openSession = async (id, opts) => {
      assert.equal(opts.expectHistory, false)
      sid = id
      s.focusedStoredSessionId.set(id)
      s.activeSessionId.set(null)
      s.focusedSessionId.set(null)
    }
    host.composer.getDraft = async (id) => {
      assert.equal(id, sid)
      assert.equal(s.activeSessionId.get(), sid)
      assert.equal(s.focusedSessionId.get(), sid)
      reads++
      if (reads === 1) {
        if (outcome === 'typed') m.draft = 'My own text'
        if (outcome === 'project moved') m.created.get(sid).project_id = 'p_other'
        if (outcome === 'busy') s.busy = { get: () => true }
        return null
      }
      return read(id)
    }
    go(m)
    await waitFor(() => assert(sid))
    assert.equal(reads + count(m, 'insert'), 0)
    act(() => {
      if (outcome === 'wrong runtime') s.activeSessionId.set('other')
      if (outcome === 'focus away and back') {
        m.focus('proof')
        m.focus(sid)
      }
      if (outcome === 'pane hidden') m.visible.set(false)
      s.activeSessionId.set(sid)
      s.focusedSessionId.set(sid)
    })
    if (outcome === 'late editor') {
      await waitFor(() => assert.equal(count(m, 'insert'), 1))
      assert(reads >= 2)
      assert.deepEqual(m.draft.match(/@session:\S+/g), ['@session:default/venue', '@session:default/speaker'])
    } else {
      if (outcome !== 'pane hidden') await waitFor(() => assert.match(m.txt(), /Nothing was sent/))
      assert.equal(count(m, 'insert'), 0)
      assert.equal(m.draft, outcome === 'typed' ? 'My own text' : '')
    }
    assert.equal(count(m, 'session.create'), 1)
  })

test('first save goes to the clicked project once; the following blank is independent', async (t) => {
  const m = await pick(t)
  const source = m.projects[0],
    previous = m.projects[1].rows.map((s) => s.id)
  act(() => m.focus('proof'))
  go(m)
  await waitFor(() => assert.equal(count(m, 'insert'), 1))
  const id = m.state.focusedStoredSessionId.get()
  assert.equal(m.tree().scoped_session_ids.includes(id), false)
  act(() => m.firstSave(id, 'New project conversation'))
  await waitFor(() => assert(m.find('Open New project conversation')))
  const inProject = () =>
    m
      .tree()
      .projects.filter((p) => p.sessionIds.includes(id))
      .map((p) => p.id)
  assert.deepEqual(inProject(), [source.id])
  assert.deepEqual(
    m.projects[1].rows.map((s) => s.id),
    previous,
  )
  m.click('New chat')
  await waitFor(() => assert.equal(m.view.get(), 'new'))
  assert.equal(m.draft, '')
  assert.equal(count(m, 'session.create'), 1)
  assert.equal(count(m, 'new'), 1)
  assert.equal(count(m, 'session.mutate'), 0)
  assert.deepEqual(inProject(), [source.id])
})

for (const cause of [
  'unsupported',
  'old backend',
  'receipt',
  'owner',
  'missing',
  'hidden',
  'not empty',
  'parent',
  'ambiguous',
  'revision',
  'working',
  'different chat',
])
  test('no unfiled fallback, text, or retry: ' + cause, async (t) => {
    const m = await pick(t),
      create = m.createSession
    m.createSession = (params) => {
      if (cause === 'unsupported') throw Error('project_id unsupported')
      const snapshot = create(params)
      const row = m.created.get(snapshot.stored_session_id)
      if (cause === 'old backend') row.project_id = null
      if (cause === 'receipt') snapshot.stored_session_id = 'index'
      if (cause === 'owner') row.profile = 'other'
      if (cause === 'missing') m.created.clear()
      if (cause === 'hidden') row.hidden = true
      if (cause === 'not empty') row.message_count = 1
      if (cause === 'parent') row.parent_session_id = 'index'
      if (cause === 'ambiguous') m.created.set('another', { ...row })
      if (cause === 'revision') row.runtime_revision++
      if (cause === 'working') snapshot.running = true
      if (cause === 'different chat') {
        m.focus('proof')
        m.focus('index')
      }
      return snapshot
    }
    go(m)
    await waitFor(() => assert.match(m.txt(), /Nothing was sent/))
    for (const name of ['new', 'open', 'session.mutate', 'insert']) assert.equal(count(m, name), 0)
    assert.equal(count(m, 'session.create'), 1)
  })

for (const reason of ['manual move', 'different owner', 'focus returned', 'another send'])
  test('native selection changed while opening: ' + reason, async (t) => {
    const m = await pick(t),
      open = host.openSession
    host.openSession = async (id, opts) => {
      await open(id, opts)
      if (reason === 'manual move') m.created.get(id).project_id = 'p_studio'
      if (reason === 'different owner') m.change('elsewhere')
      if (reason === 'focus returned') {
        m.focus('proof')
        m.focus(id)
      }
      if (reason === 'another send') m.firstSave(id, 'Already used')
    }
    go(m)
    await waitFor(() => assert.equal(count(m, 'open'), 1))
    await waitFor(() => assert(reason === 'different owner' || m.txt().includes('Nothing was sent')))
    for (const name of ['new', 'session.mutate', 'insert']) assert.equal(count(m, name), 0)
    assert.equal(count(m, 'session.create'), 1)
  })