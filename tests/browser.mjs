import React from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { setup, useValue, host } from './sdk.mjs'
import plugin from '../desktop/plugin.js'
const el = React.createElement,
  sim = setup(),
  defs = [],
  client = new QueryClient()
plugin.register({ register: (d) => defs.push(d), storage: sim.storageApi, rest: sim.rest })
const pane = defs.find((d) => d.area === 'panes'),
  switcher = defs.find((d) => d.area === 'header')
const sample = {
  sales: [
    'Sales wants two account executives at $160,000 each per year, including benefits. Should I model January or April start dates?',
    'Choose a start date to model.',
  ],
  payroll: [
    'The annual payroll budget is $4.8 million. Existing commitments total $4.54 million, leaving $260,000 for new hires.',
    'Opening this conversation cleared its unread marker only.',
  ],
  costs: ['Checking software renewals against last year’s invoices.', 'Finish this example to see Working clear.'],
  proof: [
    'The headline and invitation are ready to read.',
    'The other chats keep their own read status.',
  ],
  images: [
    'Preparing a shortlist for the gallery.',
    'You can switch to a different conversation while this one runs.',
  ],
  index: ['All four categories are in the index.', ''],
}
function Stage() {
  const dest = useValue(sim.view),
    visible = useValue(sim.visible),
    [answer, choose] = React.useState(null),
    [finished, finish] = React.useState([])
  const isDraft = ['draft', 'new'].includes(dest),
    row = sim.rows().find((s) => s.id === dest),
    project = sim.projects.find((p) => p.rows.includes(row)),
    running = sim.waits.get(dest)
  const act = (text) => {
    sim.waits.delete(dest)
    if (dest === 'sales') choose(text)
    else finish([...finished, dest])
    sim.emit('message.complete')
  }
  return el(
    'div',
    { className: 'columns' },
    el(
      'aside',
      null,
      pane.render(),
      !visible &&
        el(
          'div',
          { className: 'mockChats' },
          el('b', null, 'Chats'),
          switcher.data.render({ connectionId: 'demo', profile: 'default' }),
          el('p', null, 'Sample list · return to Concurrence above.'),
          sim
            .rows()
            .slice(0, 6)
            .map((s) =>
              el(
                'button',
                {
                  key: s.id,
                  onClick: () =>
                    host.openSession(s.id, {
                      route: { connectionId: 'demo', profile: 'default', targetProfile: 'default' },
                    }),
                },
                s.title,
              ),
            ),
        ),
    ),
    el(
      'main',
      { className: 'stage' },
      el('div', { className: 'context' }, isDraft ? 'New conversation' : project?.label || 'Home'),
      el('h1', null, row?.title || (dest === 'draft' ? 'Continue in a new chat' : 'Blank chat')),
      isDraft
        ? el(
            React.Fragment,
            null,
            el('div', { className: 'hint' }, 'Editable draft · not sent'),
            el('textarea', {
              'aria-label': 'Unsent draft',
              key: dest,
              placeholder: 'Write your question…',
              defaultValue: sim.draft,
              onChange: (e) => {
                sim.draft = e.target.value
              },
            }),
            el(
              'p',
              { className: 'fine' },
              'Only this sample uses fictional links. Nothing leaves this page.',
            ),
          )
        : el(
            'div',
            { className: 'thread' },
            el(
              'div',
              { className: 'byline' },
              'Default',
              el('span', null, running === 'waiting' ? 'Waiting for you' : running ? 'Working' : 'Reply'),
            ),
            el(
              'p',
              null,
              dest === 'sales' && answer
                ? answer + ' selected. The choice is resolved.'
                : finished.includes(dest)
                  ? 'Finished. You can return to the next conversation.'
                  : sample[dest]?.[0] ||
                    'This is the selected example conversation. The sidebar stays in place.',
            ),
            running === 'waiting' &&
              el(
                'div',
                { className: 'choices' },
                ['January', 'April'].map((label) =>
                  el('button', { key: label, onClick: () => act(label) }, label),
                ),
              ),
            running &&
              running !== 'waiting' &&
              el('button', { onClick: () => act('') }, 'Finish example'),
            !running && dest === 'payroll' && el('div', { className: 'fine' }, sample.payroll[1]),
          ),
      el(
        'div',
        { className: 'tip' },
        el('b', null, 'Try it'),
        el(
          'p',
          null,
          isDraft
            ? 'Type a question beneath the links, or open another chat.'
            : dest === 'index'
              ? 'Choose Needs You, then open “Sales hiring plan.”'
              : dest === 'sales' && !answer
                ? 'Pick a start date. Watch the Needs You count change.'
                : 'Choose All, expand Annual budget, then use Continue… to combine two chats.',
        ),
      ),
    ),
  )
}
document.querySelector('#reset').onclick = () => location.reload()
const root = createRoot(document.querySelector('#trial'))
root.render(el(QueryClientProvider, { client }, el(Stage)))