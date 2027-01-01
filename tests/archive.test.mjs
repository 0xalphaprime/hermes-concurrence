import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mount, ready, fireEvent, waitFor, act } from './mount.mjs'
import { deferred } from './sdk.mjs'
const writes = m => m.calls.filter(([k]) => k === 'projects.archive').map(([, p]) => p)
const start = m => m.click('Archive project: Product catalog')
const confirm = m => m.click('Confirm archive project')
const expected = restore => ({profile:'default',id:'p_catalog',restore})

test('project archive is deliberate, covers filtered siblings, hides native Home fallbacks and restores after remount', async t => {
  const m = await ready(mount(t))
  m.focus('solo')
  m.draft = 'Keep this draft'
  const count = m.rows().length
  m.click('Hold Product catalog')
  start(m)
  m.click('Cancel')
  assert.deepEqual(writes(m), [])
  fireEvent.change(m.ui.getByRole('searchbox'), {target:{value:'cover options'}})
  start(m)
  assert.match(m.txt(), /2 chats/)
  confirm(m)
  await waitFor(() => assert.match(m.txt(), /Project archived/))
  assert.deepEqual(writes(m), [expected(false)])
  assert(!m.txt().includes('Review cover options'))
  assert.equal(m.rows().length, count)
  assert.equal(m.draft,'Keep this draft')
  assert.equal(m.state.focusedStoredSessionId.get(),'solo')
  assert.deepEqual(m.projects.find(p => p.id === 'p_catalog').rows.map(r=>r.project_id),['p_catalog','p_catalog'])
  act(() => m.visible.set(false)); act(() => m.visible.set(true))
  await ready(m)
  assert(!m.txt().includes('Product catalog') && !m.txt().includes('Review cover options'))
  assert(m.find('Open Check the proposed rent increase'))
  m.click('Archived projects')
  await waitFor(() => assert(m.find('Restore Product catalog')))
  m.click('Restore Product catalog')
  await waitFor(() => assert.match(m.txt(), /Project restored/))
  assert(m.find('Open Review cover options'))
  assert.deepEqual(writes(m),[expected(false),expected(true)])
  assert(!m.calls.some(([k]) => ['session.mutate','session.resume','session.create','open'].includes(k)))
})

test('do not archive live work, changed membership, shared, active or folder projects', async t => {
  const m=await ready(mount(t))
  const inv=m.inventory
  const current=m.projects.find(p => p.id==='p_catalog')
  for (const reason of ['working','waiting','changed','shared','active','folder']) {
    start(m)
    const rows=current.rows.slice()
    if (reason==='changed') current.rows.pop()
    if (['working','waiting'].includes(reason)) m.waits.set('cover',reason)
    m.inventory=()=>{
      const list=inv(), p=list.projects.find(p=>p.id==='p_catalog')
      if (reason==='active') list.active_id=p.id
      if (reason==='shared') p.agents.push('other')
      if (reason==='folder') p.folders=['/tmp/example']
      return list
    }
    confirm(m)
    await waitFor(()=>assert.match(m.txt(),/Nothing changed/))
    assert.deepEqual(writes(m),[])
    m.waits.delete('cover'); current.rows=rows; m.inventory=inv
    m.click('Dismiss')
  }
})

test('missing receipt or failed native readback never replays an archive', async t => {
  const m=await ready(mount(t,(m,h)=>{
    const request=h.requestProfile
    h.requestProfile=async(r,k,p)=>{
      const result=await request(r,k,p)
      if (k==='projects.archive') m.projects.find(x=>x.id===p.id).archived=false
      return result
    }
  }))
  start(m); confirm(m)
  await waitFor(()=>assert.match(m.txt(), /Could not verify/))
  assert.deepEqual(writes(m),[expected(false)])
  assert(!m.txt().includes('Project archived'))
})

test('scope invalidation before dispatch cancels even after return',async t=>{
  const gate=deferred()
  const m=await ready(mount(t))
  const inv=m.inventory
  m.inventory=()=>gate.promise
  start(m); confirm(m)
  await waitFor(()=>assert(m.calls.some(([k])=>k==='projects.list')))
  act(()=>m.change('away'));act(()=>m.change('demo'))
  await ready(m)
  await act(async()=>gate.resolve(inv()))
  assert.deepEqual(writes(m),[])
  assert(!m.find('Confirm archive project'))
})