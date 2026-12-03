export {Docreel, DEFAULT_BASE_URL, VERSION, hookUrl, screenshotUrl} from './client'
export type {DocreelOptions, WaitOptions} from './client'

export {
  DocreelError,
  DocreelValidationError,
  DocreelAuthenticationError,
  DocreelPermissionError,
  DocreelNotFoundError,
  DocreelConflictError,
  DocreelRateLimitError,
  DocreelServerError,
  DocreelConnectionError,
  DocreelTimeoutError,
  DocreelSignatureVerificationError,
} from './errors'

export {
  verifyWebhook,
  isValidWebhook,
  signWebhook,
  SIGNATURE_HEADER,
  EVENT_HEADER,
  DELIVERY_HEADER,
  DEFAULT_TOLERANCE_SECONDS,
} from './webhooks'
export type {
  WebhookEvent,
  WebhookEventType,
  RunFinishedEvent,
  VersionPublishedEvent,
  StepBrokenEvent,
  PingEvent,
  VerifyOptions,
} from './webhooks'

export type {
  CaptionStyle,
  CreateGuideParams,
  CreateGuideResult,
  Guide,
  GuideDetail,
  GuideLinks,
  GuideStatus,
  GuideStep,
  HookResult,
  List,
  ListGuidesParams,
  LogLine,
  Page,
  Project,
  RateLimit,
  Run,
  RunCounts,
  RunKind,
  RunStatus,
  RunTrigger,
  StepStatus,
  UpdateProjectParams,
  Version,
  VersionStep,
  Voice,
} from './types'
