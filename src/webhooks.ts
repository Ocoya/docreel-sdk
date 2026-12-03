import {DocreelSignatureVerificationError} from './errors'
import type {Guide, Run, Version} from './types'

/**
 * Webhook signatures (https://docs.docreel.io/webhooks):
 * `Docreel-Signature: t=<unix seconds>,v1=<hex>`, where v1 is the HMAC-SHA256
 * of `${t}.${rawBody}` keyed with the signing secret (`whsec_...`).
 *
 * Uses Web Crypto, so it runs in Node 18+, Deno, Bun, Cloudflare Workers and
 * edge runtimes without any dependency.
 */

export const SIGNATURE_HEADER = 'docreel-signature'
export const EVENT_HEADER = 'docreel-event'
export const DELIVERY_HEADER = 'docreel-delivery'
export const DEFAULT_TOLERANCE_SECONDS = 300

type GuideRef = Pick<Guide, 'id' | 'title' | 'status'> & Partial<Guide>
type RunRef = Pick<Run, 'id' | 'kind' | 'status' | 'counts'> & Partial<Run>

export type RunFinishedEvent = {id: string, type: 'run.finished', createdAt: string, data: {run: RunRef, guide: GuideRef}}
export type VersionPublishedEvent = {id: string, type: 'version.published', createdAt: string, data: {guide: GuideRef, version: Version}}
export type StepBrokenEvent = {
  id: string
  type: 'step.broken'
  createdAt: string
  data: {
    guide: GuideRef
    run: RunRef
    step: {number: number, intent: string | null, narration: string | null, error: string | null}
    liveVersionId: string | null
  }
}
export type PingEvent = {id: string, type: 'ping', createdAt: string, data: Record<string, unknown>}

export type WebhookEvent = RunFinishedEvent | VersionPublishedEvent | StepBrokenEvent | PingEvent
export type WebhookEventType = WebhookEvent['type']

export type VerifyOptions = {
  /** Reject events older (or newer) than this many seconds. Default 300. */
  toleranceSeconds?: number
  /** Unix seconds to compare against; for tests. */
  now?: number
}

type RawBody = string | Uint8Array | ArrayBuffer

const encoder = new TextEncoder()

const subtle = async (): Promise<SubtleCrypto> => {
  const web = (globalThis as {crypto?: Crypto}).crypto
  if (web?.subtle) return web.subtle
  // Node 18 without the global: same API under node:crypto.
  const node = await import('node:crypto')
  return node.webcrypto.subtle as unknown as SubtleCrypto
}

const bytes = (body: RawBody) =>
  typeof body === 'string' ? encoder.encode(body) : body instanceof Uint8Array ? body : new Uint8Array(body)

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')

/** Compares two strings in time that depends only on their length. */
const safeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

const parseHeader = (header: string) => {
  const parts: Record<string, string[]> = {}
  for (const piece of header.split(',')) {
    const i = piece.indexOf('=')
    if (i < 0) continue
    const key = piece.slice(0, i).trim()
    ;(parts[key] ||= []).push(piece.slice(i + 1).trim())
  }
  return {t: parts.t?.[0], v1: parts.v1 || []}
}

/** Signs a body as Docreel does; handy for tests of your own webhook handler. */
export const signWebhook = async (rawBody: RawBody, secret: string, timestamp = Math.floor(Date.now() / 1000)) => {
  const crypto = await subtle()
  const key = await crypto.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign'])
  const payload = new Uint8Array([...encoder.encode(`${timestamp}.`), ...bytes(rawBody)])
  return `t=${timestamp},v1=${hex(await crypto.sign('HMAC', key, payload))}`
}

/**
 * Checks a delivery's signature and returns the parsed event. Throws
 * DocreelSignatureVerificationError when the header is missing, the signature
 * doesn't match or the event is older than the tolerance.
 *
 * Pass the raw body exactly as received, before any JSON parsing.
 */
export const verifyWebhook = async <E extends WebhookEvent = WebhookEvent>(
  rawBody: RawBody,
  signatureHeader: string | null | undefined,
  secret: string,
  {toleranceSeconds = DEFAULT_TOLERANCE_SECONDS, now = Date.now() / 1000}: VerifyOptions = {},
): Promise<E> => {
  const fail = (message: string) => new DocreelSignatureVerificationError(message, {code: 'invalid_signature'})
  if (!secret) throw fail('No signing secret given. Copy it (whsec_...) from Settings → Webhooks.')
  if (!signatureHeader) throw fail('The Docreel-Signature header is missing.')
  const {t, v1} = parseHeader(signatureHeader)
  const timestamp = Number(t)
  if (!t || !Number.isFinite(timestamp) || !v1.length) throw fail('The Docreel-Signature header is not in the form t=...,v1=....')
  if (Math.abs(now - timestamp) > toleranceSeconds) throw fail(`The event is more than ${toleranceSeconds} seconds old.`)
  const expected = parseHeader(await signWebhook(rawBody, secret, timestamp)).v1[0]!
  if (!v1.some((candidate) => safeEqual(candidate, expected))) throw fail('The signature does not match. Check the signing secret, and verify the raw body before parsing it.')
  const text = typeof rawBody === 'string' ? rawBody : new TextDecoder().decode(bytes(rawBody))
  try {
    return JSON.parse(text) as E
  }
  catch {
    throw fail('The body is not JSON.')
  }
}

/** Like verifyWebhook, but answers true or false instead of throwing. */
export const isValidWebhook = async (rawBody: RawBody, signatureHeader: string | null | undefined, secret: string, options?: VerifyOptions) => {
  try {
    await verifyWebhook(rawBody, signatureHeader, secret, options)
    return true
  }
  catch {
    return false
  }
}
