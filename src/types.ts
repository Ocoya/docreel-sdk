/**
 * The JSON the Docreel REST API returns (https://docs.docreel.io/api).
 * Timestamps are ISO 8601 strings.
 */

/** Where a guide stands. `broken` keeps the previous version live. */
export type GuideStatus = 'drafting' | 'ready' | 'fresh' | 'changed' | 'healed' | 'broken' | 'failed'

/** How one step of a recording compares with the previous version. */
export type StepStatus = 'unchanged' | 'changed' | 'new' | 'healed' | 'broken'

export type RunKind = 'draft' | 'record'
export type RunTrigger = 'api' | 'manual' | 'hook' | 'schedule' | 'create'
export type RunStatus = 'queued' | 'running' | 'done' | 'failed'

/** Narration voices. Every voice speaks every language. */
export type Voice = 'sarah' | 'alice' | 'river' | 'matilda' | 'brian' | 'eric' | 'chris' | 'george'

export type CaptionStyle = {
  /** `dark` or `light` pill, `outline` (text with no box) or `off` (no captions in the video). */
  style: 'dark' | 'light' | 'outline' | 'off'
  size: 's' | 'm' | 'l'
  position: 'bottom' | 'top'
}

/** Stable links: they always serve the guide's newest live version. */
export type GuideLinks = {
  player: string
  embed: string
  /** The video in the project's main language. */
  video: string
  /** One video per language, keyed by language code. */
  videos: Record<string, string>
  poster: string
  /** Replace `{step}` with a step number from 1, or use `screenshotUrl()`. */
  screenshot: string
}

export type Guide = {
  id: string
  title: string
  goal: string
  startUrl: string
  status: GuideStatus
  statusText: string | null
  stepCount: number
  published: boolean
  createdAt: string
  lastRunAt: string | null
  /** `null` until the guide has a live version. */
  links: GuideLinks | null
}

export type GuideStep = {
  number: number
  action: string
  intent: string | null
  /** Narration per language code. */
  narration: Record<string, string>
}

export type VersionStep = {
  number: number
  status: StepStatus
  narration: string | null
  /** Share of pixels that changed against the previous version, 0 to 1. */
  diffRatio: number | null
  error: string | null
  screenshot: string | null
  diffImage: string | null
  /** Set when the element moved or was renamed and was found again. */
  healed: { from: unknown, to: unknown } | null
  /** Seconds into the video where this step happens. */
  videoTime: number | null
}

export type Version = {
  id: string
  number: number
  published: boolean
  /** True on the version the guide's stable links serve. */
  live: boolean
  status: string
  runId: string
  createdAt: string
  durationSeconds: number | null
  /** Video URL per language code. These URLs never change. */
  videos: Record<string, string | null>
  steps: VersionStep[]
}

export type RunCounts = { changed: number, healed: number, broken: number }

export type LogLine = { at: string, level: 'info' | 'warn' | 'error', text: string }

export type Run = {
  id: string
  guideId: string
  kind: RunKind
  trigger: RunTrigger
  status: RunStatus
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  error: string | null
  counts: RunCounts
  version: { id: string, number: number, published: boolean } | null
  /** The last 50 log lines; only on `runs.get()`. */
  log?: LogLine[]
}

export type GuideDetail = Guide & {
  steps: GuideStep[]
  liveVersion: Version | null
  /** The run queued or in progress, if any. */
  activeRun: Run | null
  /** The last finished run. */
  lastRun: Run | null
}

export type Project = {
  id: string
  name: string
  baseUrl: string
  languages: string[]
  webhookUrl: string | null
  voice: Voice
  captions: CaptionStyle
}

export type Page<T> = { data: T[], nextCursor: string | null }
export type List<T> = { data: T[] }

export type ListGuidesParams = { limit?: number, cursor?: string, status?: GuideStatus }
export type CreateGuideParams = {
  /** The task, as a customer would ask it, 8 to 500 characters. */
  goal: string
  /** A path such as `/settings/team`, or a full URL on the project's app. Default `/`. */
  startUrl?: string
}
export type CreateGuideResult = { guide: Guide, run: Run }
export type UpdateProjectParams = { voice?: Voice, captions?: Partial<CaptionStyle> }

/** What the deploy hook answers. */
export type HookResult = { ok: boolean, queued: number, startsAt?: string, skipped?: string }

/** Rate-limit headers from the last answer. */
export type RateLimit = { limit: number, remaining: number, reset: number }
