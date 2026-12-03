// Runs the built CLI (dist/cli.js) against a stand-in Docreel API.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const BIN = fileURLToPath(new URL('../dist/cli.js', import.meta.url))
const KEY = 'dr_live_test_0000000000000000000000'

const guide = (id, status = 'fresh') => ({id, title: `Guide ${id}`, goal: 'x', startUrl: '/', status, statusText: null, stepCount: 3, published: true, createdAt: '', lastRunAt: null, links: null})
const run = (id, guideId, extra = {}) => ({id, guideId, kind: 'record', trigger: 'api', status: 'queued', createdAt: '', startedAt: null, finishedAt: null, error: null, counts: {changed: 0, healed: 0, broken: 0}, version: null, ...extra})

/** A tiny Docreel: two guides (plus one drafting); r1 publishes v8, r2 breaks a step. */
const startApi = () => new Promise((resolve) => {
  const seen = []
  const polls = {}
  const server = createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      const url = new URL(req.url, 'http://x')
      seen.push(`${req.method} ${url.pathname}${url.search}`)
      const send = (status, body) => res.writeHead(status, {'Content-Type': 'application/json'}).end(JSON.stringify(body))
      if (url.pathname.startsWith('/api/hooks/')) return send(200, {ok: true, queued: 2})
      if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, {error: {code: 'unauthorized', message: 'This API key is not valid or has been revoked.'}})
      if (url.pathname === '/api/v1/guides') return send(200, {data: [guide('g1'), guide('g2'), guide('g3', 'drafting')], nextCursor: null})
      const rerecord = url.pathname.match(/^\/api\/v1\/guides\/(\w+)\/rerecord$/)
      if (rerecord) return send(201, run(rerecord[1] === 'g1' ? 'r1' : 'r2', rerecord[1]))
      const detail = url.pathname.match(/^\/api\/v1\/guides\/(\w+)$/)
      if (detail) return send(200, {...guide(detail[1]), steps: [], liveVersion: null, activeRun: run(detail[1] === 'g1' ? 'r1' : 'r2', detail[1], {trigger: 'hook'}), lastRun: null})
      const runMatch = url.pathname.match(/^\/api\/v1\/runs\/(\w+)$/)
      if (runMatch) {
        const id = runMatch[1]
        polls[id] = (polls[id] || 0) + 1
        if (polls[id] < 2) return send(200, run(id, id === 'r1' ? 'g1' : 'g2', {status: 'running'}))
        if (id === 'r1') return send(200, run('r1', 'g1', {status: 'done', counts: {changed: 2, healed: 1, broken: 0}, version: {id: 'v8', number: 8, published: true}}))
        return send(200, run('r2', 'g2', {status: 'done', counts: {changed: 0, healed: 0, broken: 1}, version: {id: 'v3', number: 3, published: false}}))
      }
      send(404, {error: {code: 'not_found', message: 'No such endpoint.'}})
    })
  })
  server.listen(0, '127.0.0.1', () => resolve({server, seen, base: `http://127.0.0.1:${server.address().port}`}))
})

const cli = (args, env) => new Promise((resolve) => {
  const child = spawn(process.execPath, [BIN, ...args], {env: {PATH: process.env.PATH, NO_COLOR: '1', ...env}})
  let stdout = '', stderr = ''
  child.stdout.on('data', (c) => { stdout += c })
  child.stderr.on('data', (c) => { stderr += c })
  child.on('close', (code) => resolve({code, stdout, stderr}))
})

test('rerecord --wait with an API key re-records every finished guide and reports', async () => {
  const {server, seen, base} = await startApi()
  const out = await cli(['rerecord', '--wait', '--interval', '0', '--base-url', base], {DOCREEL_API_KEY: KEY})
  server.close()
  assert.ok(seen.includes('POST /api/v1/guides/g1/rerecord'))
  assert.ok(seen.includes('POST /api/v1/guides/g2/rerecord'))
  assert.ok(!seen.includes('POST /api/v1/guides/g3/rerecord'), 'drafting guides are skipped')
  assert.match(out.stdout, /Queued 2 guides/)
  assert.match(out.stdout, /Guide g1 · v8 live · 2 changed, 1 healed/)
  assert.match(out.stdout, /Guide g2 · 1 broken; the previous version stays live/)
  assert.equal(out.code, 1, 'a broken step fails the job')
})

test('--no-fail and --json', async () => {
  const {server, base} = await startApi()
  const out = await cli(['rerecord', 'g1', '--wait', '--interval', '0', '--json', '--no-fail', '--base-url', base], {DOCREEL_API_KEY: KEY})
  server.close()
  assert.equal(out.code, 0)
  const parsed = JSON.parse(out.stdout)
  assert.equal(parsed.runs[0].version.number, 8)
})

test('the deploy hook needs no key; --wait follows the runs when a key is set', async () => {
  const {server, seen, base} = await startApi()
  const plain = await cli(['rerecord', '--base-url', base], {DOCREEL_HOOK: `${base}/api/hooks/tok`})
  assert.equal(plain.code, 0)
  assert.match(plain.stdout, /Queued 2 guides/)
  const waited = await cli(['rerecord', '--wait', '--interval', '0', '--no-fail', '--base-url', base], {DOCREEL_HOOK: `${base}/api/hooks/tok`, DOCREEL_API_KEY: KEY})
  server.close()
  assert.equal(seen.filter((s) => s === 'POST /api/hooks/tok').length, 2)
  assert.ok(!seen.some((s) => s.endsWith('/rerecord')), 'the hook path makes no rerecord calls')
  assert.match(waited.stdout, /Guide g1 · v8 live/)
})

test('--delay is sent as ?wait=', async () => {
  const {server, seen, base} = await startApi()
  await cli(['rerecord', '--hook', 'tok', '--delay', '600', '--base-url', base], {})
  server.close()
  assert.ok(seen.includes('POST /api/hooks/tok?wait=600'))
})

test('no key and no hook: a clear message and exit 1', async () => {
  const out = await cli(['rerecord'], {})
  assert.equal(out.code, 1)
  assert.match(out.stderr, /DOCREEL_API_KEY/)
  assert.match(out.stderr, /DOCREEL_HOOK/)
})

test('a refused key shows the API message', async () => {
  const {server, base} = await startApi()
  const out = await cli(['guides', '--base-url', base], {DOCREEL_API_KEY: 'dr_live_wrong'})
  server.close()
  assert.equal(out.code, 1)
  assert.match(out.stderr, /not valid or has been revoked/)
})

test('guides lists titles and statuses', async () => {
  const {server, base} = await startApi()
  const out = await cli(['guides', '--base-url', base], {DOCREEL_API_KEY: KEY})
  server.close()
  assert.match(out.stdout, /Guide g1 · fresh · g1/)
  assert.match(out.stdout, /Guide g3 · drafting/)
})

test('--help and --version', async () => {
  assert.match((await cli(['--help'], {})).stdout, /docreel rerecord/)
  assert.match((await cli(['--version'], {})).stdout, /^\d+\.\d+\.\d+/)
})
