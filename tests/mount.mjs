import { JSDOM } from 'jsdom'
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'
const { window } = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
  url: 'https://fixture.invalid/',
  pretendToBeVisual: true,
})
for (const k of [
  'document',
  'window',
  'HTMLElement',
  'Element',
  'Node',
  'MutationObserver',
  'Event',
  'getComputedStyle',
])
  globalThis[k] = window[k]
registerHooks({
  // Exercise an explicit three-profile installation only in the switch tests.
  load(url, context, next) {
    const mod = next(url, context)
    if (!process.argv[1]?.endsWith('/lanes.test.mjs') || url !== new URL('../desktop/plugin.js', import.meta.url).href) return mod
    const source = mod.source.toString().replace("[['default', 'Default']]", "[['default', 'Default'], ['studio', 'Studio'], ['research', 'Research']]")
    return { ...mod, source }
  },
  resolve(s, c, next) {
    return s === '@hermes/plugin-sdk'
      ? { url: new URL('sdk.mjs', import.meta.url).href, shortCircuit: true }
      : next(s, c)
  },
})
const React = await import('react'),
  { render, fireEvent, waitFor, act } = await import('@testing-library/react'),
  { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
const { setup, host } = await import('./sdk.mjs'),
  { default: plugin } = await import('../desktop/plugin.js')
export { fireEvent, waitFor, act, host }
export const ready = async (m) => {
  await waitFor(() => assert(m.find('Expand Annual budget') || m.find('Collapse Annual budget')))
  return m
}
export function mount(t, alter = () => {}) {
  const m = setup(),
    defs = [],
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  alter(m, host)
  plugin.register({ rest: m.rest, storage: m.storageApi, register: (x) => defs.push(x) })
  assert.equal(plugin.id, 'concurrence')
  assert.equal(plugin.defaultEnabled, false)
  assert.equal(defs.filter((d) => d.area === 'panes').length, 1)
  const pane = defs.find((d) => d.area === 'panes')
  assert.equal(pane.data.dock.pane, 'sessions')
  const ui = render(React.createElement(QueryClientProvider, { client }, pane.render()))
  const find = (name) => ui.queryByRole('button', { name }),
    click = (name) => fireEvent.click(ui.getByRole('button', { name }))
  const close = () => {
    ui.unmount()
    client.clear()
    assert.deepEqual(m.forbidden, [])
    assert([...m.feeds.values()].every((f) => !f.size))
  }
  t?.after(close)
  return Object.assign(m, { ui, client, find, click, close, defs, txt: () => ui.container.textContent })
}