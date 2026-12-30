// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
/**
 * Holographic color palette and role color definitions.
 *
 * Extracted from agent-types.ts to keep that file focused on type definitions.
 * All colors are re-exported from agent-types.ts for backward compatibility.
 */

import type { AgentState } from './agent-types'

// Holographic Color Palette
export const COLORS = {
  // Background
  void: '#004247',
  logoTile: '#f4f7fb',
  hexGrid: '#2ee6d626',

  // Primary Hologram
  holoBase: '#2ee6d6',
  holoBright: '#ffffff',
  holoHot: '#ffffff',

  // Agent States
  idle: '#3d9bff',
  thinking: '#00f0ff',
  tool_calling: '#ffb300',
  complete: '#00ff7b',
  error: '#ff4d4d',
  paused: '#c8d6d6',
  waiting_permission: '#ff4fd8',

  // Edge/Particle Colors
  dispatch: '#ffffff', // no group or state uses it
  return: '#00ff7b',
  tool: '#ffb300',
  message: '#00f0ff',

  // Context breakdown colors
  contextUser: '#3d9bff',       // blue — user input
  contextReasoning: '#c653ff',  // purple — agent thinking
  contextSubagent: '#00ff7b',   // green — child agent results

  // UI Chrome
  textPrimary: '#f4fffe',
  textDim: '#c4f0ec',
  textMuted: '#9adad4',

  // Glass card
  glassBg: 'rgb(0, 50, 56)',
  glassBorder: 'rgba(46, 230, 214, 0.4)',
  glassHighlight: 'rgba(46, 230, 214, 0.08)',

  // Holo background/border opacities (avoids scattered rgba literals)
  holoBg03: 'rgba(46, 230, 214, 0.03)',
  holoBg05: 'rgba(46, 230, 214, 0.05)',
  holoBg10: 'rgba(46, 230, 214, 0.1)',
  holoBorder06: 'rgba(46, 230, 214, 0.06)',
  holoBorder08: 'rgba(46, 230, 214, 0.08)',
  holoBorder12: 'rgba(46, 230, 214, 0.12)',

  // Panel chrome
  panelBg: 'rgb(0, 50, 56)',
  panelSeparator: 'rgba(46, 230, 214, 0.04)',

  // Toggle button states
  toggleActive: 'rgba(46, 230, 214, 0.35)',
  toggleInactive: 'rgb(0, 50, 56)',
  toggleBorder: 'rgba(46, 230, 214, 0.35)',

  // Live indicator
  liveDot: '#ff4d4d',
  liveText: '#ff7a70',
  liveResumeBg: 'rgba(255, 68, 68, 0.15)',
  liveResumeBorder: 'rgba(255, 68, 68, 0.35)',

  // Discovery type colors
  discoveryFile: '#3d9bff',
  discoveryPattern: '#c653ff',
  discoveryFinding: '#00ff7b',
  discoveryCode: '#ffb300',

  // Session tab states
  tabSelectedBg: 'rgb(10, 110, 112)',
  tabSelectedBorder: '#2ee6d6',
  tabClose: '#ff6688',

  // Role colors (message bubbles)
  roleAssistantText: '#a0d4f0',
  roleThinkingText: '#c0a0e0',

  // Result/success
  resultBg: 'rgba(0, 255, 123, 0.05)',
  resultBorder: 'rgba(0, 255, 123, 0.1)',

  // Play button
  playBtnBg: 'rgba(46, 230, 214, 0.12)',
  playBtnActiveBg: 'rgba(46, 230, 214, 0.2)',
  playBtnBorder: 'rgba(46, 230, 214, 0.4)',
  playBtnGlow: '0 0 12px rgba(46, 230, 214, 0.15)',

  // Scrubber
  scrubberFill: 'linear-gradient(90deg, rgba(46,230,214,0.3), rgba(46,230,214,0.6))',
  scrubberHeadGlow: '0 0 10px rgba(46, 230, 214, 0.6), 0 0 20px rgba(46, 230, 214, 0.2)',
  reviewBtnBorder: 'rgba(46, 230, 214, 0.25)',

  // Cost overlay
  costActiveBg: 'rgba(0, 255, 123, 0.15)',

  // Canvas drawing — bubble base colors (partial rgba, alpha appended at draw time)
  bubbleThinkingBase: 'rgba(140, 100, 200,',
  bubbleAssistantBase: 'rgba(80, 160, 220,',

  // Canvas drawing — agent/tool card backgrounds
  cardBgDark: 'rgb(0, 50, 56)',
  cardBg: 'rgb(0, 50, 56)',
  cardBgSelected: 'rgb(0, 50, 56)',
  cardBgFaintOverlay: 'rgba(0, 0, 0, 0.01)',

  // Active tool indicator (detail card)
  toolIndicatorBg: 'rgba(255, 179, 0, 0.1)',
  toolIndicatorBorder: 'rgba(255, 179, 0, 0.2)',
  toolIndicatorText: '#ffb300',

  // Canvas drawing — cost labels
  costText: '#00ff7b',
  costTextDim: '#00ff7b',
  costPillBg: 'rgb(0, 50, 56)',
  costPillStroke: 'rgba(0, 255, 123, 0.3)',

  // Canvas drawing — cost panel bar fills
  barFillMain: 'rgba(46, 230, 214, 0.15)',
  barFillSub: 'rgba(204, 136, 255, 0.15)',

  // Assistant messages
  assistantText: '#effffd',

  codeBlockBg: 'rgba(0,0,0,0.3)',
  diffRemoved: '#ff6666',
  diffRemovedBg: 'rgba(255,80,80,0.08)',
  diffAdded: '#66ff88',
  diffAddedBg: 'rgba(80,255,120,0.08)',

  filePathActive: '#2ee6d6',
  filePathInactive: '#2ee6d6d9',
  todoCompleted: '#00ff7b',
  todoCompletedText: '#00ff7bd9',
  todoPending: '#2ee6d6d9',
  contentDim: '#effffdd9',
  searchIcon: '#2ee6d6d9',

} as const

// ─── Role Colors (message feed & bubbles) ───────────────────────────────────

export function getDiscoveryTypeColor(type: string): string {
  switch (type) {
    case 'file': return COLORS.discoveryFile
    case 'pattern': return COLORS.discoveryPattern
    case 'finding': return COLORS.discoveryFinding
    default: return COLORS.discoveryCode
  }
}

/** Safely combine a partial rgba base (e.g. 'rgba(10, 15, 30,') with an alpha value */
export function withAlpha(rgbaBase: string, alpha: number): string {
  return `${rgbaBase} ${alpha})`
}

export function getStateColor(state: AgentState): string {
  switch (state) {
    case 'idle': return COLORS.idle
    case 'thinking': return COLORS.thinking
    case 'tool_calling': return COLORS.tool_calling
    case 'complete': return COLORS.complete
    case 'error': return COLORS.error
    case 'paused': return COLORS.paused
    case 'waiting_permission': return COLORS.waiting_permission
  }
}
