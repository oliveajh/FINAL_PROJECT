// Run against a production preview with Chrome DevTools Protocol or Safari WebDriver enabled.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'

const baseUrl = new URL(process.env.NEAR_ME_TEST_URL ?? 'http://127.0.0.1:4191/FINAL_PROJECT/')
const geoapify = process.argv.includes('--geoapify')
if (!geoapify && !process.argv.includes('--default-provider')) baseUrl.searchParams.set('places', 'overpass')
const webdriver = process.env.NEAR_ME_WEBDRIVER
const baseline = process.argv.includes('--baseline')
const baselineLock = process.argv.includes('--baseline-lock')
const live = process.argv.includes('--live')
const cities = {
  'Salt Lake City': [40.7608, -111.891],
  'New York': [40.7128, -74.006],
  London: [51.5072, -0.1276],
  'Hike Test Location': [40.3, -111.5],
}

async function connect() {
  if (webdriver) {
    async function request(path, method, body) {
      const response = await fetch(webdriver + path, {
        method, headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.value?.message ?? JSON.stringify(result))
      return result.value
    }
    const session = await request('/session', 'POST', { capabilities: { alwaysMatch: { browserName: 'safari' } } })
    const path = '/session/' + session.sessionId
    return {
      navigate: (url) => request(path + '/url', 'POST', { url }),
      evaluate: (expression) => request(path + '/execute/sync', 'POST', { script: 'return (' + expression + ')', args: [] }),
      screenshot: () => request(path + '/screenshot', 'GET'),
      close: () => request(path, 'DELETE'),
    }
  }

  const origin = process.env.NEAR_ME_CDP ?? 'http://127.0.0.1:9227'
  const response = await fetch(origin + '/json/new?about:blank', { method: 'PUT' })
  const target = await response.json()
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  const pending = new Map()
  let next = 0
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) entry.reject(Error(message.error.message))
    else entry.resolve(message.result)
  }
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = ++next
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
  return {
    navigate: (url) => send('Page.navigate', { url }),
    async evaluate(expression) {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true })
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
      return result.result.value
    },
    screenshot: async () => (await send('Page.captureScreenshot', { format: 'png' })).data,
    async setOffline(offline) {
      await send('Network.enable')
      await send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    },
    async close() {
      socket.close()
      await fetch(origin + '/json/close/' + target.id)
    },
  }
}

function installFixtures(points) {
  const originalFetch = window.fetch.bind(window)
  const state = window.searchFixture = { calls: [], fail: null, slow: null, slowActivities: null }
  const originalTimeout = window.setTimeout.bind(window)
  window.setTimeout = (callback, delay, ...args) =>
    originalTimeout(callback, state.fail === 'body' && [14_000, 10_000, 25_000].includes(delay) ? 120 : delay, ...args)
  window.fetch = async (input, options) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href)
    const usesGeoapifyGeocoding = url.hostname === 'api.geoapify.com' && url.pathname === '/v1/geocode/search'
    if (usesGeoapifyGeocoding || url.hostname.includes('photon')) {
      const query = url.searchParams.get(usesGeoapifyGeocoding ? 'text' : 'q')
      state.calls.push(['geocode', query])
      if (state.fail === 'geocode') return new Response('', { status: 503 })
      // A delayed outcome that deliberately ignores abort exercises UI response ownership.
      if (state.slow === query) await new Promise((resolve) => setTimeout(resolve, 700))
      const point = points[query]
      return Response.json({ features: point ? [{
        geometry: { coordinates: [point[1], point[0]] },
        properties: { name: query, formatted: query, lat: point[0], lon: point[1] },
      }] : [] })
    }
    if (url.hostname === 'api.geoapify.com') {
      const [, lat, radius] = url.searchParams.get('filter').slice('circle:'.length).split(',').map(Number)
      const city = Object.keys(points).find((name) => points[name][0] === lat)
      state.calls.push(['geoapify', city, radius])
      if (state.fail === 'activities' || state.fail === 'geoapify-only') return new Response('', { status: 503 })
      if (state.fail === 'quota') return new Response('', { status: 429 })
      if (state.fail === 'permission') return new Response('', { status: 403 })
      const [latitude, longitude] = points[city]
      return Response.json({ type: 'FeatureCollection', features: [
        { properties: { place_id: city + '-museum', name: city + ' Museum', lat: latitude,
          lon: longitude, categories: ['entertainment.museum'], formatted: '1 Museum Street',
          datasource: { raw: { opening_hours: 'Mo-Fr 09:00-17:00' } } } },
        ...(radius >= 4500 ? [{ properties: { place_id: city + '-park', name: city + ' Park',
          lat: latitude + .04, lon: longitude, categories: ['leisure.park'] } }] : []),
        ...(radius >= 30000 ? [{ properties: { place_id: city + '-trail', name: city + ' Trail',
          lat: latitude + .24, lon: longitude, categories: ['natural'] } }] : []),
      ] })
    }
    if (url.hostname.includes('dresel')) {
      const query = options.body.get('data')
      const circle = /around:(\d+),([^,]+),([^)]+)/.exec(query)
      const box = /\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/.exec(query)
      const latitude = circle ? Number(circle[2]) : (Number(box[1]) + Number(box[3])) / 2
      const radius = circle ? Number(circle[1]) : (Number(box[3]) - Number(box[1])) / 2 * Math.PI / 180 * 6_371_008.8
      const city = Object.keys(points).find((name) => Math.abs(points[name][0] - latitude) < .000001)
      state.calls.push(['activities', city, radius, query])
      if (['activities', 'quota', 'permission'].includes(state.fail)) return new Response('', { status: 503 })
      if (state.fail === 'body') return {
        ok: true, status: 200, json: () => new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
        }),
      }
      if (state.slowActivities === city) await new Promise((resolve) => originalTimeout(resolve, 700))
      const [lat, lon] = points[city]
      const candidates = [
        { id: 1, lat, lon, tags: { name: city + ' Museum', tourism: 'museum' } },
        { id: 2, lat: lat + .01, lon, tags: { name: city + ' Park', leisure: 'park' } },
        { id: 3, lat: lat + .18, lon, tags: { name: city + ' Trail', leisure: 'park' } },
        ...(state.includeHike ? [{
          type: 'relation', id: 4, center: { lat, lon: lon + .005 },
          tags: { name: city + ' Hiking Route', route: 'hiking' },
        }] : []),
      ].map((item) => ({ type: 'node', ...item }))
      const selected = query.includes('museum"') ? candidates.slice(0, 1) : candidates
      return Response.json({ elements: selected.map((item) => ({ ...item, id: item.id + Object.keys(points).indexOf(city) * 10 })) })
    }
    if (url.hostname.includes('open-meteo')) return Response.json({ daily: { time: [new Date().toISOString().slice(0, 10)] } })
    return originalFetch(input, options)
  }
}

const browser = await connect()
const evaluate = (code) => browser.evaluate(code)
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function waitFor(code, ms = 8000) {
  const until = Date.now() + ms
  do {
    try { if (await evaluate('Boolean(' + code + ')')) return } catch { /* document navigating */ }
    await pause(70)
  } while (Date.now() < until)
  throw Error('Timed out: ' + code + '\n' + (await evaluate('document.body.innerText')).slice(-1800))
}
async function input(selector, value) {
  await waitFor(`document.querySelector(${JSON.stringify(selector)})`)
  await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(String(value))})
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })()`)
}
async function click(name) {
  const selector = `[...document.querySelectorAll('button')].find(el => el.textContent.trim() === ${JSON.stringify(name)} && el.getClientRects().length && !el.disabled)`
  await waitFor(selector)
  await evaluate(selector + '.click()')
}
const visible = (name) => `document.body.innerText.includes(${JSON.stringify(name)})`
const result = (name) => `[...document.querySelectorAll('.activity-result-title strong')].some(el => el.textContent.includes(${JSON.stringify(name)}))`
async function search(location) {
  await input('#location-query', location)
  await evaluate("document.querySelector('.location-search-form').requestSubmit()")
}
async function filters() {
  if (!await evaluate("Boolean(document.querySelector('.filter-panel'))")) await click('Filter and Sort')
}
try {
  await browser.navigate(baseUrl.href)
  await waitFor("document.querySelector('#location-query') || [...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Explore')")
  if (!await evaluate("Boolean(document.querySelector('#location-query'))")) await click('Explore')
  await waitFor("document.querySelector('#location-query')")
  if (live) {
    for (const city of ['Salt Lake City', 'New York', 'London', 'Salt Lake City']) {
      await search(city)
      await waitFor("document.querySelector('.location-matches button') || document.querySelector('.selected-location')?.textContent.includes(" + JSON.stringify(city) + ") || document.querySelector('.location-search-panel [role=alert]')", 16000)
      const candidate = await evaluate("document.querySelector('.location-matches button')?.textContent.trim() ?? null")
      if (candidate) await click(candidate)
      await waitFor("document.querySelector('.activity-result-title strong') || document.querySelector('.activity-results [role=alert]') || document.body.innerText.includes('No activities found') || document.body.innerText.includes('Please retry') || document.body.innerText.includes('temporarily busy') || document.body.innerText.includes('could not connect') || document.querySelector('.location-search-panel [role=alert]')", 30000)
      if (geoapify) {
        assert.ok(await evaluate("Boolean(document.querySelector('.activity-result-title strong'))"), city + ' returned no live places')
        assert.equal(await evaluate("Boolean(document.querySelector('.activity-results [role=alert]'))"), false)
      }
      console.log(city, await evaluate("({ location: document.querySelector('.selected-location')?.innerText, alerts: [...document.querySelectorAll('[role=alert]')].map(x=>x.innerText), results: document.querySelectorAll('.activity-result-title strong').length })"))
    }
    if (geoapify) {
      const requests = "performance.getEntriesByType('resource').filter(entry => entry.name.startsWith('https://api.geoapify.com/v2/places?')).length"
      const count = "document.querySelectorAll('.activity-result-title strong').length"
      const initialRequests = await evaluate(requests)
      const initialCount = await evaluate(count)
      await filters()
      await input('#sort-results', 'category')
      assert.equal(await evaluate(count), initialCount)
      const category = await evaluate("document.querySelector('#activity-category option:nth-child(2)').value")
      await input('#activity-category', category)
      assert.ok(await evaluate(count) > 0 && await evaluate(count) < initialCount)
      await input('#activity-category', '')
      await input('#radius-input', '2')
      assert.ok(await evaluate(count) < initialCount)
      await click('Search activities')
      assert.equal(await evaluate(requests), initialRequests)
      await filters()
      await click('20 mi')
      await waitFor(visible('Provider query radius: 20.0 miles'), 22000)
      assert.ok(await evaluate(requests) > initialRequests)
      const farthest = await evaluate("Math.max(...[...document.querySelectorAll('.activity-result-title + span')].map(el => parseFloat(el.textContent)))")
      assert.ok(farthest > 10 && farthest <= 20, 'Expected places in the expanded 10–20 mile band')
      if (await evaluate("Boolean(document.querySelector('.filter-panel'))")) await click('Close')
      console.log('Real radius, category and sorting checks passed; ' + (await evaluate(requests) - initialRequests) + ' expansion requests.')
    }
    if (process.env.NEAR_ME_SCREENSHOT_FILE) {
      await evaluate("document.querySelector('.activity-results').scrollIntoView()")
      await writeFile(process.env.NEAR_ME_SCREENSHOT_FILE, Buffer.from(await browser.screenshot(), 'base64'))
    }
  } else {
    await evaluate(`(${installFixtures.toString()})(${JSON.stringify(cities)})`)
    if (geoapify) {
      await search('Salt Lake City')
      await waitFor(result('Salt Lake City Museum'))
      await waitFor(visible('Provider query radius'))
      assert.ok(await evaluate(visible('Powered by Geoapify')))
      const attempts = await evaluate("window.searchFixture.calls.filter(([stage]) => stage === 'geoapify').length")
      await filters()
      assert.equal(await evaluate("!document.querySelector('#minimum-rating')"), true)
      assert.equal(await evaluate("!document.querySelector('#maximum-exact-price')"), true)
      await input('#sort-results', 'alphabetical')
      assert.equal(await evaluate("document.querySelectorAll('.activity-result-title strong').length"), 2)
      await input('#activity-category', 'museum')
      await waitFor('!' + result('Salt Lake City Park'))
      await waitFor("document.querySelectorAll('.osm-activity-marker').length === 1")
      await input('#activity-category', '')
      await waitFor(result('Salt Lake City Park'))
      await input('#radius-input', '2')
      await waitFor('!' + result('Salt Lake City Park'))
      await waitFor("document.querySelectorAll('.osm-activity-marker').length === 1")
      await click('Search activities')
      await waitFor(result('Salt Lake City Museum'))
      assert.equal(await evaluate("window.searchFixture.calls.filter(([stage]) => stage === 'geoapify').length"), attempts)
      await filters()
      await input('#radius-input', '3000')
      await waitFor(visible('no more than 50 kilometers'))
      assert.ok(await evaluate("[...document.querySelectorAll('button')].find(el => el.textContent.trim() === 'Search activities').disabled"))
      assert.equal(await evaluate("window.searchFixture.calls.filter(([stage]) => stage === 'geoapify').length"), attempts)
      await evaluate("window.searchFixture.fail = 'quota'")
      await click('20 mi')
      await waitFor(visible('reached its usage limit'))
      assert.ok(await evaluate(result('Salt Lake City Museum')))
      if (await evaluate("Boolean(document.querySelector('.filter-panel'))")) await click('Close')
      await evaluate("window.searchFixture.fail = 'permission'")
      await click('Retry activity search')
      await waitFor(visible('did not authorize search'))
      assert.ok(await evaluate(result('Salt Lake City Museum')))
      await evaluate('window.searchFixture.fail = null')
      await click('Retry activity search')
      await waitFor(result('Salt Lake City Trail'))
      assert.equal(await evaluate("window.searchFixture.calls.filter(([stage]) => stage === 'geoapify').length"), attempts + 3)
      if (await evaluate("Boolean(document.querySelector('.filter-panel'))")) await click('Close')
      await evaluate("window.searchFixture.fail = 'activities'")
      await search('New York')
      await waitFor(visible('Place search is temporarily unavailable'))
      await evaluate('window.searchFixture.fail = null')
      await click('Retry activity search')
      await waitFor(result('New York Museum'))
      if (await evaluate("Boolean(document.querySelector('.filter-panel'))")) await click('Close')
      await click('Plan')
      await click('New plan')
      await waitFor("document.querySelector('.plan-page > .plan-card.plan-actions select')?.options.length >= 2")
      await click('Explore')
      await search('London')
      await waitFor(result('London Museum'))
      if (process.env.NEAR_ME_SCREENSHOT_FILE) {
        await evaluate("document.querySelector('.activity-results').scrollIntoView()")
        await writeFile(process.env.NEAR_ME_SCREENSHOT_FILE, Buffer.from(await browser.screenshot(), 'base64'))
      }
      await evaluate("document.querySelector('.activity-result-title').click()")
      await click('Add to a plan')
      await waitFor("document.querySelector('#pending-plan-target')")
      const targetPlanId = await evaluate(`(() => {
        const select = document.querySelector('#pending-plan-target')
        return [...select.options].find(option => option.value !== select.value)?.value
      })()`)
      assert.ok(targetPlanId, 'Add to a plan should offer a different destination plan')
      await input('#pending-plan-target', targetPlanId)
      await click('Continue to schedule')
      await waitFor(visible('Save activity'))
      assert.equal(await evaluate("document.querySelector('input[list=\"planning-time-zones\"]').value"), 'America/Denver')
      await input('input[list="planning-time-zones"]', 'Europe/London')
      await click('Save activity')
      await waitFor(visible('London Museum scheduled.'))
      assert.equal(await evaluate("document.querySelector('.plan-page > .plan-card.plan-actions select').value"), targetPlanId)
      await waitFor(`[...document.querySelectorAll('.plan-event-title')].some(button => button.textContent === 'London Museum')`)
      await click('Explore')
      await search('Salt Lake City')
      await waitFor(result('Salt Lake City Museum'))
      await click('Use Overpass fallback')
      await waitFor(visible('Overpass fallback'))
      await waitFor("window.searchFixture.calls.some(([stage]) => stage === 'activities')")
      await waitFor(result('Salt Lake City Museum'))
      await click('Use Geoapify')
      await waitFor(visible('Powered by Geoapify'))
      await waitFor(result('Salt Lake City Museum'))
      await evaluate("window.searchFixture.fail = 'geoapify-only'")
      await search('New York')
      await waitFor(visible('Overpass fallback'))
      await waitFor(result('New York Museum'))
      assert.equal(await evaluate("Boolean(document.querySelector('.activity-results [role=alert]'))"), false)
      console.log('Controlled Geoapify browser acceptance passed in ' + (webdriver ? 'Safari' : 'Chromium'))
    } else if (baselineLock) {
      await evaluate("window.searchFixture.slow = 'New York'")
      await search('New York')
      await waitFor("document.querySelector('.location-search-form button').disabled")
      await input('#location-query', 'London')
      await evaluate("document.querySelector('.location-search-form button').click()")
      assert.equal(await evaluate("window.searchFixture.calls.some(([stage, city]) => stage === 'geocode' && city === 'London')"), false)
      console.log('Baseline reproduced: a pending lookup locks the Find button and blocks the second search.')
      process.exitCode = 0
    } else {
      for (const city of ['Salt Lake City', 'New York', 'London', 'Salt Lake City']) {
        await search(city)
        await waitFor(result(city + ' Museum'))
        assert.equal(await evaluate(result(city + ' Park')), true)
      }
      await evaluate('window.searchFixture.includeHike = true')
      await search('Hike Test Location')
      await waitFor(result('Hike Test Location Hiking Route'))
      await filters()
      assert.equal(await evaluate("[...document.querySelector('#activity-category').options].some(option => option.value === 'hiking' && option.textContent === 'Hikes and trails')"), true)
      await input('#activity-category', 'hiking')
      await waitFor(result('Hike Test Location Hiking Route'))
      assert.equal(await evaluate(result('Hike Test Location Park')), false)
      await input('#activity-category', '')
      await click('Close')
      await search('Salt Lake City')
      await waitFor(result('Salt Lake City Park'))
      await filters()
      const beforeSort = await evaluate('window.searchFixture.calls.length')
      await input('#sort-results', 'alphabetical')
      assert.equal(await evaluate(result('Salt Lake City Park')), true)
      assert.equal(await evaluate('window.searchFixture.calls.length'), beforeSort)
      await input('#activity-search', 'museum')
      await click('Search activities')
      await waitFor(`! ${result('Salt Lake City Park')}`)
      assert.equal(await evaluate("Boolean(document.querySelector('.filter-panel'))"), false)
      await filters()
      await click('Reset filters')
      await waitFor(result('Salt Lake City Park'), 1800)
      if (baseline) throw Error('Expected the baseline reset to retain the narrowed dataset')
      await input('#activity-category', 'museum')
      await waitFor(`! ${result('Salt Lake City Park')}`)
      await input('#activity-category', '')
      await waitFor(result('Salt Lake City Park'))
      await input('#radius-input', '15')
      await click('Search activities')
      await waitFor(result('Salt Lake City Trail'))
      await filters()
      await click('Close')

      await evaluate("window.searchFixture.fail = 'activities'")
      await search('London')
      // Force an uncached provider request using a new query.
      await waitFor(visible('Current search location: London'))
      await filters()
      await input('#activity-search', 'park')
      await click('Search activities')
      await waitFor(visible('temporarily busy'))
      await evaluate("window.searchFixture.fail = 'body'")
      await filters()
      await click('Search activities')
      await waitFor(visible('took too long'))
      await evaluate("window.searchFixture.fail = null")
      await click('Retry activity search')
      await waitFor(visible('London') + " && !document.body.innerText.includes('took too long')")
      await filters()
      await click('Reset filters')
      await waitFor(result('London Museum'))
      await filters()
      await click('Close')

      await evaluate("window.searchFixture.fail = 'geocode'")
      await search('New York')
      await waitFor(visible('Location search is temporarily unavailable'))
      await evaluate("window.searchFixture.fail = null; window.searchFixture.slow = 'New York'")
      await search('New York')
      const pendingLookups = await evaluate("window.searchFixture.calls.filter(([stage, city]) => stage === 'geocode' && city === 'New York').length")
      await search('New York')
      assert.equal(await evaluate("window.searchFixture.calls.filter(([stage, city]) => stage === 'geocode' && city === 'New York').length"), pendingLookups)
      await search('Salt Lake City')
      await waitFor(result('Salt Lake City Museum'))
      await pause(900)
      assert.equal(await evaluate(result('New York Museum')), false)
      assert.equal(await evaluate(result('Salt Lake City Museum')), true)

      await evaluate("window.searchFixture.slowActivities = 'London'")
      await search('London')
      await waitFor(visible('Current search location: London'))
      await filters()
      await input('#activity-search', 'trail')
      await click('Search activities')
      await waitFor("window.searchFixture.calls.some(([stage, city, , query]) => stage === 'activities' && city === 'London' && query.includes('trail'))")
      await search('Salt Lake City')
      await waitFor(result('Salt Lake City Museum'))
      await pause(900)
      assert.equal(await evaluate(result('London Museum')), false)
      if (await evaluate("Boolean(document.querySelector('.filter-panel'))")) await click('Close')

      await browser.setOffline?.(true)
      await click('Try Demo')
      const calls = await evaluate('window.searchFixture.calls.length')
      await search('Provo')
      await waitFor(result('Museum of Art'))
      assert.equal(await evaluate('window.searchFixture.calls.length'), calls)
      await waitFor("document.querySelector('.leaflet-offline-geography-pane path')")
      if (browser.setOffline) assert.equal(await evaluate("document.querySelectorAll('.leaflet-tile').length"), 0)
      const mapLayout = await evaluate(`(() => {
        const caption = document.querySelector('.osm-map-caption').getBoundingClientRect()
        const attribution = document.querySelector('.leaflet-control-attribution').getBoundingClientRect()
        return { captionTop: caption.top, attributionBottom: attribution.bottom }
      })()`)
      assert.ok(mapLayout.captionTop >= mapLayout.attributionBottom, JSON.stringify(mapLayout))
      await filters()
      assert.equal(await evaluate("[...document.querySelector('#activity-category').options].some(option => option.value === 'hiking' && option.textContent === 'Hikes and trails')"), true)
      await input('#activity-category', 'hiking')
      await waitFor(result('Provo River Parkway'))
      assert.equal(await evaluate(result('Museum of Art')), false)
      await input('#activity-category', '')
      await click('Close')

      await click('Plan')
      const existingPlan = await evaluate(`(() => ({
        id: document.querySelector('.plan-card.plan-actions select').value,
        startDate: document.querySelector('input[name="start"]').value,
        activities: [...document.querySelectorAll('.plan-event-title')].map((item) => item.textContent.trim()),
      }))()`)
      const today = await evaluate(`(() => {
        const date = new Date()
        return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
          String(date.getDate()).padStart(2, '0')].join('-')
      })()`)
      await click('New plan')
      assert.equal(await evaluate("document.querySelector('input[name=\"start\"]').value"), today)
      await click('View Trip')
      assert.equal(await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Calculate route').disabled"), true)
      assert.equal(await evaluate("[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Suggest route order').disabled"), true)
      assert.equal(await evaluate("document.body.innerText.includes('Add activities to this plan first')"), true)
      await click('Plan')
      await input('.plan-card.plan-actions select', existingPlan.id)
      assert.equal(await evaluate("document.querySelector('input[name=\"start\"]').value"), existingPlan.startDate)
      assert.deepEqual(await evaluate("[...document.querySelectorAll('.plan-event-title')].map(item => item.textContent.trim())"), existingPlan.activities)
      await click('Saved')
      await waitFor(visible('Provo River Parkway'))
      await browser.setOffline?.(false)
      await click('Exit Demo')
      await click('Explore')
      await search('London')
      await waitFor(result('London Museum'))
      console.log('Production browser acceptance passed in ' + (webdriver ? 'Safari' : 'Chromium'))
    }
  }
} finally {
  await browser.close()
}
