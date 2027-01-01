// Export the mounted component as a single offline document. CSS-only mode uses
// real rendered states; browser mode runs the unmodified plugin with the test host.
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { mount, ready, waitFor } from './mount.mjs'
const m = await ready(mount())
await waitFor(() => {
  if (!m.find('Unread 2') || !m.find('Working 2')) throw Error('waiting for metadata')
})
const $ = (s) => m.ui.container.querySelector(s)
const rules = $('.cc-app style').textContent
const titles = ['All', 'Needs You', 'Unread', 'Working', 'Flagged', 'Multi-Chat']
const buttons = [...m.ui.container.querySelectorAll('.cc-filter')]
let captured = '',
  filters = ''
const staticRules = []
for (const [i, b] of buttons.entries()) {
  const f = document.createElement('label')
  f.className = 'cc-filter cc-f' + i
  f.title = b.title
  f.setAttribute('aria-label', b.title)
  f.innerHTML = b.innerHTML
  f.insertAdjacentHTML('afterbegin', `<input type="radio" name="show" ${i ? '' : 'checked'}>`)
  filters += f.outerHTML
  m.click(b.getAttribute('aria-label'))
  await waitFor(() => {
    if (!b.matches('[aria-pressed=true]')) throw Error('filter did not settle')
  })
  if (i === 0) {
    for (const c of [...m.ui.container.querySelectorAll('.cc-toggle[aria-expanded=false]')])
      m.click(c.getAttribute('aria-label'))
    if (m.find('Show all 19 chats')) m.click('Show all 19 chats')
  }
  const snap = $('.cc-list').cloneNode(true)
  for (const n of snap.querySelectorAll('.cc-tools,.cc-foot,.cc-hint')) n.remove()
  for (const article of snap.querySelectorAll('article')) {
    const top = article.querySelector('.cc-top')
    if (!top) continue
    const open = article.querySelector('strong').textContent === 'Annual budget' || i > 0
    const details = document.createElement('details')
    details.open = open
    const label = document.createElement('summary')
    label.innerHTML = top.querySelector('.cc-toggle').innerHTML
    top.remove()
    details.append(label, article.querySelector('.cc-body'))
    article.append(details)
  }
  for (const btn of snap.querySelectorAll('button')) {
    const s = document.createElement('span')
    s.className = btn.className
    s.innerHTML = btn.innerHTML
    btn.replaceWith(s)
  }
  captured += `<div class="snap sn${i}">${snap.innerHTML}</div>`
  staticRules.push(`.cc-app:has(.cc-f${i} input:checked) .sn${i}{display:block}`)
}
m.close()
const { outputFiles } = await build({
  entryPoints: ['tests/browser.mjs'],
  alias: { '@hermes/plugin-sdk': resolve('tests/sdk.mjs') },
  write: false,
  bundle: true,
  platform: 'browser',
  format: 'iife',
  charset: 'utf8',
  minify: true,
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"' },
})
const bundle = outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
const theme = `
:root{color-scheme:dark;--ui-text-primary:#bbccee;--ui-text-secondary:#95a6c6;--ui-stroke-secondary:#323646;--ui-bg-secondary:#17171f;--portal-text-brand:#00f2f2;--portal-surface-brand:#00f2f2;--portal-text-on-brand:#0b0b18;--theme-secondary:#a5aaff;--theme-error:#f39ab6;--font-mono:ui-monospace,'SF Mono',Consolas,monospace;background:#0f0f17;color:#bbccee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif}
*{box-sizing:border-box}
body{margin:0}
button,textarea,input{font:inherit;color:inherit}
button{cursor:pointer}
header{display:flex;align-items:center;gap:8px;flex-wrap:wrap;border-bottom:1px solid #323646;padding:9px 13px;background:#13131c;min-height:46px}
header span{font-size:12px;color:#95a6c6}
header label{display:flex;align-items:center;font-size:12px;gap:4px;cursor:pointer;accent-color:#00f2f2}
body:has(#narrow:checked) .columns{grid-template-columns:271px minmax(0,1fr)}
body:has(#narrow:checked) aside{width:min(271px,100%)}
@media(max-width:649px){header span{display:none}body:has(#narrow:checked) aside{height:calc(100dvh - 53px)}}
header b{font-size:11px;letter-spacing:1px;color:#a5aaff;text-transform:uppercase}
header button,.stage button,.mockChats button{border-radius:6px;padding:6px 10px;background:#1d202c;border:1px solid #383d4c;font-size:12px}
header button{margin-left:auto}
button:hover{border-color:#00f2f2;color:#00f2f2}
button:focus-visible,summary:focus-visible,textarea:focus{outline:2px solid #00f2f2}
#reset{display:none}
body:has(.columns) #reset{display:block}
.columns{display:grid;grid-template-columns:clamp(352px,48%,530px) minmax(0,1fr);height:calc(100dvh - 47px)}
aside{min-height:0;min-width:0;border-right:1px solid #323646}
.stage{background:#12121b;display:flex;flex-direction:column;align-items:flex-start;overflow:auto;padding:clamp(18px,4vw,48px);font-size:14px;line-height:1.55;overflow-wrap:anywhere}
.stage h1{font-size:clamp(21px,3.4vw,31px);line-height:1.22;letter-spacing:-.7px;color:#e5eaff;margin:9px 0 30px}
.context,.hint{color:#95a6c6;font-size:12px;letter-spacing:.3px}
.context{font-weight:600}
.hint{color:#a5aaff}
.stage textarea{width:100%;min-height:225px;field-sizing:content;border:1px solid #3b4258;border-radius:10px;resize:vertical;background:#17171f;padding:14px;margin:9px 0;line-height:1.5;font-size:13px}
.thread{max-width:470px}
.byline{display:flex;gap:9px;align-items:center;font-weight:650;color:#00f2f2}
.byline span,.fine{font-size:12px;color:#95a6c6;font-weight:400}
.byline span{border-left:1px solid #363d51;padding-left:9px}
.stage p{margin:7px 0 18px}
.choices{display:flex;gap:7px;flex-wrap:wrap}
.stage button{font-size:13px;min-width:75px}
.stage .tip{font-size:13px;max-width:410px;color:#95a6c6;margin-top:auto;padding-top:38px}
.tip b{display:block;border-top:1px solid #323646;padding-top:15px;font-size:12px;color:#bbccee}
.tip p{margin:5px 0}
.mockChats{padding:18px;display:grid;gap:9px;color:#95a6c6;font-size:13px}
.mockChats button{text-align:left}
.sampleDot{display:none}
@media(max-width:649px){.columns{display:flex;flex-direction:column;height:auto;min-height:calc(100dvh - 50px)}aside{flex:none;height:60dvh;min-height:315px;border-right:0;border-bottom:1px solid #343848;overflow:auto}.stage{padding:14px 17px;flex:auto;overflow:visible}.stage h1{font-size:19px;margin:4px 0 10px}.stage .tip{padding-top:10px}.thread p{margin-bottom:9px}.stage textarea{min-height:174px}.stage .tip b{padding-top:8px}header{gap:6px;padding:7px 10px}header b{font-size:10px}header span{font-size:11px}header button{padding:5px 7px}}
.static.cc-app{max-width:530px;height:auto;overflow:visible;margin:0 auto}.static .cc-brand{padding:13px}.static-note{padding:0 12px 12px;font-size:12px;color:#95a6c6}.static .cc-filters{margin:0 9px 10px}.static .cc-filter{position:relative;display:flex;align-items:center;text-align:center;justify-content:center;border-radius:5px;cursor:pointer}.static .cc-filter input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer}.static .cc-filter:has(input:checked){background:var(--fill);color:var(--portal-text-on-brand)}.static label:has(input:focus-visible){outline:2px solid #00f2f2}.static .cc-filter:has(input:checked) span{color:inherit}.static .snap{display:none;padding:0 9px}.static summary{cursor:pointer;padding:5px 7px;line-height:1.6}.static summary svg{display:none}.static summary time{float:right}.static .cc-count{margin-left:6px}.static .cc-open{display:flex;align-items:center}.static .cc-strip{padding-left:17px}.static .cc-empty button{display:none}`
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'"><title>Concurrence · Offline trial</title><style>${theme}${rules}\n${staticRules.join('\n')}</style></head><body><header><b>Offline trial</b><span>Fictional chats · no sending</span><label><input type="checkbox" id="narrow" checked> Narrow</label><button id="reset">Reset</button></header><div id="trial"><section class="cc-app static"><div class="cc-brand">Concurrence</div><div class="static-note">Filter and expand sample projects here. Open the downloaded file in your browser to try search, Open and Continue.</div><div class="cc-filters">${filters}</div>${captured}</section></div><script>${bundle}</script></body></html>`
if (
  /<[\/\w!]/.test(html.split('<style>')[1].split('</style>')[0]) ||
  /xlink:href=/.test(captured) ||
  /EXCLUDED PREVIEW|INTERNAL HIDDEN/.test(captured)
)
  throw Error('unsafe static contents')
await writeFile('Concurrence.html', html)
console.log(
  'Built offline trial:',
  Buffer.byteLength(html),
  'bytes;',
  titles.length,
  'mounted filter views.',
)