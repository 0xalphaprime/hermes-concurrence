import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mount, ready, act, waitFor, fireEvent, host } from './mount.mjs'
import { render } from '@testing-library/react'
import { setup, deferred } from './sdk.mjs'

const labs = 'studio',
  plen = 'research'
const names = { default: 'Default', [labs]: 'Studio', [plen]: 'Research' }
const tick = () => new Promise((resolve) => setTimeout(resolve, 15))
// One mounted pane. Three independent stores, deliberately identical IDs, one
// connection, the same focus atoms. Each backend rejects foreign operations.
async function lanes(t) {
  const owners = new Map()
  const m = mount(t, (base, bridge) => {
    owners.set('default', { api: base, client: { ...bridge } })
    for (const name of [labs, plen]) {
      const client = {},
        api = setup(name, client, base)
      api.projects[0].label = names[name] + ' project'
      api.rows()[0].title = names[name] + ' notes'
      owners.set(name, { api, client })
    }
    const chosen = () => owners.get(base.state.profile.get()).client
    base.routes = () =>
      [...owners.keys()].map((profile) => ({
        profile,
        targetProfile: profile,
        connectionId: 'demo',
        mode: 'remote',
      }))
    for (const method of ['requestProfile', 'listPersistedSessions', 'openSession', 'newChat'])
      bridge[method] = (...args) => chosen()[method](...args)
    bridge.composer = Object.fromEntries(
      ['insertText', 'getDraft', 'setDraft', 'submit'].map((k) => [
        k,
        (...args) => chosen().composer[k](...args),
      ]),
    )
    const original = base.rest
    base.helperRequests = []
    base.rest = (...args) => {
      base.helperRequests.push(base.state.profile.get())
      assert.equal(base.state.profile.get(), 'default', 'no foreign helper requests')
      return original(...args)
    }
  })
  t.after(() => {
    for (const { api } of owners.values()) assert.deepEqual(api.forbidden, [])
  })
  const api = (key) => owners.get(key).api
  const switchTo = (key, blank = false) =>
    act(() => {
      m.state.focusedSessionOwner.set({ connectionId: 'demo', profile: key })
      m.state.focusedSessionProfile.set(key)
      m.state.profile.set(key)
      if (owners.has(key)) api(key).focus(blank ? null : 'index')
    })
  const enter = async (key, blank) => {
    switchTo(key, blank)
    await waitFor(() =>
      assert(
        m.find('Collapse ' + api(key).projects[0].label) || m.find('Expand ' + api(key).projects[0].label),
      ),
    )
    await waitFor(() => assert(m.find('Working 2')))
    assert(m.ui.container.querySelector('.cc-brand').textContent.includes(names[key]))
  }
  await ready(m)
  return { m, api, owners, switchTo, enter }
}
const log = (a, k) => a.calls.filter(([op]) => op === k)
function startForm(m, label) {
  m.click('New project')
  const input = m.ui.getByRole('textbox', { name: 'Project name' })
  fireEvent.change(input, { target: { value: label } })
  m.click('Create project')
}
for (const key of [labs, plen]) {
  test(
    key +
      ': from an empty workspace create a native project, start inside it, save once and return to plain New chat',
    async (t) => {
      const { m, api, switchTo } = await lanes(t),
        a = api(key)
      a.projects.splice(0)
      switchTo(key, true)
      await waitFor(() => assert(m.find('New project')))
      assert(!m.txt().includes('Annual budget'))
      startForm(m, 'Fresh ideas')
      await waitFor(() => assert(m.find('Start chat in Fresh ideas')))
      const [, params] = log(a, 'projects.create')[0]
      assert.deepEqual(params, { profile: key, name: 'Fresh ideas', agents: [key], folders: [], use: false })
      assert(!m.find('New chat with context for Fresh ideas'))
      m.click('Start chat in Fresh ideas')
      await waitFor(() => assert.match(m.txt(), /Draft in Fresh ideas/))
      const id = m.state.focusedStoredSessionId.get()
      assert.equal(a.created.get(id).project_id, a.projects[0].id)
      assert.equal(log(a, 'session.create').length, 1)
      assert.equal(log(a, 'insert').length, 0)
      assert.equal(a.draft, '')
      act(() => a.firstSave(id, 'First idea'))
      await waitFor(() => assert(m.find('Open First idea')))
      assert.equal(a.tree().scoped_session_ids.length, 1)
      m.click('New chat')
      await waitFor(() => assert.equal(a.view.get(), 'new'))
      assert.equal(log(a, 'session.create').length, 1)
      assert.equal(log(m, 'projects.create').length, 0)
    },
  )
  test(
    key + ': open, continue with owned links, move and archive, never use another agent or the reader',
    async (t) => {
      const { m, api, enter } = await lanes(t),
        a = api(key),
        label = a.projects[0].label,
        note = a.rows()[0].title
      await enter(key)
      assert(!m.find('New chat with context for ' + label))
      assert(!m.txt().includes('Annual budget'))
      m.click('Open ' + note)
      await waitFor(() => assert.equal(a.view.get(), 'sales'))
      await waitFor(() => assert(!m.find('Continue ' + label)?.disabled))
      m.click('Continue ' + label)
      fireEvent.click(m.ui.getByRole('checkbox', { name: note }))
      m.click('Continue with 1 chat')
      await waitFor(() => assert.equal(log(a, 'insert').length, 1))
      assert.deepEqual(a.draft.match(/@session:\S+/g), ['@session:' + key + '/sales'])
      assert.equal(log(a, 'session.create')[0][1].profile, key)
      assert.equal(log(a, 'session.create')[0][1].project_id, 'p_field')
      assert.equal(log(a, 'open').at(-1)[2].route.targetProfile, key)
      m.click('Manage Check the proposed rent increase')
      fireEvent.change(m.ui.getByRole('combobox', { name: 'Move to' }), { target: { value: 'p_field' } })
      m.click('Move session')
      await waitFor(() => assert(m.txt().includes('Moved to ' + label)))
      assert.equal(a.rows().find((r) => r.id === 'solo').project_id, 'p_field')
      assert.equal(
        api('default')
          .rows()
          .find((r) => r.id === 'solo').project_id,
        null,
      )
      if (m.find('Show all 4 chats')) m.click('Show all 4 chats')
      m.click('Manage Check the proposed rent increase')
      m.click('Archive session')
      m.click('Confirm archive')
      await waitFor(() => assert.equal(a.archived.length, 1))
      assert.equal(log(a, 'session.mutate').length, 2)
      assert.equal(log(m, 'session.mutate').length, 0)
      assert.equal(log(a, 'unread').length, 0)
    },
  )
}

test('one pane, identical project and session IDs: search, filters and flags belong to the agent', async (t) => {
  const { m, api, enter, switchTo } = await lanes(t)
  await enter(labs)
  const note = api(labs).rows()[0].title
  m.click('Flag ' + note)
  m.click('Flagged 1')
  fireEvent.change(m.ui.getByRole('searchbox'), { target: { value: 'notes' } })
  assert(m.find('Unflag ' + note))
  await enter(plen)
  assert.equal(m.ui.getByRole('searchbox').value, '')
  assert(m.find('Flagged 0'))
  assert(m.find('Flag ' + api(plen).rows()[0].title))
  assert(!m.txt().includes(note))
  await enter('default')
  assert(!m.find('New chat with context for Annual budget'))
  assert(m.find('Expand Annual budget') || m.find('Collapse Annual budget'))
  assert(m.find('Flagged 0'))
  switchTo(labs)
  await waitFor(() => assert(m.find('Unflag ' + note)))
  assert.equal(m.ui.getByRole('searchbox').value, 'notes')
  assert.equal(m.find('Flagged 1').getAttribute('aria-pressed'), 'true')
  assert(!m.txt().includes('Annual budget'))
})

test('stale create preflight cannot write after Studio to Research to Studio on the same connection', async (t) => {
  const { m, api, enter } = await lanes(t),
    a = api(labs),
    d = deferred(),
    inventory = a.inventory()
  await enter(labs)
  let started = false
  a.inventory = () => {
    started = true
    return d.promise
  }
  startForm(m, 'Stale request')
  await waitFor(() => assert(started))
  await enter(plen)
  await enter(labs)
  await act(async () => {
    d.resolve(inventory)
    await tick()
  })
  for (const key of Object.keys(names)) assert.equal(log(api(key), 'projects.create').length, 0)
  assert(!m.ui.queryByRole('textbox', { name: 'Project name' }))
})

test('a late session receipt never opens or fills the new agent’s composer', async (t) => {
  const { m, api, enter } = await lanes(t),
    a = api(labs),
    d = deferred(),
    create = a.createSession
  await enter(labs)
  let receipt
  a.createSession = (params) => {
    receipt = create(params)
    return d.promise
  }
  m.click('Continue ' + a.projects[0].label)
  fireEvent.click(m.ui.getByRole('checkbox', { name: a.rows()[0].title }))
  m.click('Continue with 1 chat')
  await waitFor(() => assert(receipt))
  await enter(plen)
  api(plen).draft = 'already typing'
  await act(async () => {
    d.resolve(receipt)
    await tick()
  })
  for (const key of Object.keys(names)) {
    assert.equal(log(api(key), 'open').length, 0)
    assert.equal(log(api(key), 'insert').length, 0)
  }
  assert.equal(api(plen).draft, 'already typing')
  assert.equal(log(a, 'session.create').length, 1)
})

test('unsupported agent and a misdirected route are never replaced with default', async (t) => {
  const { m, api, switchTo } = await lanes(t),
    routes = m.routes
  const before = log(m, 'projects.tree').length
  m.routes = () => routes().map((r) => (r.profile === labs ? { ...r, targetProfile: 'default' } : r))
  switchTo(labs)
  await waitFor(() => assert(m.find('Retry')))
  assert(!m.txt().includes('Annual budget'))
  assert.equal(log(api(labs), 'projects.tree').length, 0)
  switchTo('unsupported-agent')
  await waitFor(() => assert.match(m.txt(), /Select a supported agent/))
  assert(!m.find('New project'))
  assert(!m.defs.find((d) => d.id === 'switch').data.render({ connectionId: 'demo', profile: 'unsupported-agent' }))
  assert.equal(log(m, 'projects.tree').length, before)
})

test('missing secondary markers never consult the Default helper', async (t) => {
  const { m, owners, enter } = await lanes(t)
  for (const key of [labs, plen]) {
    let seen = false
    owners.get(key).client.listPersistedSessions = async () => {
      seen = true
      return { sessions: [] }
    }
    await enter(key)
    await waitFor(() => assert(seen))
    assert(!m.helperRequests.length)
  }
})

test('a first chat never replaces an unsent blank draft', async (t) => {
  const { m, api, enter } = await lanes(t),
    a = api(plen)
  await enter(plen, true)
  a.draft = 'Work in progress'
  startForm(m, 'Draft check')
  await waitFor(() => assert(m.find('Start chat in Draft check')))
  m.click('Start chat in Draft check')
  await waitFor(() => assert.match(m.txt(), /Keep your draft/))
  assert.equal(a.draft, 'Work in progress')
  assert.equal(log(a, 'session.create').length, 0)
  assert.equal(log(a, 'open').length, 0)
})

test('already expanded agent headers track blank-to-blank switches without a host repaint', async (t) => {
  const { m, switchTo } = await lanes(t)
  act(() => m.visible.set(false))
  const header = m.defs.find((d) => d.id === 'switch').data.render
  const panels = Object.keys(names).map((profile) => {
    const ui = render(header({ connectionId: 'demo', profile }))
    t.after(ui.unmount)
    return { profile, ui }
  })
  for (const key of ['default', labs, plen, 'unsupported-agent', labs]) {
    switchTo(key, true)
    const visible = panels.filter(({ ui }) => ui.container.querySelector('button')).map((p) => p.profile)
    assert.deepEqual(visible, names[key] ? [key] : [])
  }
  const target = panels.find(({ profile }) => profile === labs)
  fireEvent.click(target.ui.container.querySelector('button'))
  await waitFor(() => assert.equal(m.ui.container.querySelector('.cc-owner')?.textContent, names[labs]))
})

const selector = (m) => m.ui.getByRole('combobox', { name: 'Switch agent' })
const chooseAgent = (m, key) => fireEvent.change(selector(m), { target: { value: key } })
function useNativeSwitch({ owners, m }) {
  const switched = []
  host.newChat = async (route) => {
    switched.push({ ...route })
    assert.equal(route.connectionId, 'demo')
    assert.equal(route.profile, route.targetProfile)
    const owner = route.profile
    m.state.focusedSessionOwner.set({ connectionId: 'demo', profile: owner })
    m.state.focusedSessionProfile.set(owner)
    m.state.profile.set(owner)
    await owners.get(owner).client.newChat(route)
  }
  return switched
}
test('header dropdown changes only the native agent, then Continue targets the new agent from blank', async (t) => {
  const app = await lanes(t),
    { m, api } = app,
    switched = useNativeSwitch(app)
  assert.deepEqual(
    [...selector(m).options].map((o) => [o.value, o.textContent]),
    Object.entries(names),
  )
  const label = () => m.ui.container.querySelector('.cc-owner')?.textContent
  for (const key of [labs, plen, 'default', labs]) {
    chooseAgent(m, key)
    await waitFor(() => assert.equal(label(), names[key]))
    await waitFor(() => assert(m.find('Continue ' + api(key).projects[0].label)))
    assert.equal(selector(m).value, key)
    assert.equal(m.state.focusedStoredSessionId.get(), null)
    assert.equal(log(api(key), 'session.create').length, 0)
    assert.equal(m.txt().includes('Annual budget'), key === 'default')
  }
  assert.deepEqual(
    switched.map((s) => s.profile),
    [labs, plen, 'default', labs],
  )
  const a = api(labs)
  m.click('Continue ' + a.projects[0].label)
  assert(selector(m).disabled)
  for (const row of a.projects[0].rows.slice(0, 2))
    fireEvent.click(m.ui.getByRole('checkbox', { name: row.title }))
  m.click('Continue with 2 chats')
  await waitFor(() => assert.equal(log(a, 'insert').length, 1))
  assert.deepEqual(a.draft.match(/@session:\S+/g), [
    '@session:studio/sales',
    '@session:studio/costs',
  ])
  assert.equal(log(a, 'session.create')[0][1].project_id, 'p_field')
  assert.equal(log(m, 'session.create').length + log(api(plen), 'session.create').length, 0)
  assert.equal(api(plen).draft + m.draft, '')
})
for (const late of [false,true]) test(`saved Default draft survives agent switch, late=${late}`, async t => {
  const app = await lanes(t)
  const {m, api, owners} = app
  const switched = useNativeSwitch(app)
  // Model Desktop's native session-keyed stash, not a plugin copy of the draft.
  const saved = new Map()
  const nativeNew = host.newChat
  host.newChat = async route => {
    const owner = m.state.profile.get(), id = m.state.focusedStoredSessionId.get()
    if (id) saved.set(owner + '/' + id, api(owner).draft)
    await nativeNew(route)
  }
  const nativeOpen = host.openSession
  host.openSession = async (id, opts) => {
    await nativeOpen(id,opts)
    api(opts.route.profile).draft = saved.get(opts.route.profile + '/' + id) ?? ''
  }
  const routes = m.routes, gate = deferred()
  if (late) m.routes = () => gate.promise
  else m.draft = 'Keep mine'
  chooseAgent(m,labs)
  if (late) {
    m.draft = 'Keep mine'
    m.routes = routes
    gate.resolve(routes())
  }
  await waitFor(() => assert.equal(selector(m).value,labs))
  assert.equal(api(labs).draft,'')
  await waitFor(() => assert(m.find('Expand Product catalog')))
  chooseAgent(m,'default')
  await waitFor(() => assert.equal(selector(m).value,'default'))
  await waitFor(() => assert(m.find('Expand Product catalog')))
  m.click('Expand Product catalog')
  m.click('Open Check the index')
  await waitFor(() => assert.equal(m.draft,'Keep mine'))
  assert.equal(switched.length,2)
  for (const {api:a} of owners.values())
    assert(!a.calls.some(([k])=>['insert','submit','send','session.create'].includes(k)))
})
for (const why of [
  'typed blank',
  'unmounted',
  'duplicate',
  'mismatch',
  'another connection',
  'focus ABA',
  'owner ABA',
  'late typing in blank',
  'ignored',
])
  test('agent switch stops safely: ' + why, async (t) => {
    const app = await lanes(t),
      { m, switchTo } = app,
      switched = useNativeSwitch(app),
      routes = m.routes,
      d = deferred()
    if (why.endsWith('blank')) act(() => m.focus(null))
    if (why.startsWith('typed')) m.draft = 'Keep mine'
    if (why === 'unmounted') host.composer.getDraft = async () => null
    if (why === 'duplicate') m.routes = () => [...routes(), routes()[1]]
    if (why === 'mismatch')
      m.routes = () => routes().map((r) => (r.profile === labs ? { ...r, targetProfile: 'default' } : r))
    if (why === 'another connection')
      m.routes = () => routes().map((r) => (r.profile === labs ? { ...r, connectionId: 'different' } : r))
    if (why === 'ignored') host.newChat = async () => {}
    if (why.endsWith('ABA') || why === 'late typing in blank') m.routes = () => d.promise
    chooseAgent(m, labs)
    if (why === 'focus ABA')
      act(() => {
        m.focus('other')
        m.focus('index')
      })
    if (why === 'owner ABA') {
      switchTo(plen)
      switchTo('default')
    }
    if (why === 'late typing in blank') m.draft = 'Keep mine'
    m.routes = routes
    await act(async () => {
      d.resolve(routes())
      await tick()
    })
    if (why !== 'owner ABA')
      await waitFor(() => assert.match(m.txt(), /draft|could not switch|could not verify|changed/i))
    assert.deepEqual(switched, [])
    assert.equal(selector(m).value, 'default')
    assert.equal(m.draft, why.startsWith('typed') || why === 'late typing in blank' ? 'Keep mine' : '')
    assert.equal(log(m, 'session.create').length, 0)
  })