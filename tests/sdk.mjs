// In-memory host for the mounted tests and offline trial only. No transport.
import { atom } from 'nanostores'
import React from 'react'
export { useStore as useValue } from '@nanostores/react'
export { useQuery, useQueryClient } from '@tanstack/react-query'
export const PALETTE_AREA = 'palette',
  SIDEBAR_PROFILE_GROUP_HEADER_AREA = 'header',
  PANES_AREA = 'panes'
export const useI18n = () => ({ t: { sidebar: { row: { finishedUnread: 'Finished — unread' } } } })
// Desktop can light a finished dot without changing the server's read watermark.
export function ackStoredSessionId(id, profile, connection) {
  host.ack(id, profile, connection)
}
export function SessionStatusDot({ storedSessionId, logicalSessionId, ownerMarker, className }) {
  const a = host.state.finished
  const active = React.useSyncExternalStore(a.listen, a.get)
  const hit = [storedSessionId, logicalSessionId].some((id) =>
    active.has(JSON.stringify([ownerMarker.connectionId, ownerMarker.profile, id])))
  return React.createElement('span', {className}, React.createElement('span', hit
    ? {role:'status', 'aria-label':'Finished — unread', style:{display:'block',backgroundColor:'var(--ui-success)',width:6,height:6,borderRadius:'50%'}}
    : {'aria-hidden':true, className:'sampleDot'}))
}
export const route = {
  connectionId: 'demo',
  profile: 'default',
  targetProfile: 'default',
  mode: 'remote',
}
export const host = {}
export function deferred() {
  let resolve, reject
  const promise = new Promise((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
export function row(id, title, project_id, age, extra = {}) {
  return {
    id,
    title,
    project_id,
    last_active: Math.floor(Date.now() / 1000) - age * 60,
    message_count: 23,
    runtime_revision: 4,
    source: 'local',
    profile: 'default',
    archived: false,
    preview: 'EXCLUDED PREVIEW',
    ...extra,
  }
}
export function project(id, label, rows, opts = {}) {
  return { id, label, isAuto: false, isNoProject: false, rows, ...opts }
}
export function sample() {
  const names = [
    'Event schedule',
    'Venue checklist',
    'Catering estimate',
    'Sponsor letters',
    'Speaker invitations',
    'Seating chart',
    'Travel arrangements',
    'Badge print run',
    'Hotel rooms',
    'Stage lighting',
    'Print proofs',
    'Volunteer shifts',
    'Table signs',
    'Opening remarks',
    'Sound check',
    'Name tags',
    'Room assignments',
    'Badge holders',
    'Floor plan',
  ]
  return [
    project('p_field', 'Annual budget', [
      row('sales', 'Sales hiring plan', 'p_field', 1),
      row('costs', 'Software renewals', 'p_field', 2),
      row('payroll', 'Payroll budget', 'p_field', 5),
    ]),
    project('p_studio', 'Studio launch', [
      row('proof', 'Review the launch copy', 'p_studio', 8),
      row('images', 'Organize product photos', 'p_studio', 18),
    ]),
    project(
      'p_large',
      'Spring conference',
      names.map((n, i) => row('conf-' + i, n, 'p_large', 30 + i * 9)),
    ),
    project('p_catalog', 'Product catalog', [
      row('index', 'Check the index', 'p_catalog', 95),
      row('cover', 'Review cover options', 'p_catalog', 114),
    ]),
    project('p_home', 'Home', [
      row('solo', 'Check the proposed rent increase', null, 134),
      row('solo2', 'Research travel options', '', 450),
    ]),
  ]
}
export function setup(owner = 'default', adapter = host, surface) {
  const projects = sample(),
    feeds = surface?.feeds || new Map(),
    storage = new Map(),
    visible = atom(true),
    calls = [],
    forbidden = [],
    waits = new Map([
      ['sales', 'waiting'],
      ['costs', 'working'],
      ['images', 'starting'],
    ]),
    unread = new Set(['payroll', 'proof'])
  for (const p of projects) for (const r of p.rows) r.profile = owner
  const state = surface?.state || Object.fromEntries(
    Object.entries({
      profile: owner,
      focusedSessionOwner: { profile: owner, connectionId: 'demo' },
      connectionId: 'demo',
      gateway: 'open',
      focusedSessionProfile: owner,
      focusedSessionId: 'run-index',
      activeSessionId: 'run-index',
      focusedStoredSessionId: 'index',
      busyBySession: {},
      finished: new Set(),
    }).map(([k, v]) => [k, atom(v)]),
  )
  const rows = () => projects.flatMap((p) => p.rows)
  const emit = (type) => {
    for (const fn of [...(feeds.get(type) || []), ...(feeds.get('*') || [])]) fn({ type })
  }
  function focus(id) {
    state.focusedStoredSessionId.set(id)
    const runtime = api.created.has(id) ? id : id ? 'run-' + id : null
    state.focusedSessionId.set(runtime)
    state.activeSessionId.set(runtime)
  }
  function change(connectionId) {
    state.connectionId.set(connectionId)
    state.focusedSessionOwner.set({ connectionId, profile: owner })
  }
  function deny(m) {
    forbidden.push(m)
    throw Error('Unsupported host action')
  }
  function index(p) {
    return {
      id: p.id,
      label: p.label,
      isAuto: p.isAuto,
      isNoProject: p.isNoProject,
      sessionCount: p.rows.length,
      sessionIds: p.rows.map((s) => s.id),
      previewSessions: [{ title: 'EXCLUDED PREVIEW' }],
    }
  }
  const api = {
    projects,
    calls,
    forbidden,
    storage,
    state,
    feeds,
    visible,
    waits,
    unread,
    dot(id, on = true, connection = 'demo') {
      const next = new Set(state.finished.get()), key = JSON.stringify([connection, owner, id])
      on ? next.add(key) : next.delete(key)
      state.finished.set(next)
    },
    rows,
    emit,
    focus,
    change,
    archived: [],
    step: 11,
    mutate({ session_id, operation, payload, expected_revision, request_id, ...rest }) {
      const source = projects.find((p) => p.rows.some((r) => r.id === session_id))
      const s = source?.rows.find((r) => r.id === session_id)
      if (!s || expected_revision !== s.runtime_revision) throw Error('conflict')
      if (operation !== 'sidebar' || !request_id || Object.keys(rest).length) deny('wrong operation')
      const filing = payload.project_membership
      const dest = filing?.state === 'detached' ? '' : filing?.project_id
      if (payload.unread === false && Object.keys(payload).length === 1) {
        unread.delete(session_id)
      } else if (filing) {
        const to = projects.find((p) => (dest === '' ? p.label === 'Home' : p.id === dest))
        if (!to || Object.keys(payload).length !== 1) deny('wrong move')
        source.rows.splice(source.rows.indexOf(s), 1)
        s.project_id = dest
        to.rows.push(s)
      } else {
        if (payload.archived !== true || payload.pinned !== false || Object.keys(payload).length !== 2)
          deny('wrong archive')
        source.rows.splice(source.rows.indexOf(s), 1)
        api.archived.push(Object.assign(s, payload))
        if (state.focusedStoredSessionId.get() === s.id) {
          focus(null)
          api.view.set('new')
        }
      }
      s.runtime_revision++
      emit('sessions.changed')
      return {
        session_id,
        operation,
        revision: s.runtime_revision,
        ...(filing ? { project_id: dest } : {}),
        ...payload,
      }
    },
    // Just like Hermes: the creation-order inventory includes empty drafts;
    // project tree/detail include a session only after its first message.
    created: new Map(),
    createSession(params) {
      const { project_id: p, source, request_id: id, profile, ...extra } = params
      if (!p || !projects.some((x) => x.id === p && !x.archived) || !id ||
          profile !== owner || source !== 'desktop' || Object.keys(extra).length) deny('bad create')
      const sid = 'local-' + (api.created.size + 1).toString(16).padStart(64, '0')
      const rec = row(sid, '', p, 0, { profile: owner, message_count: 0, runtime_revision: 0 })
      api.created.set(sid, rec)
      return { session_id: sid, stored_session_id: sid, running: false, revision: 0,
        info: { profile_name: profile }, messages: [], message_count: 0,
        prompts: [], pending: [], open_requests: [] }
    },
    firstSave(sid, title) {
      const rec = api.created.get(sid)
      if (!rec || rec.message_count) deny('not an empty session')
      Object.assign(rec, { title, message_count: 1 })
      projects.find((p) => p.id === rec.project_id).rows.push(rec)
      emit('message.start')
    },
    draft: '',
    view: atom('index'),
    active() {
      return {
        sessions: [...waits].map(([id, status]) => ({
          id,
          session_key: id,
          status,
          title: 'INTERNAL HIDDEN',
          preview: 'EXCLUDED PREVIEW',
        })),
      }
    },
    async rest(path, { method, body }) {
      if (owner !== 'default' || path !== '/unread' || method !== 'POST' || body.profile !== owner)
        return deny('unread route')
      calls.push(['unread', body])
      const eligible = new Set(
        rows()
          .filter((r) => !r.archived && !r.hidden && r.profile === owner)
          .map((r) => r.id),
      )
      return {
        profile: owner,
        version: 1,
        marks: body.ids.filter((id) => eligible.has(id)).map((id) => [id, unread.has(id)]),
      }
    },
    inventory() {
      return {
        projects: projects.map((p) => ({
          id: p.id,
          name: p.label,
          archived: !!p.archived,
          agents: [owner],
          folders: [],
          primary_path: null,
        })),
        active_id: null,
      }
    },
    create(params) {
      const id = 'p_new' + projects.length
      projects.push(project(id, params.name, []))
      return { project: api.inventory().projects.at(-1) }
    },
    lanes() {
      const lost = projects.filter(p => p.archived).flatMap(p => p.rows)
      return projects.filter(p => !p.archived).map(p => p.id === 'p_home' ? {...p, rows: [...p.rows, ...lost]} : p)
    },
    tree() {
      return {
        projects: api.lanes().map(index),
        scoped_session_ids: rows().map((r) => r.id),
      }
    },
    page({ project_id, cursor, limit }) {
      const p = api.lanes().find((x) => x.id === project_id)
      if (!p) return { project: null }
      const off = Number(cursor || 0),
        next = off + Math.min(limit, api.step),
        page = p.rows.slice(off, next),
        shelf = !off && p.rows.length > next ? p.rows.slice(-1) : []
      return {
        project: {
          ...index(p),
          repos: [{ groups: [{ sessions: page }] }],
          sessionIds: [...page, ...shelf].map((r) => r.id),
          shelfSessions: shelf,
          hasMore: p.rows.length > next,
          nextCursor: p.rows.length > next ? String(next) : null,
        },
      }
    },
    storageApi: { get: (k, d) => storage.get(k) ?? d, set: (k, v) => storage.set(k, v) },
    routes: () => [{ ...route, profile: owner, targetProfile: owner }],
  }
  function check(r) {
    if (
      !r ||
      r.connectionId !== state.connectionId.get() ||
      state.profile.get() !== owner ||
      r.profile !== owner ||
      r.targetProfile !== owner
    )
      deny('bad route')
  }
  Object.assign(adapter, {
    state,
    paneVisibility: () => visible,
    profileRoutes: async () => api.routes(),
    onEvent(type, fn) {
      if (!feeds.has(type)) feeds.set(type, new Set())
      feeds.get(type).add(fn)
      return () => feeds.get(type).delete(fn)
    },
    revealPane(id) {
      calls.push(['pane', id])
      visible.set(id === 'concurrence:pane')
    },
    async requestProfile(r, method, params) {
      check(r)
      calls.push([method, params])
      if (method === 'session.active_list') return api.active()
      if (method === 'session.mutate') return api.mutate(params)
      if (method === 'session.resume') {
        if (params.omit_messages !== true || state.focusedStoredSessionId.get() !== params.session_id)
          deny('unexpected attach')
        const s = rows().find((x) => x.id === params.session_id)
        return {
          session_id: s.id,
          stored_session_id: s.id,
          revision: s.runtime_revision,
          messages_omitted: true,
          running: false,
          pending: [],
          prompts: [],
          open_requests: [],
        }
      }
      if (params.profile !== owner) return deny('missing owner')
      if (method === 'session.create') return api.createSession(params)
      if (method === 'projects.archive') {
        const p = projects.find(x => x.id === params.id)
        if (!p || !!p.archived !== params.restore || Object.keys(params).sort().join(',') !== 'id,profile,restore') deny('unsafe project archive')
        p.archived = !params.restore
        return api.inventory()
      }
      if (method === 'projects.list') return api.inventory()
      if (method === 'projects.create') {
        if (params.agents?.length !== 1 || params.agents[0] !== owner || params.use !== false || params.folders?.length !== 0) deny('wrong project owner')
        return api.create(params)
      }
      if (method === 'projects.get')
        return { project: api.inventory().projects.find((p) => p.id === params.id) }
      if (method === 'projects.tree') return api.tree()
      if (method === 'projects.project_sessions') return api.page(params)
      return deny(method)
    },
    async listPersistedSessions(r, { profile, limit }) {
      check(r)
      calls.push(['markers'])
      if (profile !== owner || limit > 500) deny('markers')
      return {
        sessions: [...[...api.created.values()].filter((s) => !s.message_count), ...rows()]
          .slice(0, limit)
          .map((r) => ({ ...r, unread: unread.has(r.id) })),
      }
    },
    ack(id, profile, connection) {
      if (profile !== owner || connection !== 'demo') deny('wrong acknowledgement owner')
      calls.push(['ack', id, profile, connection])
      api.dot(id, false, connection)
    },
    async openSession(id, opts) {
      check(opts.route)
      if (opts.profile !== undefined && opts.profile !== owner) deny('wrong open profile')
      calls.push(['open', id, opts])
      if (api.created.has(id)) {
        if (!opts.awaitHydration || opts.expectHistory !== false) deny('unhydrated')
        api.draft = ''
      }
      focus(id)
      api.dot(id, false, opts.route.connectionId)
      if (!api.staleOpen) unread.delete(id)
      api.view.set(id)
      emit('sessions.changed')
    },
    async newChat(r) {
      check(r)
      calls.push(['new'])
      focus(null)
      api.draft = ''
      api.view.set('new')
    },
    composer: {
      getDraft: async (id) =>
        id === (state.focusedStoredSessionId.get() ?? 'new') ? api.draft : deny('read other composer'),
      async insertText(id, text, opts) {
        calls.push(['insert', id, text, opts])
        if (id !== (state.focusedStoredSessionId.get() ?? 'new') || opts.mode !== 'prefix')
          deny('wrong composer')
        api.draft = text + api.draft
        api.view.set('draft')
        return true
      },
      submit: () => deny('submit'),
      setDraft: () => deny('replace'),
    },
    notify: ({ message }) => calls.push(['notice', message]),
  })
  return api
}