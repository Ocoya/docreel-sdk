#!/usr/bin/env node
/*
  docreel: re-record help guides from CI.

    docreel rerecord --wait          every guide, then wait for the results
    docreel rerecord GUIDE_ID ...    only these guides
    docreel guides --status broken   list guides
    docreel run RUN_ID --wait        follow one run

  Auth: DOCREEL_API_KEY (project API key), or DOCREEL_HOOK (the deploy hook
  URL) for `rerecord` without guide ids. Exit code 1 when a run fails or a
  step breaks, so a pipeline can flag it.
*/
import {Docreel, VERSION} from './client'
import {DocreelError} from './errors'
import type {Guide, Run} from './types'

const HELP = `docreel ${VERSION}: re-record Docreel help guides from your CI

Usage:
  docreel rerecord [GUIDE_ID ...] [--wait]   Re-record every guide, or only these
  docreel guides [--status <status>]          List guides
  docreel run <RUN_ID> [--wait]               Show a run, or wait for it to finish

Options:
  --wait               Wait for the recordings and print what changed
  --hook <url>         Deploy hook URL (or set DOCREEL_HOOK). Re-records every guide with one call
  --delay <seconds>    Start the recordings this much later, up to 3600 (deploy hook only)
  --timeout <minutes>  Give up waiting after this long. Default 30
  --interval <seconds> How often to check while waiting. Default 10
  --no-fail            Exit 0 even when a run fails or a step breaks
  --json               Print JSON on stdout instead of text
  --api-key <key>      Project API key (or set DOCREEL_API_KEY)
  --version, --help

Environment:
  DOCREEL_API_KEY   Project API key (dr_live_...), Settings → API and MCP
  DOCREEL_HOOK      Deploy hook URL, Settings → Re-recording

Docs: https://docs.docreel.io/sdk
`

type Flags = Record<string, string | boolean>

const parse = (argv: string[]) => {
  const flags: Flags = {}
  const positional: string[] = []
  const valued = new Set(['hook', 'delay', 'timeout', 'interval', 'api-key', 'status', 'base-url'])
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '-h') flags.help = true
    else if (arg === '-v') flags.version = true
    else if (arg.startsWith('--')) {
      const [name, inline] = arg.slice(2).split(/=(.*)/s) as [string, string | undefined]
      if (inline !== undefined) flags[name] = inline
      else if (valued.has(name)) flags[name] = argv[++i] ?? ''
      else flags[name] = true
    }
    else positional.push(arg)
  }
  return {flags, positional}
}

const {flags, positional} = parse(process.argv.slice(2))
const json = !!flags.json
/** Text goes to stderr in --json mode so stdout stays parseable. */
const say = (line = '') => (json ? process.stderr : process.stdout).write(`${line}\n`)
const color = process.stdout.isTTY && !process.env.NO_COLOR
const paint = (code: string, text: string) => color ? `\x1b[${code}m${text}\x1b[0m` : text
const red = (t: string) => paint('31', t), green = (t: string) => paint('32', t), dim = (t: string) => paint('2', t), bold = (t: string) => paint('1', t)

class Usage extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const num = (value: string | boolean | undefined, fallback: number) => {
  const n = Number(value)
  return value === undefined || typeof value === 'boolean' || !Number.isFinite(n) || n < 0 ? fallback : n
}

const client = () => new Docreel({apiKey: (flags['api-key'] as string) || undefined, baseUrl: (flags['base-url'] as string) || undefined})
const hasKey = () => !!((flags['api-key'] as string) || process.env.DOCREEL_API_KEY?.trim())

const summary = (run: Run) => {
  const {changed, healed, broken} = run.counts
  const parts = [changed && `${changed} changed`, healed && `${healed} healed`, broken && `${broken} broken`].filter(Boolean)
  const what = parts.length ? parts.join(', ') : 'no changes'
  if (run.status === 'failed') return red(`failed${run.error ? `: ${run.error}` : ''}`)
  if (broken) return red(`${what}; the previous version stays live`)
  if (run.version?.published) return green(`v${run.version.number} live`) + dim(` · ${what}`)
  return what
}

const failed = (run: Run) => run.status === 'failed' || run.counts.broken > 0

/** Follows runs until each is done or failed, printing each as it finishes. */
const follow = async (docreel: Docreel, runs: Run[], titles: Map<string, string>) => {
  const timeoutMs = num(flags.timeout, 30) * 60_000
  const baseInterval = num(flags.interval, 10) * 1000
  const deadline = Date.now() + timeoutMs
  const open = new Map(runs.filter((r) => r.status !== 'done' && r.status !== 'failed').map((r) => [r.id, r]))
  const final = new Map(runs.filter((r) => !open.has(r.id)).map((r) => [r.id, r]))
  const label = (run: Run) => titles.get(run.guideId) || run.guideId
  for (const run of final.values()) say(`${failed(run) ? red('✗') : green('✓')} ${label(run)} ${dim('·')} ${summary(run)}`)
  if (open.size) say(dim(`Waiting for ${open.size} recording${open.size === 1 ? '' : 's'}…`))

  while (open.size) {
    // Stay well under 120 reads a minute however many guides there are.
    await sleep(Math.max(baseInterval, open.size * 700))
    for (const id of [...open.keys()]) {
      const run = await docreel.runs.get(id)
      if (run.status === 'done' || run.status === 'failed') {
        open.delete(id)
        final.set(id, run)
        say(`${failed(run) ? red('✗') : green('✓')} ${label(run)} ${dim('·')} ${summary(run)}`)
      }
      else open.set(id, run)
    }
    if (open.size && Date.now() > deadline) {
      say(red(`Stopped waiting after ${timeoutMs / 60_000} minutes; ${open.size} still queued or running. They carry on in Docreel.`))
      break
    }
  }
  return {finished: [...final.values()], pending: [...open.values()]}
}

const report = (result: {finished: Run[], pending: Run[]}, extra: Record<string, unknown> = {}) => {
  const bad = result.finished.filter(failed)
  const published = result.finished.filter((r) => r.version?.published).length
  say()
  say(bold(`${result.finished.length} finished · ${published} new live version${published === 1 ? '' : 's'} · ${bad.length} need${bad.length === 1 ? 's' : ''} attention`) + (result.pending.length ? dim(` · ${result.pending.length} still running`) : ''))
  if (json) process.stdout.write(`${JSON.stringify({...extra, runs: result.finished, pending: result.pending}, null, 2)}\n`)
  if (!flags['no-fail'] && (bad.length || result.pending.length)) process.exitCode = 1
}

const rerecord = async () => {
  const hook = ((flags.hook as string) || process.env.DOCREEL_HOOK || process.env.DOCREEL_DEPLOY_HOOK || '').trim()
  const wait = !!flags.wait
  const titles = new Map<string, string>()

  // Only some guides: needs the API key.
  if (positional.length) {
    if (!hasKey()) throw new Usage('Re-recording single guides needs DOCREEL_API_KEY. To re-record every guide, set DOCREEL_HOOK instead.')
    const docreel = client()
    const runs: Run[] = []
    for (const id of positional) {
      const run = await docreel.guides.rerecord(id)
      runs.push(run)
      say(`${dim('→')} ${id} ${dim(`· run ${run.id} ${run.status}`)}`)
    }
    if (!wait) return json ? void process.stdout.write(`${JSON.stringify({runs}, null, 2)}\n`) : undefined
    return report(await follow(docreel, runs, titles))
  }

  // Every guide through the deploy hook: one call.
  if (hook) {
    const docreel = new Docreel({apiKey: 'unused', baseUrl: (flags['base-url'] as string) || undefined})
    const delay = Math.min(3600, num(flags.delay, 0))
    const result = await docreel.hooks.trigger(hook, {wait: delay})
    if (result.skipped) say(red(`Nothing queued: ${result.skipped}`))
    else say(`${green('✓')} Queued ${result.queued} guide${result.queued === 1 ? '' : 's'} to re-record${result.startsAt ? `, starting ${result.startsAt}` : ''}.`)
    if (!wait) return json ? void process.stdout.write(`${JSON.stringify(result, null, 2)}\n`) : undefined
    if (!hasKey()) throw new Usage('--wait follows the recordings with the REST API: set DOCREEL_API_KEY too. The guides are queued either way.')
    const api = client()
    // The hook made the runs; find them through each guide's run in progress.
    const runs: Run[] = []
    for await (const guide of api.guides.listAll()) {
      if (guide.status === 'drafting') continue
      titles.set(guide.id, guide.title)
      const detail = await api.guides.get(guide.id)
      if (detail.activeRun) runs.push(detail.activeRun)
    }
    if (delay) {
      say(dim(`Recordings start in ${delay}s.`))
      await sleep(delay * 1000)
    }
    return report(await follow(api, runs, titles), {queued: result.queued})
  }

  // Every guide through the API key.
  if (!hasKey()) throw new Usage('Set DOCREEL_API_KEY (Settings → API and MCP) or DOCREEL_HOOK (Settings → Re-recording).')
  const docreel = client()
  const guides: Guide[] = []
  for await (const guide of docreel.guides.listAll()) if (guide.status !== 'drafting') guides.push(guide)
  const runs: Run[] = []
  for (const guide of guides) {
    titles.set(guide.id, guide.title)
    runs.push(await docreel.guides.rerecord(guide.id))
  }
  say(`${green('✓')} Queued ${runs.length} guide${runs.length === 1 ? '' : 's'} to re-record.`)
  if (!wait) return json ? void process.stdout.write(`${JSON.stringify({runs}, null, 2)}\n`) : undefined
  return report(await follow(docreel, runs, titles))
}

const guides = async () => {
  if (!hasKey()) throw new Usage('Set DOCREEL_API_KEY (Settings → API and MCP).')
  const docreel = client()
  const all: Guide[] = []
  for await (const guide of docreel.guides.listAll({status: (flags.status as Guide['status']) || undefined})) all.push(guide)
  if (json) return void process.stdout.write(`${JSON.stringify(all, null, 2)}\n`)
  if (!all.length) return say(dim('No guides.'))
  const mark = (s: string) => s === 'broken' || s === 'failed' ? red('✗') : s === 'drafting' || s === 'ready' ? dim('…') : green('✓')
  for (const g of all) say(`${mark(g.status)} ${g.title} ${dim(`· ${g.status} · ${g.id}`)}`)
}

const run = async () => {
  if (!hasKey()) throw new Usage('Set DOCREEL_API_KEY (Settings → API and MCP).')
  const id = positional[0]
  if (!id) throw new Usage('Usage: docreel run <RUN_ID> [--wait]')
  const docreel = client()
  const current = await docreel.runs.get(id)
  if (!flags.wait) {
    if (json) return void process.stdout.write(`${JSON.stringify(current, null, 2)}\n`)
    return say(`${current.kind} run ${current.id} · ${current.status} · ${summary(current)}`)
  }
  return report(await follow(docreel, [current], new Map()))
}

const main = async () => {
  if (flags.version) return say(VERSION)
  const command = positional.shift()
  if (flags.help || !command || command === 'help') return void process.stdout.write(HELP)
  if (command === 'rerecord' || command === 're-record') return rerecord()
  if (command === 'guides') return guides()
  if (command === 'run') return run()
  throw new Usage(`Unknown command "${command}". Run docreel --help.`)
}

main().catch((error) => {
  if (error instanceof Usage) process.stderr.write(`${error.message}\n`)
  else if (error instanceof DocreelError) process.stderr.write(`${red('Docreel:')} ${error.message}${error.status ? dim(` (HTTP ${error.status}, ${error.code})`) : ''}\n`)
  else process.stderr.write(`${error?.stack || error}\n`)
  process.exitCode = 1
})
