import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mount, ready, fireEvent, waitFor, act } from './mount.mjs'
import { deferred, row } from './sdk.mjs'
const populated = async (t) => {
  const m = await ready(mount(t))
  await waitFor(() => assert(m.find('Needs You 1') && m.find('Unread 2')))
  return m
}
test('compact pane, accurate counts; reveal folded results without changing read markers', async (t) => {
  const m = await populated(t)
  assert(!/intelligence|timeline|foundation|schedule a review/i.test(m.txt()))
  assert(m.find('Working 2'))
  assert(m.find('Multi-Chat 4'))
  m.click('Expand Spring conference')
  assert(!m.find('Open Floor plan'))
  m.click('Show all 19 chats')
  assert(m.find('Open Floor plan'))
  m.click('Show less')
  const input = m.ui.getByRole('searchbox')
  fireEvent.change(input, { target: { value: 'floor plan' } })
  assert(m.find('Open Floor plan'))
  assert(!m.txt().includes('Studio launch'))
  assert.equal(m.unread.size, 2)
  fireEvent.change(input, { target: { value: 'zzzz' } })
  assert.match(m.txt(), /No matches/)
  m.click('Clear search')
  assert(m.find('Expand Studio launch'))
})
test('local pin, hold and flag: protected fourth stays visible; reopen after hide', async (t) => {
  const m = await populated(t)
  m.click('Pin Spring conference')
  assert.equal(m.ui.container.querySelector('article strong').textContent, 'Spring conference')
  m.click('Expand Spring conference')
  m.click('Show all 19 chats')
  m.click('Flag Floor plan')
  m.click('Show less')
  assert(m.find('Open Floor plan'))
  m.click('Flagged 1')
  assert(!m.txt().includes('Field Summit'))
  m.click('All 6')
  m.click('Hold Field Summit')
  assert.equal(
    [...m.ui.container.querySelectorAll('.cc-projects article strong')].at(-1).textContent,
    'Field Summit',
  )
  m.click('Needs You 1')
  assert(m.find('Open Choose the venue'))
  assert(!JSON.stringify([...m.storage]).includes('Field Summit'))
  act(() => m.visible.set(false))
  assert(!m.txt().includes('Field Summit'))
  act(() => m.visible.set(true))
  await ready(m)
  await waitFor(() => assert(m.find('Unflag Floor plan')))
})
test('a real wait, another session working, two unread. Opening one clears only that sibling', async (t) => {
  const m = await populated(t)
  m.click('Needs You 1')
  m.click('Open Choose the venue')
  await waitFor(() => assert.equal(m.view.get(), 'venue'))
  act(() => {
    m.waits.delete('venue')
    m.emit('request.resolved')
  })
  await waitFor(() => assert(m.find('Needs You 0')))
  m.click('Working 2')
  assert(m.find('Open Compare catering estimates'))
  m.click('Unread 2')
  m.click('Open Speaker availability')
  await waitFor(() => assert(m.find('Unread 1')))
  assert.deepEqual([...m.unread], ['proof'])
  assert(m.find('Open Review the launch copy'))
  assert(!m.find('Open Speaker availability'))
})
test('Working frames the project and only its busy chat, or a standalone card, until work stops', async (t) => {
  const m = await populated(t)
  const card = (name) => m.find(name).closest('.cc-card')
  const row = (name) => m.find('Open ' + name).closest('.cc-row')
  const field = () => card('Pin Field Summit')
  const solo = () => card('Open Book a meeting room')
  assert(field().matches('.working.ask'), 'the waiting sibling keeps its rose cue')
  assert(row('Compare catering estimates').matches('.working'))
  assert(!row('Choose the venue').matches('.working'))
  assert(!row('Speaker availability').matches('.working'))
  assert(!solo().matches('.working'))
  assert(field().matches('.fresh'), 'unread stays independent of work and waiting')
  assert(card('Expand Studio launch').matches('.working'), 'starting counts, even when collapsed')
  m.click('Collapse Field Summit')
  assert(field().matches('.working'))
  act(() => {
    m.waits.set('solo', 'working')
    m.waits.set('costs', 'waiting')
    m.emit('message.start')
  })
  await waitFor(() => assert(solo().matches('.working')))
  assert(field().matches('.ask:not(.working)'))
  act(() => {
    m.waits.delete('solo')
    m.waits.delete('images')
    m.emit('message.complete')
  })
  await waitFor(() => assert(m.find('Working 0')))
  assert(!m.ui.container.querySelector('.working'))
  assert(card('Expand Studio launch').matches('.fresh'), 'unread survives work ending')
  assert.deepEqual([...m.unread], ['speaker', 'proof'])
  assert(!m.calls.some(([k]) => ['open', 'context', 'session.create', 'session.mutate'].includes(k)))
})
test('slow activity read cannot block another chat; A→B→A erases late activity', async (t) => {
  const job = deferred()
  const m = await ready(
    mount(t, (m) => {
      m.active = () => job.promise
    }),
  )
  m.click('Expand Studio launch')
  m.click('Open Organize product photos')
  await waitFor(() => assert.equal(m.view.get(), 'images'))
  act(() => m.change('away'))
  assert(!m.txt().includes('Field Summit'))
  m.active = () => ({ sessions: [] })
  act(() => m.change('demo'))
  await ready(m)
  await waitFor(() => assert(m.find('Needs You 0')))
  await act(async () =>
    job.resolve({
      sessions: [{ id: 'speaker', session_key: 'speaker', status: 'waiting', title: 'INTERNAL HIDDEN' }],
    }),
  )
  assert(m.find('Needs You 0'))
  assert(!m.txt().includes('HIDDEN'))
})
test('no status or read markers is unknown, not zero; no fallback writes', async (t) => {
  const m = await ready(
    mount(t, (m, h) => {
      h.listPersistedSessions = undefined
      m.active = () => Promise.reject(Error('Offline'))
    }),
  )
  await waitFor(() => assert.match(m.txt(), /unavailable/i))
  assert(!m.find('Unread 0'))
  assert(!m.find('Working 0'))
  assert(m.find('Expand Studio launch'))
})
test('visible project changes refresh, hidden observer stops, fresh first save lands once', async (t) => {
  const m = await populated(t)
  act(() => {
    m.focus(null)
    m.projects.at(-1).rows.push(row('first', 'My first save', null, 0))
    m.focus('first')
  })
  await waitFor(() => assert.equal(m.ui.getAllByRole('button', { name: 'Open My first save' }).length, 1))
  assert(!m.find('Chats'))
  act(() => m.visible.set(false))
  await waitFor(() => assert.equal(m.visible.get(), false))
  assert([...m.feeds.values()].every((f) => !f.size))
})
test('owner mismatch, cold error, denial, empty list', async (t) => {
  const m = mount(t, (m) => {
    m.state.focusedSessionProfile.set('outside')
  })
  assert.equal(m.calls.length, 0)
  assert(!m.txt().includes('Field Summit'))
  m.tree = () => {
    throw Object.assign(Error('private failure'), { status: 403 })
  }
  act(() => m.state.focusedSessionProfile.set('default'))
  await waitFor(() => assert(m.find('Retry')))
  assert(!m.txt().includes('private failure'))
  m.tree = () => ({ projects: [], scoped_session_ids: [] })
  m.click('Retry')
  await waitFor(() => assert.match(m.txt(), /No conversations/))
})
test('revoked access masks cached labels immediately, stale owner response cannot restore them', async (t) => {
  const m = await populated(t),
    old = m.tree
  m.tree = () => {
    throw Object.assign(new Error('never show this'), { status: 403 })
  }
  act(() => m.emit('projects.changed'))
  await waitFor(() => assert(m.find('Retry')))
  assert(!m.txt().includes('Field Summit'))
  assert(!m.txt().includes('never show this'))
  assert(!m.find('All 6'))
  m.tree = old
  m.click('Retry')
  await ready(m)
})
test('same-scope interruption stays read-only then expires from the last success', async (t) => {
  const m = await populated(t),
    old = m.tree
  const actual = Date.now
  try {
    m.tree = () => {
      throw Error('transient')
    }
    act(() => m.emit('projects.changed'))
    await waitFor(() => assert.match(m.txt(), /read only/))
    assert(m.find('Open Choose the venue').disabled)
    Date.now = () => actual() + 16000
    await act(async () => {
      await m.client.invalidateQueries({ predicate: (q) => q.queryKey.at(-1) === 'roster' })
    })
    await waitFor(() => assert(!m.txt().includes('Field Summit')))
  } finally {
    Date.now = actual
    m.tree = old
  }
  m.click('Retry')
  await ready(m)
})
test('a new saved turn refreshes a marker, initial loading is never interpreted as all clear', async (t) => {
  const wait = deferred(),
    m = mount(t, (m) => {
      const old = m.tree
      m.tree = async () => {
        await wait.promise
        return old()
      }
    })
  assert.match(m.txt(), /Opening conversations/)
  assert(!m.find('Needs You 0'))
  await act(async () => wait.resolve())
  await ready(m)
  await waitFor(() => assert(m.find('Unread 2')))
  act(() => {
    m.unread.add('index')
    m.emit('message.complete')
  })
  await waitFor(() => assert(m.find('Unread 3')))
})
test('a failed neighboring query and a stalled one never block opening a session', async (t) => {
  const m = await populated(t)
  const deferredJob = deferred()
  await act(async () => {
    m.client.fetchQuery({ queryKey: ['other-pane', 'slow'], queryFn: () => deferredJob.promise })
    await m.client
      .fetchQuery({ queryKey: ['other-pane', 'error'], queryFn: () => Promise.reject(Error('offline')) })
      .catch(() => null)
  })
  m.click('Open Choose the venue')
  await waitFor(() => assert.equal(m.view.get(), 'venue'))
  deferredJob.resolve(null)
})