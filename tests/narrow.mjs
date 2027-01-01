import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

// Run after npm run trial. Resize only the sidebar, not the host window.
const browser = await chromium.launch()
try {
  const page = await browser.newPage({viewport:{width:1250,height:1180}})
  await page.goto(pathToFileURL('Concurrence.html').href)
  await page.locator('.cc-open').first().waitFor()
  const strokes = await page.locator('.cc-brand svg path').evaluateAll(paths => paths.map(p=>getComputedStyle(p).stroke))
  const statusColor = selector => page.locator(selector).first().evaluate(n=>getComputedStyle(n).color)
  const unread = await statusColor('.cc-s2'), working = await statusColor('.cc-s3')
  assert.deepEqual(strokes, [unread, unread, working])
  const stack = await page.locator('.cc-brand svg path').evaluateAll(paths => paths.map(p => {
    const { x, y, height } = p.getBBox()
    return { x, y, bottom: y + height }
  }))
  for (const [i, c] of stack.entries()) {
    if (!i) continue
    const prev = stack[i-1]
    assert(c.x > prev.x && c.y > prev.y && c.y < prev.bottom && c.bottom > prev.bottom,
      'Each C overlaps the previous one and steps down and right')
  }
  for (const width of [270, 240, 320, 340, 341, 362, 390, 430, 480, 530, 740, 900, 270]) {
    await page.locator('aside').evaluate((n,w) => n.style.width = w + 1 + 'px', width)
    assert.equal(await page.locator('.cc-header').getByRole('button',{name:'Chats'}).count(),0)
    const fits = await page.locator('.cc-header').evaluate(h => {
      const owner = h.querySelector('.cc-owner'), orig = owner.textContent
      const ok = [...h.querySelectorAll('option')].every(o => {
        owner.textContent = o.textContent
        const nodes = [...h.querySelectorAll('.cc-brand svg,.cc-wordmark,.cc-switch,button')].filter(n=>n.offsetWidth)
        const boxes = nodes.map(n => n.getBoundingClientRect())
        return owner.scrollWidth <= owner.clientWidth && nodes.every((n,i) => n.scrollWidth <= n.clientWidth + 1 &&
          Math.abs(boxes[i].top+boxes[i].height/2-boxes[0].top-boxes[0].height/2)<2 && (!i || boxes[i].left>=boxes[i-1].right))
      })
      owner.textContent=orig
      return ok
    })
    assert(fits,`header at ${width}`)
    const bar = await page.locator('.cc-filters').evaluate(el => {
      const buttons = [...el.querySelectorAll('button')]
      return buttons.length === 6 && el.offsetHeight <= 32 && el.scrollWidth <= el.clientWidth &&
        buttons.every(b => b.offsetTop === buttons[0].offsetTop && b.scrollWidth <= b.clientWidth + 1 &&
          b.querySelector('span').offsetWidth > 0 && b.title === b.getAttribute('aria-label'))
    })
    assert(bar, `single filter row at ${width}`)
    for (const sel of ['.cc-top','.cc-projects .cc-row','.cc-chats-list .cc-row']) {
      const result = await page.locator(sel).evaluateAll(rows => rows.map(row => {
        const box = el => el.getBoundingClientRect()
        const title = box(row.querySelector('strong,.cc-title') || row.querySelector('.cc-name'))
        const icons = [...row.querySelectorAll('.cc-icon')].map(box)
        const time = box(row.querySelector('time'))
        const details = [...row.closest('.cc-card').querySelectorAll('.cc-strip .cc-sig')]
        const meta = row.matches('.cc-top') ? details : [...row.querySelectorAll('.cc-meta>span')]
        const parts = [...meta,...row.querySelectorAll('.cc-count,time,.cc-icon')].map(box).filter(b=>b.width)
        const aligned = parts.every((p,i) => Math.abs(p.y+p.height/2-icons[0].y-icons[0].height/2)<1.5 &&
          (!i || (p.left >= parts[i-1].right-1 && p.left-parts[i-1].right<=9)))
        return {aligned,full: title.right >= box(row).right - 14,
          below: icons.every(i => i.top >= title.bottom - 1) && time.top >= title.bottom - 1,
          fits: row.scrollWidth <= row.clientWidth + 1 && time.right <= icons[0].left + 1,
          thin: icons.every(i => i.height <= 20 && Math.abs(i.y-icons[0].y)<1)}
      }))
      assert(result.length)
      for (const r of result) {
        const msg = `${width} ${sel} ${JSON.stringify(r)}`
        assert(r.below,msg)
        assert(r.fits,msg)
        assert(r.full && r.thin && r.aligned,msg)
      }
    }
  }
  await page.getByRole('button',{name:'Collapse Annual budget'}).click()
  await page.getByRole('button',{name:'Expand Annual budget'}).click()
  await page.getByRole('button',{name:'Flag Sales hiring plan',exact:true}).click({timeout:2000})
  assert.equal(await page.locator('.cc-projects .cc-flag').first().getAttribute('aria-pressed'),'true')
  await page.mouse.move(0,0)
  const color = sel => page.locator(sel).first().evaluate(n => getComputedStyle(n).color)
  assert.equal(await page.locator('.cc-row .cc-s4').count(),0)
  for (const sel of ['.cc-f4 span','.cc-strip .cc-s4','.cc-flag[aria-pressed=true]'])
    assert.equal(await color(sel), 'rgb(116, 232, 176)', sel)
  assert.equal(new Set(await Promise.all([1,2,3,4].map(i=>color('.cc-strip .cc-s'+i)))).size,4)
  const header = page.locator('.cc-top').first()
  assert.deepEqual(await header.locator('.cc-sig').evaluateAll(nodes => nodes.map(n =>
    getComputedStyle(n,'::before').content)), ['"!1"','"W1"','"U1"','"F1"'])
  if (process.env.SHOT) await page.locator('aside').screenshot({path:process.env.SHOT})
  // Stress a busy project with multiple double-digit totals and an older timestamp.
  await page.locator('aside').evaluate(n => n.style.width = '241px')
  assert(await header.evaluate(h => {
    for (const badge of h.querySelectorAll('.cc-sig')) badge.dataset.short = badge.dataset.short[0] + '12'
    h.querySelector('time').textContent = '123d'
    h.querySelector('.cc-count').textContent = '123'
    return h.querySelector('.cc-sig').getBoundingClientRect().left >= h.getBoundingClientRect().left
  }), 'All four badges fit inside narrow project')
  console.log('Narrow tiles passed')
} finally { await browser.close() }