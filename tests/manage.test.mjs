import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mount, ready, waitFor, fireEvent, act } from './mount.mjs'
import { project, deferred } from './sdk.mjs'
const chat = 'Book a meeting room'
const mutations = (m) => m.calls.filter(([k]) => k === 'session.mutate').map((x) => x[1])
const pane = async (t, f) => {
  const m = await ready(mount(t, f))
  await waitFor(() => assert(m.find('Working 2')))
  return m
}
const pick = (m, name, id) => {
  m.click('Manage ' + name)
  fireEvent.change(m.ui.getByRole('combobox', { name: 'Move to' }), { target: { value: id } })
}
const loc = (m, name) =>
  m
    .find('Open ' + name)
    ?.closest('article')
    ?.querySelector('.cc-toggle strong')?.textContent

function newDestination(m, name, title = chat) {
  m.click('Manage ' + title)
  const option = m.ui.getByRole('option', { name: '+ New project…' })
  fireEvent.change(option.parentElement, { target: { value: option.value } })
  fireEvent.change(m.ui.getByRole('textbox', { name: 'Project name' }), { target: { value: name } })
}
const creates = m => m.calls.filter(([k]) => k === 'projects.create').length
for (const title of [chat, 'Review the launch copy'])
  test('Move to a new project from ' + title, async t => {
    const m = await pane(t)
    const focus = m.state.focusedStoredSessionId.get()
    if (title !== chat && m.find('Expand Studio launch')) m.click('Expand Studio launch')
    newDestination(m, '  Logistics  ', title)
    assert.equal(creates(m), 0)
    m.click('Create & move')
    await waitFor(() => assert.equal(loc(m, title), 'Logistics'))
    assert.equal(creates(m), 1)
    assert.equal(mutations(m).length, 1)
    assert.equal(m.state.focusedStoredSessionId.get(), focus)
  })
test('duplicate destination and cancel leave chat alone', async t => {
  const m = await pane(t)
  newDestination(m, 'Field Summit')
  m.click('Create & move')
  await waitFor(() => assert.match(m.txt(), /already exists/))
  m.click('Back')
  assert(m.find('Move session').disabled)
  assert.equal(creates(m) + mutations(m).length, 0)
})
test('move failure keeps verified new project without retry', async t => {
  const m = await pane(t, s => { s.mutate = () => { throw Error('lost reply') } })
  newDestination(m, 'Logistics')
  m.click('Create & move')
  await waitFor(() => assert.match(m.txt(), /Created Logistics.*could not verify the move/i))
  assert.equal(creates(m), 1)
  assert.equal(mutations(m).length, 1)
  assert(m.find('Open ' + chat))
})

test('section boundary survives newer, pinned and held items, search and folding', async (t) => {
  const m = await pane(t, (m) => {
    m.projects.at(-1).rows[0].last_active = Date.now() / 1000 + 100
  })
  m.click('Pin ' + chat)
  m.click('Hold Field Summit')
  const groups = () =>
    [...m.ui.container.querySelectorAll('.cc-group')].map((g) => g.getAttribute('aria-label'))
  assert.deepEqual(groups(), ['Projects', 'Chats'])
  assert.equal(m.ui.container.querySelector('.cc-chats-list article strong').textContent, chat)
  assert(m.ui.container.querySelector('article .cc-toggle'))
  m.click('Collapse Projects')
  assert(!m.find('Expand Studio launch'))
  assert(m.find('Open ' + chat))
  fireEvent.change(m.ui.getByRole('searchbox'), { target: { value: 'review' } })
  assert(m.find('Open Review the launch copy'))
  m.click('Clear search')
  m.click('Expand Projects')
  m.click('Collapse Chats')
  assert(!m.find('Open ' + chat))
  assert.equal(mutations(m).length, 0)
})

test('one session goes Chats → empty project → second project → Chats, retaining flag', async (t) => {
  const m = await pane(t, (m) => m.projects.push(project('p_empty', 'Empty project', [])))
  m.click('Flag ' + chat)
  for (const [id, name] of [
    ['p_empty', 'Empty project'],
    ['p_studio', 'Studio launch'],
    ['__chats__', undefined],
  ]) {
    pick(m, chat, id)
    m.click('Move session')
    await waitFor(() => assert.match(m.txt(), new RegExp('Moved to ' + (name || 'Chats') + '\\.')))
    if (name && m.find('Expand ' + name)) m.click('Expand ' + name)
    if (!name && m.find('Expand Chats')) m.click('Expand Chats')
    assert.equal(loc(m, chat), name)
    assert(m.find('Unflag ' + chat))
    assert.equal(m.rows().filter((r) => r.id === 'solo').length, 1)
  }
  const writes = mutations(m)
  assert.deepEqual(
    writes.map((x) => [x.session_id, x.expected_revision]),
    [
      ['solo', 4],
      ['solo', 5],
      ['solo', 6],
    ],
  )
  assert.equal(new Set(writes.map((x) => x.request_id)).size, 3)
  assert.deepEqual(
    writes.map((x) => x.payload),
    [
      { project_membership: { state: 'assigned', project_id: 'p_empty' } },
      { project_membership: { state: 'assigned', project_id: 'p_studio' } },
      { project_membership: { state: 'detached' } },
    ],
  )
  assert(!m.calls.some(([k]) => ['new', 'open', 'insert', 'session.resume'].includes(k)))
})

test('archive is confirmed, not delete, survives remount, leaves neighbor intact', async (t) => {
  const m = await pane(t)
  const name = 'Speaker availability'
  m.click('Manage ' + name)
  m.click('Archive session')
  m.click('Cancel')
  assert.equal(mutations(m).length, 0)
  m.click('Manage ' + name)
  m.click('Archive session')
  m.click('Confirm archive')
  await waitFor(() => assert.match(m.txt(), /Archived\./))
  assert.deepEqual(
    mutations(m).map((p) => p.payload),
    [{ archived: true, pinned: false }],
  )
  assert.deepEqual(
    m.archived.map((s) => s.id),
    ['speaker'],
  )
  assert(!m.find('Open ' + name))
  act(() => m.visible.set(false))
  act(() => m.visible.set(true))
  await ready(m)
  await waitFor(() => assert(m.find('Open Choose the venue')))
  assert(!m.txt().includes(name))
  assert(m.find('Open Compare catering estimates'))
})

test('busy and waiting are protected; stale destination and new activity stop a commit', async (t) => {
  const m = await pane(t)
  for (const title of ['Choose the venue', 'Compare catering estimates']) {
    m.click('Manage ' + title)
    assert(!m.find('Archive session') || m.find('Archive session').disabled)
    m.click('Cancel')
  }
  pick(m, chat, 'p_studio')
  m.projects[1].label = 'Renamed'
  m.click('Move session')
  await waitFor(() => assert.match(m.txt(), /Nothing changed/))
  m.click('Manage ' + chat)
  m.click('Archive session')
  m.waits.set('solo', 'working')
  m.click('Confirm archive')
  await waitFor(() => assert.match(m.txt(), /Nothing changed/))
  assert.equal(mutations(m).length, 0)
})

test('older chat needs explicit open; only a focused, history-free snapshot is permitted', async (t) => {
  const m = await pane(t, (m, h) => {
    const orig = h.listPersistedSessions
    h.listPersistedSessions = async (...args) => ({
      sessions: (await orig(...args)).sessions.filter((r) => r.id !== 'solo'),
    })
  })
  m.click('Manage ' + chat)
  assert(m.find('Open to manage'))
  assert(!m.calls.some(([k]) => k === 'session.resume'))
  m.click('Open to manage')
  await waitFor(() => assert(m.find('Archive session')))
  m.click('Archive session')
  m.click('Confirm archive')
  await waitFor(() => assert.match(m.txt(), /Archived\./))
  assert.deepEqual(
    m.calls.filter(([k]) => k === 'session.resume').map((x) => x[1]),
    [{ session_id: 'solo', omit_messages: true }],
  )
  assert.equal(mutations(m)[0].expected_revision, 4)
})

test('switching owner during preflight never applies even when the original owner returns', async (t) => {
  const m = await pane(t),
    hold = deferred(),
    orig = m.tree
  pick(m, chat, 'p_field')
  m.tree = async () => {
    await hold.promise
    return orig()
  }
  m.click('Move session')
  act(() => m.change('other'))
  act(() => m.change('demo'))
  await act(async () => hold.resolve())
  await ready(m)
  assert.equal(mutations(m).length, 0)
})

test('double click, timeout or incorrect readback cannot announce success or retry', async (t) => {
  const m = await pane(t)
  m.mutate = (p) => ({
    session_id: p.session_id,
    operation: 'sidebar',
    revision: 5,
    project_id: 'p_field',
    ...p.payload,
  })
  pick(m, chat, 'p_field')
  const move = m.find('Move session')
  fireEvent.click(move)
  fireEvent.click(move)
  await waitFor(() => assert.match(m.txt(), /Could not verify/))
  assert.doesNotMatch(m.txt(), /Moved to/)
  assert.equal(mutations(m).length, 1)
  m.mutate = () => {
    throw Error('private timeout')
  }
  m.click('Manage ' + chat)
  m.click('Archive session')
  m.click('Confirm archive')
  await waitFor(() => assert.match(m.txt(), /Could not verify/))
  assert.equal(mutations(m).length, 2)
  assert.doesNotMatch(m.txt(), /private timeout|Archived\./)
})

test('up/down adjust local order inside a project or Chats, survive a reopen, and reset without native writes', async (t) => {
  const m = await pane(t)
  const names = (sel) =>
    [...m.ui.container.querySelectorAll(sel + ' .cc-open')].map((n) =>
      n.getAttribute('aria-label').slice(5),
    )
  const group = '.cc-projects article:first-child'
  const single = '.cc-chats-list'
  const a = names(group),
    b = names(single)
  m.click('Manage Speaker availability')
  m.click('Move up')
  assert.deepEqual(names(group), [a[0], a[2], a[1]])
  m.click('Manage ' + chat)
  m.click('Move down')
  assert.deepEqual(names(single), [b[1], b[0]])
  act(() => m.visible.set(false))
  act(() => m.visible.set(true))
  await ready(m)
  await waitFor(() => assert.deepEqual(names(group), [a[0], a[2], a[1]]))
  assert.deepEqual(names(single), [b[1], b[0]])
  m.click('Manage ' + chat)
  m.click('Reset session order')
  assert.deepEqual(names(single), b)
  assert.equal(mutations(m).length, 0)
  assert(!JSON.stringify([...m.storage]).includes(chat))
})

test('no write when an older snapshot points at a different chat or omits revision', async (t) => {
  const m = await pane(t, (m, h) => {
    const request = h.requestProfile
    h.listPersistedSessions = async () => ({ sessions: [] })
    h.requestProfile = async (...args) =>
      args[1] === 'session.resume'
        ? {
            session_id: 'solo2',
            stored_session_id: 'solo2',
            messages_omitted: true,
            running: false,
            revision: 10,
          }
        : request(...args)
    m.focus('solo')
  })
  m.click('Manage ' + chat)
  m.click('Archive session')
  m.click('Confirm archive')
  await waitFor(() => assert.match(m.txt(), /Nothing changed/))
  assert.equal(mutations(m).length, 0)
})

test('archive must disappear in the authoritative index as well as the receipt', async (t) => {
  const m = await pane(t)
  m.mutate = (p) => ({ session_id: p.session_id, operation: 'sidebar', revision: 5, ...p.payload })
  m.click('Manage ' + chat)
  m.click('Archive session')
  m.click('Confirm archive')
  await waitFor(() => assert.match(m.txt(), /Could not verify/))
  assert(m.find('Open ' + chat))
  assert.equal(mutations(m).length, 1)
})