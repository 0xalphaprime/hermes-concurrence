import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mount, ready, waitFor, act } from './mount.mjs'
const reads = (m) => m.calls.filter(([event]) => event === 'session.mutate').map(([,args]) => args)
const setup = async (t, init) => {
  const m = await ready(mount(t, (m,h) => { m.unread.clear(); init?.(m,h) }))
  await waitFor(() => assert(m.find('Unread 0') && m.find('Working 2')))
  return m
}
test('native-only finish while folded lights the project and exact row, counts once and clears just that one', async (t) => {
  const m = await setup(t)
  m.click('Collapse Field Summit')
  const parent = () => m.find('Expand Field Summit').closest('article')
  assert(!parent().classList.contains('fresh'))
  act(() => { m.waits.delete('costs'); m.emit('message.complete'); m.dot('costs') })
  await waitFor(() => assert.equal(parent().querySelector('.cc-s2')?.textContent, '1 Unread'), {timeout:550})
  assert(parent().matches('.ask.fresh'))
  assert(m.find('Unread 1'))
  assert(!m.find('Open Compare catering estimates'))
  m.click('Expand Field Summit')
  const btn = m.find('Open Compare catering estimates')
  assert(btn.closest('.cc-row').matches('.fresh'))
  assert.match(btn.textContent,/Unread/)
  assert(!m.find('Open Speaker availability').closest('.cc-row').matches('.fresh'))
  assert(btn.querySelector('.cc-dot'))
  act(() => { m.unread.add('speaker'); m.dot('speaker'); m.emit('sessions.changed') })
  await waitFor(() => assert(m.find('Unread 2')))
  m.click('Unread 2')
  m.click('Open Compare catering estimates')
  await waitFor(() => assert(m.find('Unread 1')))
  assert(m.find('Open Speaker availability'))
  assert(!m.find('Open Compare catering estimates'))
  assert.equal(reads(m).length,0)
})
test('native finish survives a folded section, filtering and remount; wrong owner and unknown tip excluded', async (t) => {
  const m = await setup(t)
  m.click('Collapse Projects')
  act(() => { m.dot('missing'); m.dot('costs', true, 'other'); m.dot('cover') })
  await waitFor(() => assert(m.find('Unread 1')))
  act(() => m.visible.set(false))
  assert(!m.find('Unread 1'))
  act(() => m.visible.set(true))
  await waitFor(() => assert(m.find('Unread 1')))
  m.click('Unread 1')
  assert(m.find('Open Review cover options'))
  act(() => m.dot('solo'))
  await waitFor(() => assert(m.find('Unread 2')))
  assert(m.find('Open Book a meeting room'))
  act(() => m.dot('cover', false))
  await waitFor(() => assert(m.find('Unread 1')))
  assert(!m.find('Open Review cover options'))
  assert.equal(reads(m).length,0)
})
test('an old durable flag surviving history paint is acknowledged once, not resurrected after refresh', async (t) => {
  const m = await ready(mount(t, m => {m.staleOpen = true}))
  await waitFor(() => assert(m.find('Unread 2')))
  m.click('Unread 2')
  assert.deepEqual(reads(m),[])
  m.click('Open Speaker availability')
  await waitFor(() => assert(m.find('Unread 1')), {timeout:2000})
  assert(m.find('Open Review the launch copy'))
  const [read] = reads(m)
  assert.equal(read.session_id,'speaker')
  assert.deepEqual(read.payload, {unread:false})
  assert.equal(read.expected_revision,4)
  const opts = m.calls.find(([k]) => k==='open')[2]
  assert(opts.awaitHydration && opts.expectHistory)
  assert.deepEqual([...m.unread], ['proof'])
  act(() => m.emit('sessions.changed'))
  act(() => m.visible.set(false))
  act(() => m.visible.set(true))
  await ready(m)
  await waitFor(() => assert(m.find('Unread 1')))
  assert.equal(reads(m).length,1)
  act(() => {m.focus('index');m.dot('speaker');m.emit('message.complete')})
  await waitFor(() => assert(m.find('Unread 2')))
})
test('no persisted write after a failed open or changed target, and never on a passive refresh', async (t) => {
  const m = await ready(mount(t, (m,h) => {
    m.staleOpen = true
    const original = h.openSession
    h.openSession = async (id, opts) => {
      if (id === 'proof') throw Error('offline')
      await original(id,opts)
      m.rows().find(r => r.id === id).message_count++
    }
  }))
  await waitFor(() => assert(m.find('Unread 2')))
  m.click('Unread 2')
  m.click('Open Review the launch copy')
  await waitFor(() => assert.match(m.txt(), /could not open/))
  await waitFor(() => assert(!m.find('Open Speaker availability').disabled))
  m.click('Open Speaker availability')
  await waitFor(() => assert.equal(m.view.get(),'speaker'))
  await act(async () => { m.emit('sessions.changed'); await new Promise(r => setTimeout(r, 840)) })
  assert.equal(reads(m).length,0)
  assert(m.find('Unread 2'))
})

test('outside Recents: unknown markers stay unmodified without a companion', async (t) => {
  const m = await ready(mount(t, (m,h) => {
    m.staleOpen = true
    const list = h.listPersistedSessions
    h.listPersistedSessions = async (...args) => {
      const page = await list(...args)
      return {sessions: page.sessions.filter((r) => r.id !== 'speaker')}
    }
  }))
  await waitFor(() => assert(m.find('Unread 1+')))
  assert(!m.calls.some(([k]) => k === 'session.resume'))
  m.click('Open Speaker availability')
  await waitFor(() => assert.equal(m.view.get(),'speaker'))
  await act(async () => { await new Promise(r => setTimeout(r, 510)) })
  assert(m.find('Unread 1+'))
  assert.deepEqual(reads(m), [])
  assert(!m.calls.some(([k]) => k === 'ack'))
  assert(m.unread.has('speaker'))
})

test('leaving and returning or starting a new turn during acknowledgement never clears a saved flag', async (t) => {
  const m = await ready(mount(t, m => { m.staleOpen = true }))
  await waitFor(() => assert(m.find('Unread 2') && m.find('Working 2')))
  m.click('Open Speaker availability')
  await waitFor(() => assert.equal(m.view.get(), 'speaker'))
  act(() => { m.focus('index'); m.focus('speaker') })
  await act(async () => { await new Promise(r => setTimeout(r, 510)) })
  m.click('Unread 2')
  m.click('Open Review the launch copy')
  await waitFor(() => assert.equal(m.view.get(), 'proof'))
  act(() => { m.waits.set('proof', 'working'); m.emit('message.start') })
  await act(async () => { await new Promise(r => setTimeout(r, 620)) })
  assert.equal(reads(m).length, 0)
  assert(m.find('Unread 2'))
})