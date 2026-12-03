import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {createRequire} from 'node:module'
import {
  Docreel,
  DocreelAuthenticationError,
  DocreelConflictError,
  DocreelNotFoundError,
  DocreelPermissionError,
  DocreelRateLimitError,
  DocreelSignatureVerificationError,
  DocreelTimeoutError,
  DocreelValidationError,
  isValidWebhook,
  screenshotUrl,
  signWebhook,
  verifyWebhook,
} from '../dist/index.js'

const KEY = 'dr_live_test_0000000000000000000000'

/** A fetch stand-in that records calls and replays a queue of answers. */
const stubFetch = (answers) => {
  const calls = []
  const queue = [...answers]
  const fetch = async (url, init) => {
    calls.push({url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined})
    const next = queue.shift() ?? {status: 200, body: {}}
    if (next instanceof Error) throw next
    return new Response(next.body === undefined ? null : JSON.stringify(next.body), {
      status: next.status ?? 200,
      headers: {'Content-Type': 'application/json', ...next.headers},
    })
  }
  return {fetch, calls}
}

const client = (answers, options = {}) => {
  const {fetch, calls} = stubFetch(answers)
  return {docreel: new Docreel({apiKey: KEY, fetch, ...options}), calls}
}

const guide = (id, extra = {}) => ({id, title: `Guide ${id}`, goal: 'Invite a teammate', startUrl: '/', status: 'fresh', statusText: null, stepCount: 3, published: true, createdAt: '2026-12-02T16:20:31.000Z', lastRunAt: null, links: null, ...extra})
const run = (id, extra = {}) => ({id, guideId: 'g1', kind: 'record', trigger: 'api', status: 'queued', createdAt: '', startedAt: null, finishedAt: null, error: null, counts: {changed: 0, healed: 0, broken: 0}, version: null, ...extra})

test('sends the key as a bearer token to /api/v1', async () => {
  const {docreel, calls} = client([{body: {data: [], nextCursor: null}}])
  await docreel.guides.list()
  assert.equal(calls[0].url, 'https://app.docreel.io/api/v1/guides')
  assert.equal(calls[0].method, 'GET')
  assert.equal(calls[0].headers.Authorization, `Bearer ${KEY}`)
  assert.match(calls[0].headers['User-Agent'], /^docreel-sdk\//)
})

test('every endpoint hits the documented method and path', async () => {
  const {docreel, calls} = client([])
  await docreel.guides.list({limit: 10, status: 'broken', cursor: 'c1'})
  await docreel.guides.get('g 1')
  await docreel.guides.create({goal: 'Invite a teammate with the Editor role', startUrl: '/settings/team'})
  await docreel.guides.rerecord('g1')
  await docreel.guides.versions('g1', {limit: 5})
  await docreel.guides.runs('g1')
  await docreel.runs.get('r1')
  await docreel.project.get()
  await docreel.project.update({voice: 'brian', captions: {style: 'light'}})
  await docreel.request('GET', '/something-new')
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url.replace('https://app.docreel.io/api/v1', '')}`), [
    'GET /guides?limit=10&cursor=c1&status=broken',
    'GET /guides/g%201',
    'POST /guides',
    'POST /guides/g1/rerecord',
    'GET /guides/g1/versions?limit=5',
    'GET /guides/g1/runs',
    'GET /runs/r1',
    'GET /project',
    'PATCH /project',
    'GET /something-new',
  ])
  assert.deepEqual(calls[2].body, {goal: 'Invite a teammate with the Editor role', startUrl: '/settings/team'})
  assert.equal(calls[2].headers['Content-Type'], 'application/json')
  assert.deepEqual(calls[8].body, {voice: 'brian', captions: {style: 'light'}})
})

test('listAll follows nextCursor', async () => {
  const {docreel, calls} = client([
    {body: {data: [guide('a'), guide('b')], nextCursor: 'b'}},
    {body: {data: [guide('c')], nextCursor: null}},
  ])
  const ids = []
  for await (const g of docreel.guides.listAll({status: 'fresh'})) ids.push(g.id)
  assert.deepEqual(ids, ['a', 'b', 'c'])
  assert.match(calls[1].url, /cursor=b/)
  assert.match(calls[1].url, /status=fresh/)
})

test('API errors become typed errors with the code and message', async () => {
  const cases = [
    [400, 'invalid_goal', DocreelValidationError],
    [401, 'unauthorized', DocreelAuthenticationError],
    [403, 'plan_required', DocreelPermissionError],
    [404, 'not_found', DocreelNotFoundError],
    [409, 'still_drafting', DocreelConflictError],
  ]
  for (const [status, code, Type] of cases) {
    const {docreel} = client([{status, body: {error: {code, message: `msg ${code}`}}}])
    await assert.rejects(docreel.guides.rerecord('g1'), (error) => {
      assert.ok(error instanceof Type, `${status} is ${Type.name}`)
      assert.equal(error.status, status)
      assert.equal(error.code, code)
      assert.equal(error.message, `msg ${code}`)
      return true
    })
  }
})

test('retries a rate limit after Retry-After, and records rate-limit headers', async () => {
  const {docreel, calls} = client([
    {status: 429, headers: {'Retry-After': '0'}, body: {error: {code: 'rate_limited', message: 'Too many'}}},
    {body: run('r1'), headers: {'X-RateLimit-Limit': '30', 'X-RateLimit-Remaining': '29', 'X-RateLimit-Reset': '1765000000'}},
  ])
  const result = await docreel.guides.rerecord('g1')
  assert.equal(result.id, 'r1')
  assert.equal(calls.length, 2)
  assert.deepEqual(docreel.rateLimit, {limit: 30, remaining: 29, reset: 1765000000})
})

test('gives up after maxRetries with a DocreelRateLimitError', async () => {
  const limited = {status: 429, headers: {'Retry-After': '0'}, body: {error: {code: 'rate_limited', message: 'Too many'}}}
  const {docreel, calls} = client([limited, limited], {maxRetries: 1})
  await assert.rejects(docreel.guides.list(), DocreelRateLimitError)
  assert.equal(calls.length, 2)
})

test('does not retry a failed create (it is not safe to send twice)', async () => {
  const {docreel, calls} = client([{status: 500, body: {error: {code: 'internal_error', message: 'oops'}}}])
  await assert.rejects(docreel.guides.create({goal: 'Export invoices as CSV'}))
  assert.equal(calls.length, 1)
})

test('no key: fails before calling the API', async () => {
  const saved = process.env.DOCREEL_API_KEY
  delete process.env.DOCREEL_API_KEY
  const {fetch, calls} = stubFetch([])
  await assert.rejects(new Docreel({fetch}).guides.list(), DocreelAuthenticationError)
  assert.equal(calls.length, 0)
  if (saved !== undefined) process.env.DOCREEL_API_KEY = saved
})

test('runs.wait polls until the run is done', async () => {
  const {docreel, calls} = client([
    {body: run('r1', {status: 'queued'})},
    {body: run('r1', {status: 'running'})},
    {body: run('r1', {status: 'done', version: {id: 'v', number: 8, published: true}})},
  ])
  const seen = []
  const result = await docreel.runs.wait('r1', {intervalMs: 1, onUpdate: (r) => seen.push(r.status)})
  assert.equal(result.version.number, 8)
  assert.deepEqual(seen, ['queued', 'running', 'done'])
  assert.equal(calls.length, 3)
})

test('runs.wait times out', async () => {
  const {docreel} = client(Array.from({length: 10}, () => ({body: run('r1', {status: 'running'})})))
  await assert.rejects(docreel.runs.wait('r1', {intervalMs: 5, timeoutMs: 12}), DocreelTimeoutError)
})

test('guides.wait waits for the draft and the first recording', async () => {
  const detail = (status, activeRun) => ({...guide('g1', {status}), steps: [], liveVersion: null, activeRun, lastRun: null})
  const {docreel} = client([
    {body: detail('drafting', run('d', {kind: 'draft', status: 'running'}))},
    {body: detail('ready', run('r', {status: 'queued'}))},
    {body: detail('changed', null)},
  ])
  const g = await docreel.guides.wait('g1', {intervalMs: 1})
  assert.equal(g.status, 'changed')
})

test('the deploy hook needs no key and passes wait', async () => {
  const {fetch, calls} = stubFetch([{body: {ok: true, queued: 12, startsAt: '2026-12-03T12:10:00.000Z'}}])
  const docreel = new Docreel({fetch})
  const result = await docreel.hooks.trigger('tok_123', {wait: 600})
  assert.equal(result.queued, 12)
  assert.equal(calls[0].url, 'https://app.docreel.io/api/hooks/tok_123?wait=600')
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].headers.Authorization, undefined)
  await docreel.hooks.trigger('https://app.docreel.io/api/hooks/tok_456')
  assert.equal(calls[1].url, 'https://app.docreel.io/api/hooks/tok_456')
})

test('screenshotUrl fills in the step', () => {
  assert.equal(screenshotUrl({screenshot: 'https://app.docreel.io/e/g1/{step}.png'}, 3), 'https://app.docreel.io/e/g1/3.png')
})

// ---- Webhooks: the exact scheme from docs/webhooks.md ----

const SECRET = 'whsec_test'
const body = JSON.stringify({id: 'evt_1', type: 'step.broken', createdAt: '2026-12-02T18:29:41.000Z', data: {guide: {id: 'g1', title: 'Invite', status: 'broken'}}})
/** Signed the way the docs' Node example verifies. */
const docsSignature = (raw, t) => `t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex')}`

test('verifyWebhook accepts a signature made as the docs describe', async () => {
  const t = Math.floor(Date.now() / 1000)
  const event = await verifyWebhook(body, docsSignature(body, t), SECRET)
  assert.equal(event.type, 'step.broken')
  assert.equal(event.data.guide.id, 'g1')
  // Raw bytes work too.
  const fromBytes = await verifyWebhook(new TextEncoder().encode(body), docsSignature(body, t), SECRET)
  assert.equal(fromBytes.id, 'evt_1')
})

test('signWebhook matches node:crypto', async () => {
  assert.equal(await signWebhook(body, SECRET, 1765000000), docsSignature(body, 1765000000))
})

test('verifyWebhook rejects a wrong secret, a changed body, an old event and a missing header', async () => {
  const t = Math.floor(Date.now() / 1000)
  await assert.rejects(verifyWebhook(body, docsSignature(body, t), 'whsec_other'), DocreelSignatureVerificationError)
  await assert.rejects(verifyWebhook(`${body} `, docsSignature(body, t), SECRET), DocreelSignatureVerificationError)
  await assert.rejects(verifyWebhook(body, docsSignature(body, t - 301), SECRET), /more than 300 seconds/)
  await assert.rejects(verifyWebhook(body, undefined, SECRET), /missing/)
  assert.equal(await isValidWebhook(body, docsSignature(body, t), SECRET), true)
  assert.equal(await isValidWebhook(body, 'garbage', SECRET), false)
})

test('the CommonJS build works', () => {
  const require = createRequire(import.meta.url)
  const cjs = require('../dist/index.cjs')
  assert.equal(typeof cjs.Docreel, 'function')
  assert.equal(typeof cjs.verifyWebhook, 'function')
})
