<p align="center">
  <a href="https://www.docreel.io"><img src="https://www.docreel.io/npm/sdk/banner.jpg" alt="Docreel SDK: ship, and your help docs re-record themselves" width="100%" /></a>
</p>

<h1 align="center">@docreel/sdk</h1>

<p align="center">
  <b>Ship, and your help docs re-record themselves.</b><br />
  The typed TypeScript client for <a href="https://www.docreel.io">Docreel</a>, a one-line CLI for your deploy pipeline, and signed webhooks. Narrated help videos and ringed step screenshots of your app that never show an old screen.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@docreel/sdk"><img src="https://img.shields.io/npm/v/@docreel/sdk?style=flat-square&color=E5243B&label=npm" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@docreel/sdk"><img src="https://img.shields.io/npm/dm/@docreel/sdk?style=flat-square&color=C8102E" alt="npm downloads" /></a>
  <a href="https://bundlephobia.com/package/@docreel/sdk"><img src="https://img.shields.io/badge/dependencies-0-111114?style=flat-square" alt="zero dependencies" /></a>
  <a href="#-reference"><img src="https://img.shields.io/badge/types-included-E5243B?style=flat-square" alt="TypeScript types included" /></a>
  <a href="#licence"><img src="https://img.shields.io/badge/licence-MIT-111114?style=flat-square" alt="MIT" /></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@docreel/sdk"><img src="https://www.docreel.io/npm/sdk/btn-npm.png" alt="npm i @docreel/sdk" height="48" /></a>
  <a href="#-re-record-from-ci"><img src="https://www.docreel.io/npm/sdk/btn-actions.png" alt="GitHub Actions" height="48" /></a>
  <a href="https://app.docreel.io"><img src="https://www.docreel.io/npm/mcp/btn-key.png" alt="Get your API key" height="48" /></a>
  <a href="https://docs.docreel.io/sdk"><img src="https://www.docreel.io/npm/mcp/btn-docs.png" alt="Read the docs" height="48" /></a>
</p>

<p align="center">
  <sub>Working with an AI agent? Add the Docreel MCP server:</sub><br />
  <a href="https://cursor.com/en/install-mcp?name=docreel&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBkb2NyZWVsL21jcCJdLCJlbnYiOnsiRE9DUkVFTF9BUElfS0VZIjoieW91ci1hcGkta2V5In19"><img src="https://www.docreel.io/npm/mcp/btn-cursor.png" alt="Add to Cursor" height="40" /></a>
  <a href="https://vscode.dev/redirect/mcp/install?name=docreel&inputs=%5B%7B%22type%22%3A%22promptString%22%2C%22id%22%3A%22docreel-key%22%2C%22description%22%3A%22Docreel%20project%20API%20key%20(dr_live_...)%22%2C%22password%22%3Atrue%7D%5D&config=%7B%22type%22%3A%22stdio%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40docreel%2Fmcp%22%5D%2C%22env%22%3A%7B%22DOCREEL_API_KEY%22%3A%22%24%7Binput%3Adocreel-key%7D%22%7D%7D"><img src="https://www.docreel.io/npm/mcp/btn-vscode.png" alt="Install in VS Code" height="40" /></a>
  <a href="https://www.npmjs.com/package/@docreel/mcp"><img src="https://www.docreel.io/npm/mcp/btn-claude.png" alt="Add to Claude" height="40" /></a>
</p>

<br />

## ⚡ 30-second start

**In your pipeline**, after the deploy step. One line re-records every guide against what you just shipped and fails the job if a step broke:

```bash
DOCREEL_API_KEY=dr_live_... npx -y @docreel/sdk rerecord --wait
```

**In your code:**

```bash
npm i @docreel/sdk
```

```ts
import { Docreel } from '@docreel/sdk'

const docreel = new Docreel({ apiKey: process.env.DOCREEL_API_KEY })

// One sentence in, a narrated video and a screenshot per step out.
const { guide } = await docreel.guides.create({ goal: 'Export invoices as CSV', startUrl: '/billing' })
const ready = await docreel.guides.wait(guide.id)

console.log(ready.links?.embed) // stable: always the newest live version
```

Get the key in [Docreel](https://app.docreel.io) under **Settings → API and MCP**. A key belongs to one project.

<p align="center">
  <img src="https://www.docreel.io/npm/sdk/flow.jpg" alt="You ship → Docreel re-records every guide → your pipeline gets the results and a signed webhook" width="100%" />
</p>

<br />

## ✨ What's in the box

<table>
  <tr>
    <td width="33%" valign="top">
      <img src="https://www.docreel.io/npm/sdk/pillar-client.jpg" alt="Typed client" width="100%" />
      <h3>A typed client</h3>
      Every <code>/api/v1</code> endpoint: guides, runs, versions and the project. Typed answers, typed errors, retries on rate limits, pagination and waiters. ESM and CommonJS, Node 18+, Bun, Deno and edge runtimes. Zero dependencies.
    </td>
    <td width="33%" valign="top">
      <img src="https://www.docreel.io/npm/sdk/pillar-cli.jpg" alt="One line in CI" width="100%" />
      <h3>One line in CI</h3>
      <code>docreel rerecord --wait</code> re-records after every release, prints what changed, healed or broke, and exits 1 when a guide needs attention. Works with the deploy hook alone, no API key needed.
    </td>
    <td width="33%" valign="top">
      <img src="https://www.docreel.io/npm/sdk/pillar-webhooks.jpg" alt="Signed webhooks" width="100%" />
      <h3>Signed webhooks</h3>
      <code>verifyWebhook()</code> checks the <code>Docreel-Signature</code> header in constant time, rejects stale events and hands you a typed <code>run.finished</code>, <code>version.published</code> or <code>step.broken</code> event.
    </td>
  </tr>
</table>

<br />

## 🚀 Re-record from CI

### GitHub Actions

Add your API key as a repository secret named `DOCREEL_API_KEY`, then make re-recording the last step of the deploy job:

```yaml
- name: Re-record help guides
  run: npx -y @docreel/sdk rerecord --wait
  env:
    DOCREEL_API_KEY: ${{ secrets.DOCREEL_API_KEY }}
```

```
✓ Queued 12 guides to re-record.
Waiting for 12 recordings…
✓ Invite a teammate · v8 live · 2 changed
✓ Change the billing email · v5 live · 1 healed
✗ Connect Slack alerts · 1 broken; the previous version stays live

12 finished · 11 new live versions · 1 needs attention
```

Rather not keep an API key in CI? Use the project's deploy hook (**Settings → Re-recording**) as `DOCREEL_HOOK`. It re-records every guide with one call:

```yaml
- run: npx -y @docreel/sdk rerecord
  env:
    DOCREEL_HOOK: ${{ secrets.DOCREEL_HOOK }}
```

Calling it from a build step, before the new version takes traffic? `--delay 600` starts the recordings ten minutes later.

### The CLI

```
docreel rerecord [GUIDE_ID ...] [--wait]   Re-record every guide, or only these
docreel guides [--status <status>]          List guides
docreel run <RUN_ID> [--wait]               Show a run, or wait for it to finish
```

| Flag | |
|---|---|
| `--wait` | Wait for the recordings and print what changed. Exit code 1 if a run failed or a step broke. |
| `--hook <url>` | Deploy hook URL (or `DOCREEL_HOOK`). Re-records every guide with one call. `--wait` with a hook also needs `DOCREEL_API_KEY`, to follow the runs. |
| `--delay <seconds>` | Start the recordings later, up to 3600 (deploy hook only). |
| `--timeout <minutes>` | Stop waiting after this long. Default 30. The recordings carry on in Docreel. |
| `--interval <seconds>` | How often to check while waiting. Default 10. |
| `--no-fail` | Exit 0 even when a guide needs attention. |
| `--json` | JSON on stdout, text on stderr. |
| `--api-key <key>` | Instead of `DOCREEL_API_KEY`. |

<br />

## 📚 Reference

### `new Docreel(options?)`

| Option | Default | |
|---|---|---|
| `apiKey` | `DOCREEL_API_KEY` | Project API key, `dr_live_...` |
| `baseUrl` | `https://app.docreel.io` | Or `DOCREEL_BASE_URL` |
| `timeoutMs` | `60000` | Per request |
| `maxRetries` | `2` | Rate limits (after `Retry-After`), server errors and dropped connections on reads. A failed `create` is never sent twice. |
| `fetch` | global `fetch` | Bring your own for proxies or tests |

### Guides

| Method | Endpoint | Returns |
|---|---|---|
| `guides.list({ limit?, cursor?, status? })` | `GET /guides` | `{ data: Guide[], nextCursor }` |
| `guides.listAll({ status? })` | every page | `AsyncGenerator<Guide>` |
| `guides.get(id)` | `GET /guides/:id` | `GuideDetail`: steps, narration, `liveVersion`, `activeRun`, `lastRun` |
| `guides.create({ goal, startUrl? })` | `POST /guides` | `{ guide, run }`: the draft run; the recording starts by itself |
| `guides.rerecord(id)` | `POST /guides/:id/rerecord` | `Run`, or the run already queued |
| `guides.versions(id, { limit? })` | `GET /guides/:id/versions` | `{ data: Version[] }`, newest first |
| `guides.runs(id, { limit? })` | `GET /guides/:id/runs` | `{ data: Run[] }`, newest first |
| `guides.wait(id, { intervalMs?, timeoutMs?, onUpdate? })` | polls `GET /guides/:id` | `GuideDetail` once nothing is queued or running |

### Runs, project and deploy hook

| Method | Endpoint | Returns |
|---|---|---|
| `runs.get(id)` | `GET /runs/:id` | `Run` with counts, version and the last 50 log lines |
| `runs.wait(id, { intervalMs?, timeoutMs?, onUpdate? })` | polls `GET /runs/:id` | `Run` once `done` or `failed` |
| `project.get()` | `GET /project` | `Project`: name, app URL, languages, voice, captions |
| `project.update({ voice?, captions? })` | `PATCH /project` | `Project`; applies from the next recording |
| `hooks.trigger(urlOrToken, { wait? })` | `POST /api/hooks/:token` | `{ ok, queued, startsAt? }`; needs no API key |
| `request(method, path, body?)` | any `/api/v1` path | for endpoints newer than this SDK |

`docreel.rateLimit` holds the last answer's `X-RateLimit-*` headers. `screenshotUrl(guide.links, 3)` fills in a step's screenshot link.

### Stable links

A guide's `links` (`player`, `embed`, `video`, `videos[lang]`, `poster`, `screenshot`) always serve the newest live version, so put those in your help center. The URLs inside a `Version` are fixed to that version. `links` is `null` until the first recording is live.

```ts
const guide = await docreel.guides.get('cmx6c3nwg0000k2kpnij5aqo5')
const html = `<iframe src="${guide.links!.embed}" allow="fullscreen"></iframe>`
```

### Errors

Every error is a `DocreelError` with `status`, `code` and the API's `message`, which says what to do:

| Class | Status | Codes |
|---|---|---|
| `DocreelValidationError` | 400 | `invalid_goal`, `invalid_start_url`, `invalid_status`, `invalid_cursor`, `invalid_voice` … |
| `DocreelAuthenticationError` | 401 | `unauthorized` |
| `DocreelPermissionError` | 403 | `plan_required` |
| `DocreelNotFoundError` | 404 | `not_found` |
| `DocreelConflictError` | 409 | `still_drafting` |
| `DocreelRateLimitError` | 429 | `rate_limited`, with `retryAfter` in seconds |
| `DocreelServerError` | 5xx | `internal_error` |
| `DocreelConnectionError`, `DocreelTimeoutError` | none | no answer in time |

```ts
import { DocreelConflictError } from '@docreel/sdk'

try {
  await docreel.guides.rerecord(id)
} catch (error) {
  if (error instanceof DocreelConflictError) console.log('Still drafting; it records itself when the draft ends.')
  else throw error
}
```

### Webhooks

```ts
import { verifyWebhook } from '@docreel/sdk'

// Next.js route handler; any framework works as long as you pass the raw body.
export async function POST(request: Request) {
  const event = await verifyWebhook(
    await request.text(),
    request.headers.get('docreel-signature'),
    process.env.DOCREEL_WEBHOOK_SECRET!, // whsec_..., from Settings → Webhooks
  )
  if (event.type === 'step.broken') {
    console.log(`${event.data.guide.title} broke at step ${event.data.step.number}: ${event.data.step.error}`)
  }
  return new Response(null, { status: 204 })
}
```

`verifyWebhook(rawBody, header, secret, { toleranceSeconds? })` throws `DocreelSignatureVerificationError` on a missing or wrong signature, or an event older than five minutes. `isValidWebhook()` answers `true` or `false` instead, and `signWebhook(body, secret)` makes a valid header for your own tests. Use the `Docreel-Delivery` header to skip a retried delivery you've already handled.

<br />

## ❓ FAQ

<details>
<summary><b>Which plan do I need?</b></summary>

The REST API, and so the client, comes with the Scale plan; other plans answer `plan_required`. The deploy hook and webhooks work on every paid plan, so `docreel rerecord` with `DOCREEL_HOOK` does too. Every plan starts with a 14-day free trial.
</details>

<details>
<summary><b>What are the rate limits?</b></summary>

Per key: 120 reads and 30 writes a minute, and 30 new guides an hour. The client waits and retries a rate-limited call up to `maxRetries` times. The CLI paces its checks to stay under the read limit however many guides you have.
</details>

<details>
<summary><b>Does it work outside Node.js?</b></summary>

Yes. It uses only `fetch` and Web Crypto, so it runs in Bun, Deno, Cloudflare Workers and Vercel's edge runtime. The CLI needs Node.js 18 or newer.
</details>

<br />

## 🆘 Support

- Docs: [docs.docreel.io/sdk](https://docs.docreel.io/sdk) · [REST API](https://docs.docreel.io/api) · [Webhooks](https://docs.docreel.io/webhooks)
- Email: [support@docreel.io](mailto:support@docreel.io)
- Website: [docreel.io](https://www.docreel.io)

<a id="licence"></a>

<br />

## Licence

MIT © [Docreel](https://www.docreel.io)

<p align="center">
  <a href="https://www.docreel.io"><img src="https://www.docreel.io/brand/docreel-logo.svg" alt="Docreel" height="28" /></a>
</p>
