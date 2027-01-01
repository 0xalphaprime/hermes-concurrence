import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mount, ready, waitFor, fireEvent, act } from './mount.mjs'
import { deferred, project } from './sdk.mjs'
const newName = 'Winter Retreat'
const submitted = (m) => m.calls.filter(([method]) => method === 'projects.create')
const begin = (m, name = newName) => {
  m.click('New project')
  const field = m.ui.getByRole('textbox', { name: 'Project name' })
  fireEvent.change(field, { target: { value: name } })
  return field
}
test('no helper request when native data covers all rows; secondary color is lavender', async (t) => {
  const m = await ready(mount(t))
  await waitFor(() => assert(m.find('Unread 2')))
  assert(!m.calls.some(([k]) => k === 'unread'))
  assert(m.ui.container.querySelector('style').textContent.includes('.cc-s4{color:var(--mint)}'))
})
test('new project creates one native empty project, reveals it, leaves focus and membership alone', async (t) => {
  const m = await ready(mount(t))
  const old = m.state.focusedStoredSessionId.get()
  const before = m.rows().map((r) => [r.id, r.project_id])
  m.click('Collapse Projects')
  begin(m, '  Winter Retreat ')
  m.click('Create project')
  await waitFor(() => assert(m.find('Collapse ' + newName)))
  assert.equal(submitted(m).length, 1)
  assert.deepEqual(submitted(m)[0][1], {
    profile: 'default',
    name: newName,
    agents: ['default'],
    folders: [],
    use: false,
  })
  assert.equal(m.state.focusedStoredSessionId.get(), old)
  assert.deepEqual(
    m.rows().map((r) => [r.id, r.project_id]),
    before,
  )
  assert(!m.calls.some(([k]) => ['session.mutate', 'open', 'new', 'insert'].includes(k)))
  assert.match(m.txt(), /No chats yet/)
  m.click('Manage Check the proposed rent increase')
  assert(m.ui.getByRole('option', { name: newName }))
})
test('project creation remains accessible with zero chats, or filters hiding every project', async (t) => {
  const m = mount(t, (m) => {
    m.projects.splice(0)
  })
  await waitFor(() => assert(m.find('New project')))
  begin(m)
  m.click('Create project')
  await waitFor(() => assert(m.find('Collapse ' + newName)))
  fireEvent.change(m.ui.getByRole('searchbox'), { target: { value: 'does not match' } })
  assert(m.find('New project'))
})
test('empty or reserved name, Escape, duplicate active or archived never write', async (t) => {
  const m = await ready(mount(t))
  const field = begin(m, '  ')
  assert(m.find('Create project').disabled)
  fireEvent.keyDown(field, { key: 'Escape' })
  assert(!m.find('Create project'))
  begin(m, 'Home')
  assert(m.find('Create project').disabled)
  m.click('Cancel')
  begin(m, ' ANNUAL  BUDGET ')
  m.click('Create project')
  await waitFor(() => assert.match(m.txt(), /already exists/))
  m.click('Cancel')
  m.projects.push(project('p_arch', 'Summer Retreat', [], { archived: true }))
  begin(m, 'summer retreat')
  m.click('Create project')
  await waitFor(() => assert.match(m.txt(), /archived/i))
  assert.equal(submitted(m).length, 0)
})
test('uncertain create is never repeated or reported as success without independent readback', async (t) => {
  const m = await ready(
    mount(t, (m) => {
      m.create = (p) => ({ project: { ...p, id: 'p_missing', archived: false } })
    }),
  )
  begin(m)
  m.click('Create project')
  await waitFor(() => assert.match(m.txt(), /Could not verify/))
  assert.equal(submitted(m).length, 1)
  assert(!m.find('Collapse ' + newName))
})
test('change away and back before create invalidates the original form', async (t) => {
  const hold = deferred()
  const m = await ready(
    mount(t, (m) => {
      m.inventory = () => hold.promise
    }),
  )
  begin(m)
  m.click('Create project')
  await waitFor(() => assert(m.calls.some(([k]) => k === 'projects.list')))
  act(() => m.change('away'))
  act(() => m.change('demo'))
  await ready(m)
  await act(async () => hold.resolve({ projects: [] }))
  assert.equal(submitted(m).length, 0)
  assert(!m.find('Create project'))
})