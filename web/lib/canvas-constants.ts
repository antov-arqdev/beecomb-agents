// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
// ─── Model families ──────────────────────────────────────────────────────────

/** Single source of truth for Claude model families. Display names
 *  (formatModelName in utils.ts), context-window sizes, and cost rates all
 *  derive from this table — add new families here and nowhere else.
 *  Rates are blended $/M-token (0.75 × input + 0.25 × output per-MTok). */
export const CLAUDE_FAMILIES: ReadonlyArray<{ name: string; context: number; rate: number }> = [
  { name: 'fable',  context: 1_000_000, rate: 20 }, // $10 in / $50 out
  { name: 'mythos', context: 1_000_000, rate: 20 }, // $10 in / $50 out
  { name: 'opus',   context: 1_000_000, rate: 10 }, // $5 in / $25 out
  { name: 'sonnet', context: 1_000_000, rate: 6 },  // $3 in / $15 out
  { name: 'haiku',  context: 200_000,   rate: 2 },  // $1 in / $5 out
]

/** Regex alternation fragment of all Claude family names (e.g. 'fable|mythos|…'). */
export const CLAUDE_FAMILY_ALTERNATION = CLAUDE_FAMILIES.map(f => f.name).join('|')

/** Context window size by model family. Patterns are checked in order;
 *  first match wins. Matched against lower-cased model IDs. */
export const MODEL_FAMILY_CONTEXT: ReadonlyArray<{ pattern: RegExp; size: number }> = [
  ...CLAUDE_FAMILIES.map(f => ({ pattern: new RegExp(`${f.name}-\\d`), size: f.context })),
  // Codex/GPT models. Fallback only — Codex normally reports its own
  // authoritative window via event_msg.token_count.info.model_context_window.
  { pattern: /gpt-\d/, size: 400_000 },
]
/** Used when no family pattern matches (unknown model). */
export const DEFAULT_CONTEXT_SIZE = 200_000
/** Used when no model ID is available at all. */
export const FALLBACK_CONTEXT_SIZE = 1_000_000

// ─── Visibility threshold ───────────────────────────────────────────────────

/** Minimum opacity for an element to be considered visible (used for edge/draw culling) */
export const MIN_VISIBLE_OPACITY = 0.05

// ─── Agent spawn distance ───────────────────────────────────────────────────


// ─── Tool call dedup window (seconds) ──────────────────────────────────────

export const TOOL_DEDUP_WINDOW_S = 3

// ─── LocalStorage keys ─────────────────────────────────────────────────────

export const SOUND_PREF_KEY = 'agent-viz-sound'

// ─── Mock scenario buffer ──────────────────────────────────────────────────


// ─── Canvas drawing constants ────────────────────────────────────────────────

/** Seconds a message bubble stays fully visible */
export const BUBBLE_HOLD = 10
/** Seconds for bubble fade-in animation */
export const BUBBLE_FADE_IN = 0.3
/** Seconds for bubble fade-out animation */
export const BUBBLE_FADE_OUT = 1.5

// ─── Animation timing constants ─────────────────────────────────────────────

/** Most finished tool calls shown per agent */
export const TOOL_KEEP_PER_AGENT = 30
/** Seconds a finished tool call stays */
export const TOOL_KEEP_S = 10
/** Seconds a finished agent stays (dimmed) so its work can still be opened */
export const AGENT_KEEP_S = 10
export const AGENT_DONE_OPACITY = 0.55
/** Seconds before an orphan running tool fades out */
export const TOOL_MAX_RUNNING_S = 60 * 60
/** Seconds a discovery card stays visible before fading */
export const DISCOVERY_HOLD_S = 8
/** Speed multiplier for discovery lerp toward target position */
export const DISCOVERY_LERP_SPEED = 3
/** Seconds a message bubble is considered visible (for pruning) */
export const BUBBLE_VISIBLE_S = 12


// ─── Animation speed multipliers ─────────────────────────────────────────────
// Multiplied by deltaTime in the animation loop

export const ANIM_SPEED = {
  /** Agent fade-in (opacity per dt) */
  agentFadeIn: 3,
  agentGlide: 4,
  /** Agent scale-in (scale per dt) */
  agentScaleIn: 4,
  /** Agent fade-out after complete (opacity per dt) */
  agentFadeOut: 0.4,
  /** Agent scale-out after complete (scale per dt) */
  /** Tool fade-in (opacity per dt) */
  toolFadeIn: 4,
  /** Tool fade-out after complete/visible (opacity per dt) */
  toolFadeOut: 1.5,
  /** Edge fade-in (opacity per dt) */
  edgeFadeIn: 4,
  /** Discovery fade-in (opacity per dt) */
  discoveryFadeIn: 2,
  /** Discovery fade-out after hold expires (opacity per dt) */
  discoveryFadeOut: 0.5,
  /** Particle speed multiplier */
  particleSpeed: 1.2,
  /** Tasks handed over and results returned go by quickly, several times */
  handoverSpeed: 1.8,
  handoverPasses: 3,
  /** Default delta time cap (seconds) */
  maxDeltaTime: 0.1,
  /** Default delta time when time info unavailable */
  defaultDeltaTime: 0.016,
  /** Minimum ms between frames (60fps cap, with 1ms slack for timing jitter) */
  minFrameInterval: (1000 / 60) - 1,
} as const

// ─── UI panel constants ─────────────────────────────────────────────────────

/** Distance from bottom (px) before a scroll container is considered "at bottom" */
export const AUTO_SCROLL_THRESHOLD = 60

// ─── Camera / interaction constants ─────────────────────────────────────────

export const CAMERA = {
  /** Left space kept free for the card of the focused agent */
  cardInset: 250,
  /** Never leave less than this for the honeycomb because of the panels */
  minView: 220,
  panelsMinWidth: 1000,
  controlsInset: 60,
  /** Zoom per wheel pixel; pinch gestures send much smaller deltas */
  wheelZoom: 0.0015,
  pinchZoom: 0.01,
  maxWheelStep: 120,
  buttonZoom: 1.3,
  minZoom: 0.15,
  maxZoom: 4,
  velocityScale: 0.016,
} as const

// ─── Discovery card dimension helpers ───────────────────────────────────────

export const DISC_CHAR_W = 5.5
export const DISC_LABEL_CHAR_W = 6
export const DISC_MIN_W = 80
export const DISC_MAX_W = 150
export const DISC_PADDING = 16
export const DISC_HEADER_H = 16
export const DISC_LINE_H = 11

/** Half-width used for discovery card bounding box in auto-fit calculations */
export const DISC_BOUNDS_HALF_W = 80
/** Half-height used for discovery card bounding box in auto-fit calculations */
export const DISC_BOUNDS_HALF_H = 30

export function getDiscoveryCardDimensions(label: string, contentLines: string[]) {
  const maxLineWidth = Math.max(...contentLines.map(l => l.length * DISC_CHAR_W), label.length * DISC_LABEL_CHAR_W)
  const cardW = Math.min(Math.max(DISC_MIN_W, maxLineWidth + DISC_PADDING), DISC_MAX_W)
  const cardH = DISC_HEADER_H + contentLines.length * DISC_LINE_H
  return { cardW, cardH }
}

// ─── Tool card dimension constant ───────────────────────────────────────────


/** Blended $/M-token rate by model family (0.75 × input + 0.25 × output
 *  per-MTok pricing, the same weighting the original Sonnet-class rate used).
 *  Claude rates derive from CLAUDE_FAMILIES. Patterns are checked in order;
 *  first match wins. Matched against lower-cased model IDs. */
export const MODEL_FAMILY_COST: ReadonlyArray<{ pattern: RegExp; rate: number }> = [
  ...CLAUDE_FAMILIES.map(f => ({ pattern: new RegExp(`${f.name}-\\d`), rate: f.rate })),
  { pattern: /gpt-\d/, rate: 5 }, // gpt-5.3-codex: $1.75 in / $14 out
]

/** Blended $/M-token fallback rate for unknown models (Sonnet-class) */
export const COST_RATE = 6

// ─── Agent drawing constants ────────────────────────────────────────────────

export const AGENT_DRAW = {
  /** Light tile behind the logo, so dark makers' colours can be read */
  logoTileScale: 0.9,
  groupPadding: 3,
  groupTitleGap: 12,
  groupFont: 'bold 11px monospace',
  /** Outer glow extra radius beyond agent radius */
  glowPadding: 20,
  /** Ambient outer hex ring offset from agent radius */
  outerRingOffset: 3,
  /** Shadow blur for depth shadow */
  shadowBlur: 15,
  shadowOffsetX: 3,
  shadowOffsetY: 5,
  /** Agent name label Y offset from agent radius */
  labelYOffset: 8,
  labelMaxWidth: 164,
  titleFont: 'bold 11px monospace',
  detailFont: '8.5px monospace',
  /** Model + effort line, below the name label */
  modelLineYOffset: 13,
  modelLineHeight: 11,
  /** Model logo diameter relative to the agent radius */
  modelLogoScale: 1.1,
  /** Scanline gradient half-height */
  scanlineHalfH: 4,
  /** Scanline width = 2 * scanlineHalfH */
  scanlineWidth: 8,
  /** Dash offset animation speed for waiting state */
  waitingDashSpeed: 25,
  /** Orbiting particle offset from radius */
  orbitParticleOffset: 12,
  orbitParticleSize: 1.5,
  /** Waiting state ripple inner offset from radius */
  rippleInnerOffset: 5,
  rippleMaxExpand: 45,
  rippleMaxAlpha: 0.4,
  /** Waiting state orbiting particle offset */
  waitingOrbitOffset: 14,
  waitingOrbitParticleSize: 2,
  waitingOrbitSpeed: 0.8,
  /** Waiting state breathe parameters */
  waitingBreatheSpeed: 1.2,
  waitingBreatheAmp: 0.08,
  /** Sub-agent icon font size relative to radius */
} as const

export const CONTEXT_BAR = {
  width: 90,
  barHeight: 3,
  warningThreshold: 0.8,
  criticalThreshold: 0.9,
} as const

export const STATS_OVERLAY = {
  /** Y offset above agent radius */
  yOffset: 25,
  boxWidth: 70,
  boxHeight: 18,
  borderRadius: 3,
  fontSize: 8,
  textPaddingY: 4,
} as const

// ─── Tool card drawing constants ────────────────────────────────────────────

export const TOOL_DRAW = {
  titleFont: 'bold 10px monospace',
  font: '8.5px monospace',
  titleH: 15,
  lineH: 11,
  miniFont: 'bold 9px monospace',
} as const

// ─── Cost overlay drawing constants ─────────────────────────────────────────

export const COST_DRAW = {
  /** Minimum cost to display label */
  minDisplayCost: 0.0001,
  /** Cost pill Y offset above agent radius */
  pillYOffset: 22,
  pillPadding: 12,
  pillHeight: 16,
  pillRadius: 8,
  /** Mini bar height below cost pill */
  miniBarHeight: 3,
  miniBarRadius: 1.5,
  miniBarGap: 3,
  miniBarMaxExtra: 10,
  miniBarMax: 80,
} as const

export const COST_PANEL = {
  width: 200,
  /** X margin from right edge */
  xMargin: 16,
  /** Y position (below top bar) */
  yStart: 48,
  lineHeight: 16,
  headerHeight: 28,
  sectionGap: 8,
  maxRows: 5,
  borderRadius: 8,
  contentPadding: 10,
  barInset: 4,
  barRadius: 3,
} as const

// ─── Bubble drawing constants ───────────────────────────────────────────────

export const BUBBLE_DRAW = {
  font: '8.5px monospace',
  labelFont: 'bold 8px monospace',
  headerH: 14,
  lineH: 11,
  maxLines: 9,
} as const

// ─── Effect drawing constants ───────────────────────────────────────────────

export const SPAWN_FX = {
  ringStart: 10,
  ringExpand: 60,
  maxAlpha: 0.7,
  flashThreshold: 0.3,
  flashAlpha: 0.6,
  flashBaseRadius: 20,
  flashMinRadius: 5,
  particleCount: 8,
  particleSize: 1.5,
} as const

export const COMPLETE_FX = {
  ringStart: 20,
  ringExpand: 80,
  maxAlpha: 0.6,
  flashThreshold: 0.2,
  flashAlpha: 0.8,
  flashRadius: 30,
  lineWidthMax: 3,
  glowInner: 5,
  glowOuter: 10,
} as const

// ─── Particle drawing constants ─────────────────────────────────────────────

export const PARTICLE_DRAW = {
  glowRadius: 15,
  coreHighlightScale: 0.4,
  labelMinT: 0.2,
  labelMaxT: 0.8,
  labelFontSize: 8,
  labelYOffset: -12,
} as const

// ─── Performance overlay constants (debug only, ?perf) ────────────

/** Cached once at module load — avoids parsing location.search every frame */
export const PERF_OVERLAY_ENABLED = typeof window !== 'undefined'
  && (() => {
    const p = new URLSearchParams(window.location.search)
    return p.has('perf')
  })()

export const PERF_OVERLAY = {
  x: 8,
  y: 8,
  width: 260,
  height: 140,
  padding: 8,
  lineHeight: 18,
  font: '12px monospace',
  maxFrameSamples: 120,
  fpsWarning: 30,
  fpsCaution: 50,
  updateIntervalMs: 1000,
  bgColor: 'rgba(0, 0, 0, 0.75)',
  fpsGoodColor: '#44ff44',
  fpsCautionColor: '#ffaa00',
  fpsWarningColor: '#ff4444',
  textColor: '#cccccc',
} as const

// ─── Hit detection constants ────────────────────────────────────────────────


