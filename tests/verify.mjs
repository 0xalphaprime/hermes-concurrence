import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const url = pathToFileURL(resolve('Concurrence.html')).href
const b = await chromium.launch({ headless: true })
try {
  const widths = [320, 390, 530, 740, 1200],
    results = []
  for (const js of [false, true])
    for (const width of widths) {
      const page = await b.newPage({ viewport: { width, height: 830 }, javaScriptEnabled: js }),
        errors = [],
        external = []
      page.setDefaultTimeout(3200)
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('request', (r) => {
        if (r.url() !== url) external.push(r.url())
      })
      const btn = (name) => page.getByRole('button', { name, exact: true }),
        now = () => page.evaluate(() => performance.now())
      const check = async () => {
        const problems = await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              'html,.cc-app,.cc-card,.cc-filter,.cc-open,.cc-toggle,.cc-list,.cc-group,.cc-scroll,.cc-manage,.cc-foot,.cc-row,.stage,.cc-header',
            ),
          ]
            .filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1)
            .map((e) => [e.className, e.clientWidth, e.scrollWidth]),
        )
        assert.deepEqual(problems, [], `overflow at ${width}: ${JSON.stringify(problems)}`)
      }
      await page.goto(url)
      if (js) {
        await btn('Open Choose the venue').waitFor()
        const load = Math.round(await now())
        const agent = page.getByRole('combobox', { name: 'Switch agent' })
        assert.equal(await agent.inputValue(), 'default')
        assert.deepEqual(await agent.locator('option').allTextContents(), ['Default'])
        assert(await agent.evaluate((s) => {
          const r = s.getBoundingClientRect()
          return r.width > 0 && r.height > 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === s
        }))
        await check()
        // The same frame must work at every pane width without displacing rows.
        const workColor = 'rgb(165, 170, 255)'
        const frame = (name, selector = '.cc-card') =>
          btn(name).evaluate((el, sel) => getComputedStyle(el.closest(sel)).borderColor, selector)
        await btn('Working 2').waitFor()
        await btn('Unread 2').waitFor()
        assert.equal(await frame('Pin Field Summit'), workColor)
        assert.equal(await frame('Open Compare catering estimates', '.cc-row'), workColor)
        assert.equal(await frame('Open Choose the venue', '.cc-row'), 'rgb(243, 154, 182)')
        assert.equal(await frame('Open Speaker availability', '.cc-row'), 'rgb(0, 242, 242)')
        assert.equal(await frame('Expand Studio launch'), workColor)
        assert.notEqual(await frame('Open Book a meeting room'), workColor)
        await btn('Needs You 1').click()
        await btn('Open Choose the venue').focus()
        let start = await now()
        await page.keyboard.press('Enter')
        await btn('River Room').waitFor()
        const open = Math.round((await now()) - start)
        await btn('River Room').click()
        start = await now()
        await btn('Needs You 0').waitFor()
        const settle = Math.round((await now()) - start)
        const cyan = 'rgb(0, 242, 242)'
        assert.equal(await btn('Unread 2').evaluate(e => getComputedStyle(e).color), cyan)
        await btn('All 6').click()
        assert.equal(await frame('Expand Field Summit'), workColor)
        await btn('Expand Studio launch').click()
        await btn('Open Organize product photos').click()
        await btn('Finish example').click()
        await btn('Working 1').waitFor()
        assert.equal(await frame('Pin Studio launch'), 'rgb(0, 242, 242)')
        assert.notEqual(await frame('Open Organize product photos', '.cc-row'), workColor)
        await btn('Collapse Studio launch').click()
        await btn('Unread 2').click()
        const colors = (title) => btn('Open ' + title).evaluate(e => [
          getComputedStyle(e.closest('article')).borderTopColor,
          getComputedStyle(e.closest('.cc-row')).borderTopColor,
          getComputedStyle(e.querySelector('.cc-dot > span')).backgroundColor,
          getComputedStyle(e.querySelector('.cc-s2')).color,
        ])
        assert.deepEqual(await colors('Review the launch copy'), Array(4).fill(cyan))
        assert.deepEqual(await colors('Speaker availability'), [workColor, cyan, cyan, cyan])
        await btn('Open Speaker availability').click()
        await btn('Unread 1').waitFor()
        await btn('Open Review the launch copy').waitFor()
        await btn('All 6').click()
        await btn('Expand Field Summit').click()
        await btn('Continue Field Summit').click()
        const activePick = page.getByRole('checkbox', { name: 'Compare catering estimates' })
        assert.equal(await activePick.evaluate((e) => getComputedStyle(e.closest('label')).outlineColor), workColor)
        for (const name of ['Choose the venue', 'Speaker availability'])
          await page.getByRole('checkbox', { name }).check()
        await check()
        await btn('Continue with 2 chats').click()
        const draft = page.getByRole('textbox', { name: 'Unsent draft' })
        await draft.waitFor()
        await page.waitForFunction(() =>
          document.querySelector('textarea')?.value.includes('session_search'),
        )
        assert.deepEqual((await draft.inputValue()).match(/@session:\S+/g), [
          '@session:default/venue',
          '@session:default/speaker',
        ])
        await draft.press('End')
        await draft.press('Control+End')
        await draft.pressSequentially('Can we confirm?')
        assert((await draft.inputValue()).includes('Can we confirm?'))
        assert.equal(await btn('Send').count(), 0)
        await check()
        if (width === 740 && process.env.SHOTS)
          await page.screenshot({ path: process.env.SHOTS + '/draft.png' })
        await page.getByRole('searchbox').fill('floor plan')
        await btn('Flag Floor plan').click()
        await btn('Clear search').click()
        await btn('Flagged 1').click()
        await btn('Open Floor plan').click()
        await page.getByRole('heading', { name: 'Floor plan' }).waitFor()
        await btn('All 6').click()
        await btn('Pin Studio launch').click()
        assert.equal(await page.locator('.cc-card strong').first().innerText(), 'Studio launch')
        assert.equal(await btn('Chats').count(), 0)
        await btn('Unpin Studio launch').waitFor()
        await btn('New chat').click()
        await page.getByRole('heading', { name: 'Blank chat' }).waitFor()
        assert.equal(await draft.inputValue(), '')
        await btn('Reset').click()
        await btn('Needs You 1').waitFor()
        await check()
        if (width === 320 && process.env.SHOTS)
          await page.screenshot({ path: process.env.SHOTS + '/narrow.png' })
        assert.equal(await btn('New chat with context for Field Summit').count(), 0)
        await btn('Continue Field Summit').click()
        await btn('Select All').click()
        await check()
        await btn('Continue with 3 chats').click()
        await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('@session:'))
        assert.equal((await draft.inputValue()).match(/@session:/g).length, 3)
        assert.doesNotMatch(await draft.inputValue(), /Objective:/)
        const handoff = await draft.inputValue()
        assert.deepEqual(handoff.match(/@session:\S+/g).sort(), [
          '@session:default/costs',
          '@session:default/speaker',
          '@session:default/venue',
        ])
        assert.equal(await btn('Send').count(), 0)
        await check()
        if ([320, 390, 1200].includes(width) && process.env.SHOTS)
          await page.screenshot({ path: process.env.SHOTS + '/context-' + width + '.png' })
        await btn('Reset').click()
        await btn('Needs You 1').waitFor()
        const projects = page.locator('.cc-projects'),
          chats = page.locator('.cc-chats-list')
        const projectBox = await projects.boundingBox(),
          chatBox = await chats.boundingBox()
        assert(projectBox.y + projectBox.height <= chatBox.y + 1)
        const sample = 'Book a meeting room'
        await btn('Manage ' + sample).click()
        await page.getByRole('combobox', { name: 'Move to' }).selectOption({ label: '+ New project…' })
        await page.getByRole('textbox', { name: 'Project name' }).fill('Travel plans')
        await check()
        if (width === 390 && process.env.SHOTS)
          await page.locator('aside').screenshot({path: process.env.SHOTS + '/new-move.png'})
        await btn('Create & move').click()
        await page.getByText('Created Travel plans and moved the chat.', {exact:true}).waitFor()
        await projects.getByRole('button', { name: 'Manage ' + sample }).waitFor()
        assert.equal(await chats.getByRole('button',{name:'Manage ' + sample}).count(),0)
        await btn('Reset').click()
        await btn('Pin ' + sample).click()
        assert((await chats.getByRole('button', { name: 'Unpin ' + sample }).count()) === 1)
        await btn('Manage ' + sample).click()
        await page.getByRole('combobox', { name: 'Move to' }).selectOption('p_field')
        await check()
        if (width === 390 && process.env.SHOTS)
          await page.screenshot({ path: process.env.SHOTS + '/move.png' })
        await btn('Move session').click()
        await page.getByText('Moved to Field Summit.', { exact: true }).waitFor()
        await btn('Dismiss').click()
        if (await btn('Show all 4 chats').count()) await btn('Show all 4 chats').click()
        const managed = projects.getByRole('button', { name: 'Manage ' + sample })
        await managed.click()
        await btn('Archive session').click()
        await check()
        await btn('Cancel').click()
        await managed.click()
        await btn('Archive session').click()
        await btn('Confirm archive').click()
        await page.getByText(/Archived\. Restore/).waitFor()
        assert.equal(await btn('Open ' + sample).count(), 0)
        await page.getByRole('searchbox').fill('meeting room')
        await page.getByText('No matches.').waitFor()
        await btn('Clear search').click()
        await btn('Collapse Projects').click()
        await btn('Expand Projects').click()
        const lavender = async (locator) =>
          assert.equal(await locator.evaluate((n) => getComputedStyle(n).color), 'rgb(165, 170, 255)')
        await lavender(btn('New project'))
        await lavender(page.locator('.cc-f3 span').first())
        await btn('Archive project: Product catalog').click()
        await check()
        await btn('Confirm archive project').click()
        await page.getByText(/Project archived/).waitFor({ timeout: 3000 })
        assert.equal(await btn('Archive project: Product catalog').count(), 0)
        await btn('Archived projects').click()
        await btn('Restore Product catalog').waitFor({ timeout: 3000 })
        await check()
        await btn('Restore Product catalog').click()
        await page.getByText(/Project restored/).waitFor({ timeout: 3000 })
        await btn('Archive project: Product catalog').waitFor()
        await btn('New project').click()
        const name = page.getByRole('textbox', { name: 'Project name' })
        await name.fill('Winter Retreat')
        await check()
        if (width === 390 && process.env.SHOTS)
          await page.screenshot({ path: process.env.SHOTS + '/project.png' })
        await name.press('Enter')
        await btn('Collapse Winter Retreat').waitFor({ timeout: 4000 })
        assert(await page.getByText('No chats yet.', { exact: false }).isVisible())
        assert.equal(await page.locator('.cc-owner').textContent(), 'Default')
        assert(await btn('Start chat in Winter Retreat').isEnabled())
        await check()
        results.push({ width, load, open, settle })
      } else {
        assert.equal(await page.locator('.columns').count(), 0)
        assert(!(await btn('Reset').isVisible()))
        await check()
        const text = [
          'Field Summit',
          'Choose the venue',
          'Speaker availability',
          'Compare catering estimates',
          'No matches',
          'Spring conference',
        ]
        for (const [i, expected] of text.entries()) {
          await page.locator('.cc-f' + i + ' input').click()
          const view = page.locator('.snap:visible')
          assert.equal(await view.count(), 1)
          assert((await view.innerText()).includes(expected))
          await check()
          if (i === 1) assert(!(await view.innerText()).includes('Speaker availability'))
          if (i === 0) {
            await view.getByText('Spring conference', { exact: true }).click()
            assert((await view.innerText()).includes('Floor plan'))
            await check()
          }
        }
      }
      assert.deepEqual(external, [])
      assert.deepEqual(errors, [])
      await page.close()
    }
  console.log(
    'Offline only, no external requests. Verified interactive and script-free at',
    widths.join(', '),
    'px. Browser automation in ms (not live Hermes):',
    JSON.stringify(results),
  )
} finally {
  await b.close()
}