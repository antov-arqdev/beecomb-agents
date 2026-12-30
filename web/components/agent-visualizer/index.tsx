// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { setLanguage, t, useLanguage, type Language } from '@/lib/i18n'
import { useState, useCallback, useMemo, useEffect, useLayoutEffect, useRef } from "react"
import { useAgentSimulation } from "@/hooks/use-agent-simulation"
import { useVSCodeBridge } from "@/hooks/use-vscode-bridge"
import { useSelectionState } from "@/hooks/use-selection-state"
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts"
import { AgentCanvas } from "./canvas"
import { ControlBar } from "./control-bar"
import { AgentDetailCard } from "./agent-detail-card"
import { GlassContextMenu } from "./glass-context-menu"
import { ToolDetailPopup } from "./tool-detail-popup"
import { DiscoveryDetailPopup } from "./discovery-detail-popup"
import { FileAttentionPanel } from "./file-attention-panel"
import { TimelinePanel } from "./timeline-panel"
import { TaskPanel } from "./task-panel"
import { MachineMeter } from "./machine-meter"
import { meterLayout } from "@/lib/meter-layout"
import { useViewWidth } from "@/hooks/use-view-width"
import { StuckPanel } from './stuck-panel'
import type { RelaunchTarget, WatchItem } from '@/lib/bridge-types'
import { LegendPanel } from "./legend-panel"
import { BOTTOM_PANEL } from "./bottom-panel"
import { OpenFileProvider } from "./tool-content-renderer"
import { stopPropagationHandlers } from "./shared-ui"
import { POPUP, TimelineEvent, TIMING, Z } from "@/lib/agent-types"
import { COLORS } from "@/lib/colors"
import { CAMERA } from "@/lib/canvas-constants"
import { useMinWidth } from "@/hooks/use-min-width"
import { agentSpend } from "./canvas/draw-cost"

import { MESSAGES_WIDTH, MessageFeedPanel } from "./message-feed-panel"
import { activityFeed } from "@/lib/activity"
import { RelaunchBar } from "./relaunch-bar"
import { relaunchable } from "@/lib/relaunch"
import { vscodeBridge } from '@/lib/vscode-bridge'
import { TopBar } from "./top-bar"
import { useAudioEffects } from "@/hooks/use-audio-effects"

/** Space that the top bar takes, and the machine meter under it, in pixels */
const TOP_BAR_HEIGHT = 40
const METER_BOTTOM = 290
/** Row of the session picker on a narrow view */
const SESSION_ROW_HEIGHT = 26
/** Top of the messages panel, under the top bar */
const MESSAGES_TOP = 48
/** What the second row of the top bar takes on a narrow view */
const SECOND_ROW_HEIGHT = 26
/** Under this the buttons of the top bar take two rows */
const TOP_BAR_WIDTH = 1060

const NOTHING_WATCHED: WatchItem[] = []

export function AgentVisualizer() {
  const bridge = useVSCodeBridge()

  const {
    frameRef,
    agents,
    toolCalls,
    discoveries,
    spending,
    tasks,
    fileAttention,
    timelineEntries,
    currentTime,
    isPlaying,
    speed,
    maxTimeReached,
    conversations,
    play,
    pause,
    restart,
    setSpeed,
    seekToTime,
    updateAgentPosition,
    saveSnapshot,
    restoreSnapshot,
  } = useAgentSimulation({
    externalEvents: bridge.pendingEvents,
    onExternalEventsConsumed: bridge.consumeEvents,
    sessionFilter: bridge.selectedSessionId,
    // Pass the ref that's updated synchronously in session-started handler,
    // so the animation frame never uses a stale filter value.
    sessionFilterRef: bridge.selectedSessionIdRef,
    disable1MContext: bridge.disable1MContext,
  })

  const language = useLanguage()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- its texts depend on the language
  const feed = useMemo(() => activityFeed(conversations), [conversations, language])

  const selection = useSelectionState({ agents, toolCalls, discoveries })

  const [showStats, setShowStats] = useState(false)
  const [showHexGrid, setShowHexGrid] = useState(true)
  const [showCostOverlay, setShowCostOverlay] = useState(false)
  const [showTimeline, setShowTimeline] = useState(false)
  const [showFileAttention, setShowFileAttention] = useState(false)
  const [showMessages, setShowMessages] = useState(false)
  const [showTasks, setShowTasks] = useState(false)
  // Entries already seen in the session in view
  const [seen, setSeen] = useState<{ sessionId: string | null; count: number }>({ sessionId: null, count: 0 })
  const unreadMessages = showMessages ? 0 : Math.max(0, feed.length - (seen.sessionId === bridge.selectedSessionId ? seen.count : 0))
  useEffect(() => {
    if (showMessages) setSeen({ sessionId: bridge.selectedSessionId, count: feed.length })
  }, [showMessages, bridge.selectedSessionId, feed.length])
  const [showMachine, setShowMachine] = useState(true)
  const [showLegend, setShowLegend] = useState(false)
  const [showStuck, setShowStuck] = useState(false)

  // The task list goes along with the timeline, and can also be opened alone
  const toggleTimeline = useCallback(() => {
    if (!showTimeline) setShowTasks(true)
    setShowTimeline(!showTimeline)
  }, [showTimeline])

  const toggleMessages = useCallback(() => setShowMessages(prev => !prev), [])

  // Mutually exclusive panel toggling — opening one closes the others
  const toggleExclusivePanel = useCallback((panel: 'files' | 'cost' | 'legend' | 'stuck') => {
    setShowFileAttention(prev => panel === 'files' ? !prev : false)
    setShowCostOverlay(prev => panel === 'cost' ? !prev : false)
    setShowLegend(prev => panel === 'legend' ? !prev : false)
    setShowStuck(prev => panel === 'stuck' ? !prev : false)
  }, [])
  const [zoomToFitTrigger, setZoomToFitTrigger] = useState(0)

  const [isReviewing, setIsReviewing] = useState(false)
  const { isMuted, seekingRef, handleToggleMute } = useAudioEffects(agents, toolCalls, isReviewing)

  // Auto-play on mount
  useEffect(() => {
    const timer = setTimeout(() => play(), TIMING.autoPlayDelayMs)
    return () => clearTimeout(timer)
  }, [play])

  // Per-session state cache: save/restore simulation state on tab switch
  // so sessions stay up to date and switching is instant.
  // useLayoutEffect ensures restart happens synchronously before any animation
  // frame can consume and discard events from pendingEventsRef.
  const sessionCacheRef = useRef<Map<string, { snapshot: ReturnType<typeof saveSnapshot>; eventCount: number }>>(new Map())
  const prevSelectedRef = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (bridge.selectedSessionId === null && prevSelectedRef.current !== null) {
      // Bridge reset (panel reopened / relay restarted): cached snapshots are stale
      sessionCacheRef.current.clear()
      prevSelectedRef.current = null
      return
    }
    if (bridge.selectedSessionId && bridge.selectedSessionId !== prevSelectedRef.current) {
      // Review/scrub state is per-component, not per-session: the incoming tab is restored live
      setIsReviewing(false)
      // Save outgoing session state (if any)
      if (prevSelectedRef.current !== null) {
        sessionCacheRef.current.set(prevSelectedRef.current, {
          snapshot: saveSnapshot(),
          eventCount: bridge.getSessionEventCount(prevSelectedRef.current),
        })
      }

      // Restore or cold-start the incoming session, then flush events.
      // Flushing happens HERE (after state swap) to prevent the animation
      // frame from processing events in the wrong simulation context.
      const cached = sessionCacheRef.current.get(bridge.selectedSessionId)
      if (cached) {
        restoreSnapshot(cached.snapshot)
        bridge.flushSessionEvents(bridge.selectedSessionId, cached.eventCount)
      } else {
        restart()
        bridge.flushSessionEvents(bridge.selectedSessionId)
      }

      prevSelectedRef.current = bridge.selectedSessionId
    }
  }, [bridge.selectedSessionId, restart, bridge.flushSessionEvents, saveSnapshot, restoreSnapshot, bridge.getSessionEventCount])

  // Timeline events — incremental: only processes new conversation messages
  const timelineCacheRef = useRef<{
    counts: Map<string, number>
    events: TimelineEvent[]
    idCounter: number
  }>({ counts: new Map(), events: [], idCounter: 0 })

  const timelineEvents = useMemo((): TimelineEvent[] => {
    const cache = timelineCacheRef.current
    let appended = false
    for (const [agentId, msgs] of conversations) {
      const prevLen = cache.counts.get(agentId) ?? 0
      if (msgs.length > prevLen) {
        for (let i = prevLen; i < msgs.length; i++) {
          const msg = msgs[i]
          cache.events.push({
            id: `event-${cache.idCounter++}`,
            type: msg.type === 'tool_call' ? 'tool_call' : msg.type === 'tool_result' ? 'tool_result' : 'message',
            label: msg.content.slice(0, 20),
            timestamp: msg.timestamp,
            nodeId: agentId,
          })
        }
        cache.counts.set(agentId, msgs.length)
        appended = true
      }
    }
    if (appended) cache.events.sort((a, b) => a.timestamp - b.timestamp)
    return cache.events
  }, [conversations])

  // Review mode: when in live mode and user pauses to scrub through history

  const handlePlayPause = useCallback(() => {
    if (isPlaying) {
      pause()
      setIsReviewing(true)
    } else {
      play()
    }
  }, [isPlaying, play, pause])

  const handleEnterReview = useCallback(() => {
    pause()
    setIsReviewing(true)
  }, [pause])

  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handleResumeLive = useCallback(() => {
    setIsReviewing(false)
    seekToTime(maxTimeReached)
    setZoomToFitTrigger(n => n + 1)
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current)
    resumeTimerRef.current = setTimeout(() => { resumeTimerRef.current = null; play() }, TIMING.resumeLiveDelayMs)
  }, [seekToTime, maxTimeReached, play])
  useEffect(() => () => { if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current) }, [])

  const handleRestart = useCallback(() => {
    setIsReviewing(false)
    restart(true)
  }, [restart])

  // Keyboard shortcuts
  const keyboardActions = useMemo(() => ({
    togglePlayPause: handlePlayPause,
    toggleFilePanel: () => toggleExclusivePanel('files'),
    toggleMessages,
    toggleTimeline,
    toggleTasks: () => { setShowTasks(prev => !prev) },
    toggleMachine: () => { setShowMachine(prev => !prev) },
    toggleLegend: () => toggleExclusivePanel('legend'),
    toggleStuck: () => toggleExclusivePanel('stuck'),
    toggleHexGrid: () => { setShowHexGrid(prev => !prev) },
    toggleStats: () => { setShowStats(prev => !prev) },
    toggleCostOverlay: () => toggleExclusivePanel('cost'),
    zoomToFit: () => { setZoomToFitTrigger(n => n + 1) },
    clearSelection: () => { selection.clearAllSelections() },
    deselectAgent: () => { selection.clearAgent() },
    toggleMute: handleToggleMute,
    setSpeed,
    selectedAgentId: selection.selectedAgentId,
  }), [handlePlayPause, selection.clearAllSelections, selection.clearAgent, selection.selectedAgentId, setSpeed, handleToggleMute, toggleExclusivePanel, toggleTimeline, toggleMessages])

  useKeyboardShortcuts(keyboardActions)

  const totalTokens = useMemo(() => {
    let sum = 0
    for (const a of spending.values()) sum += a.tokensUsed
    return sum
  }, [spending])

  const totalCost = useMemo(() => {
    let sum = 0
    for (const a of spending.values()) sum += agentSpend(a)
    return sum
  }, [spending])

  const selectedAgent = selection.selectedAgentId ? agents.get(selection.selectedAgentId) : null

  // Context menu items
  const contextMenuItems = selection.contextMenu ? (
    selection.contextMenu.agentId ? [
      { label: `📊  ${t('Mostrar datos')}`, onClick: () => setShowStats(prev => !prev) },
    ] : [
      { label: `🔍  ${t('Ver todo')}`, onClick: () => setZoomToFitTrigger(n => n + 1) },
      { label: `📊  ${t('Mostrar datos')}`, onClick: () => setShowStats(prev => !prev) },
      { label: `⬡  ${t('Mostrar cuadrícula')}`, onClick: () => setShowHexGrid(prev => !prev) },
      { label: '', onClick: () => {}, separator: true },
      { label: `⟲  ${t('Reiniciar')}`, onClick: restart },
    ]
  ) : []

  const handleCloseSession = useCallback((id: string) => {
    bridge.removeSession(id)
    sessionCacheRef.current.delete(id)
    if (bridge.selectedSessionId === id) {
      const remaining = bridge.sessions.filter(s => s.id !== id)
      if (remaining.length > 0) {
        bridge.selectSession(remaining[remaining.length - 1].id)
      }
    }
  }, [bridge])

  const changeLanguage = useCallback((next: Language) => {
    setLanguage(next)
    vscodeBridge?.saveLanguage(next)
  }, [])

  const openFile = useCallback((filePath: string, line?: number) => {
    bridge.bridgeOpenFile(filePath, line)
  }, [bridge])

  // On a narrow view these panels would cover the tool calls around the agent
  const hasRoomForPanels = useMinWidth(CAMERA.panelsMinWidth)
  const hasRoomForMessages = useMinWidth(MESSAGES_WIDTH + CAMERA.minView)

  const hasBottomPanels = showTimeline || showTasks
  const viewportHeight = typeof window === 'undefined' ? 0 : window.innerHeight
  const bottomInset = hasBottomPanels ? viewportHeight * BOTTOM_PANEL.heightShare + BOTTOM_PANEL.gap : 0
  const hasCard = hasRoomForPanels && !showMessages && !hasBottomPanels && !!selection.selectedAgentId
  const leftInset = showMessages && hasRoomForMessages ? MESSAGES_WIDTH + 12 : 0
  const hasMeter = showMachine && !showCostOverlay && bridge.machineHistory.length > 0
  const viewWidth = useViewWidth()
  const meter = meterLayout(viewWidth, leftInset, hasRoomForPanels)
  const secondRow = (viewWidth < TOP_BAR_WIDTH ? SECOND_ROW_HEIGHT : 0) + (meter.stacked && bridge.sessions.length > 0 ? SESSION_ROW_HEIGHT : 0)
  const rightInset = hasMeter && meter.place === 'beside' ? meter.width + 12 : 0
  // On a narrow view the meter goes above the honeycomb instead of beside it
  const topInset = hasMeter && meter.place === 'above' ? METER_BOTTOM + secondRow : TOP_BAR_HEIGHT + secondRow
  const inset = useMemo(() => ({ top: topInset, left: leftInset, right: rightInset, bottom: bottomInset }), [topInset, leftInset, rightInset, bottomInset])

  const watchItems = useMemo(() => bridge.watch?.items.filter(i => i.sessionId === bridge.selectedSessionId) ?? [], [bridge.watch, bridge.selectedSessionId])
  const relaunch = (target: Omit<RelaunchTarget, 'sessionId'>) => bridge.relaunch({ sessionId: bridge.selectedSessionId!, ...target })
  const showStuckItem = (item: WatchItem) => {
    const agent = item.toolUseId ? [...agents.values()].find(a => a.launchedBy === item.toolUseId) : undefined
    const id = agent?.id ?? item.agent
    if (selection.expandedAgentId !== id) selection.handleAgentClick(id)
  }

  const isEmpty = agents.size === 0

  return (
    <OpenFileProvider value={bridge.isVSCode ? openFile : null}>
    <div className="h-screen w-screen relative overflow-hidden" style={{ background: COLORS.void }}>
      {/* Empty state when no demo and no live data */}
      {isEmpty && (
        <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
          <div className="text-center" style={{ fontFamily: "'SF Mono', 'Fira Code', monospace" }}>
            <div className="text-sm" style={{ color: COLORS.textPrimary }}>{t('ESPERANDO UNA SESIÓN')}</div>
            <div className="mt-2 text-xs" style={{ color: COLORS.textDim }}>{t('Inicia una sesión de Claude Code para ver su actividad')}</div>
          </div>
        </div>
      )}

      {/* Canvas fills everything */}
      <AgentCanvas
        simulationRef={frameRef}
        selectedAgentId={selection.selectedAgentId}
        hoveredAgentId={selection.hoveredAgentId}
        expandedAgentId={selection.expandedAgentId}
        showStats={showStats}
        showHexGrid={showHexGrid}
        zoomToFitTrigger={zoomToFitTrigger}
        pauseAutoFit={selection.contextMenu !== null}
        inset={inset}
        onAgentClick={selection.handleAgentClick}
        onAgentHover={selection.setHoveredAgentId}
        onAgentDrag={updateAgentPosition}
        onContextMenu={selection.handleContextMenu}
        onToolCallClick={selection.handleToolCallClick}
        selectedToolCallId={selection.selectedToolCallId}
        onDiscoveryClick={selection.handleDiscoveryClick}
        selectedDiscoveryId={selection.selectedDiscoveryId}
        showCostOverlay={showCostOverlay}
        resources={bridge.resources && bridge.selectedSessionId ? bridge.resources.sessions[bridge.selectedSessionId] : undefined}
        watch={isReviewing ? NOTHING_WATCHED : watchItems}
      />

      {/* Message feed panel (top-left) */}
      <MessageFeedPanel
        key={bridge.selectedSessionId}
        isOpen={showMessages}
        onClose={toggleMessages}
        known={spending}
        top={MESSAGES_TOP + secondRow}
        bottom={BOTTOM_PANEL.bottom + bottomInset}
        feed={feed}
        agents={agents}
        onAgentClick={selection.handleAgentClick}
        selectedAgentId={selection.selectedAgentId}
      />

      {/* Agent detail card (floating, tethered to node) */}
      {hasCard && selectedAgent && selection.selectedAgentWorldPos && (
        <div {...stopPropagationHandlers}>
          <AgentDetailCard
            agent={selectedAgent}
            onClose={selection.clearAgent}
          />
        </div>
      )}

      {bridge.selectedSessionId && (
        <RelaunchBar
          key={`relaunch-${bridge.selectedSessionId}`}
          item={isReviewing ? undefined : relaunchable(selection.expandedAgentId, selection.selectedToolCallId, agents, toolCalls, Date.now(), watchItems)}
          isAuto={bridge.watch?.settings.auto ?? false}
          bottom={BOTTOM_PANEL.bottom + bottomInset}
          left={leftInset}
          right={rightInset}
          onRelaunch={relaunch}
        />
      )}

      {/* Tool call detail popup */}
      {selection.selectedToolData && selection.selectedToolScreenPos && (
        <div {...stopPropagationHandlers}>
          <ToolDetailPopup
            tool={selection.selectedToolData}
            position={selection.selectedToolScreenPos}
            onClose={selection.clearTool}
          />
        </div>
      )}

      {/* Discovery detail popup */}
      {selection.selectedDiscoveryData && selection.selectedDiscoveryScreenPos && (
        <div {...stopPropagationHandlers}>
          <DiscoveryDetailPopup
            discovery={selection.selectedDiscoveryData}
            position={selection.selectedDiscoveryScreenPos}
            onClose={selection.clearDiscovery}
          />
        </div>
      )}

      {/* Context menu */}
      {selection.contextMenu && (
        <GlassContextMenu
          position={selection.contextMenu}
          items={contextMenuItems}
          onClose={() => selection.setContextMenu(null)}
        />
      )}

      {/* Floating control strip */}
      <ControlBar
        isPlaying={isPlaying}
        speed={speed}
        currentTime={currentTime}
        totalDuration={Math.max(maxTimeReached, currentTime)}
        onPlayPause={handlePlayPause}
        onRestart={handleRestart}
        onSpeedChange={setSpeed}
        onSeek={(time) => {
          seekingRef.current = true
          pause()
          seekToTime(time)
          setZoomToFitTrigger(n => n + 1)
          if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current)
          resumeTimerRef.current = setTimeout(() => { resumeTimerRef.current = null; seekingRef.current = false }, TIMING.seekCompleteDelayMs)
        }}
        timelineEvents={timelineEvents}
        isReviewing={isReviewing}
        eventCount={timelineEvents.length}
        onEnterReview={handleEnterReview}
        onResumeLive={handleResumeLive}
      />

      {/* File attention panel (slide-in from right) */}
      <FileAttentionPanel
        visible={showFileAttention}
        fileAttention={fileAttention}
        onClose={() => setShowFileAttention(false)}
        onOpenFile={bridge.isVSCode ? openFile : undefined}
      />

      {/* Timeline and tasks: as wide as the control bar, in equal halves */}
      {hasBottomPanels && (
        <div
          className="absolute left-4 right-4 mx-auto grid pointer-events-none"
          style={{
            bottom: BOTTOM_PANEL.bottom, height: `${BOTTOM_PANEL.heightShare * 100}vh`, gap: BOTTOM_PANEL.gap, maxWidth: POPUP.controlBarMaxWidth, zIndex: Z.sidePanel,
            gridTemplateRows: 'minmax(0, 1fr)',
            gridTemplateColumns: showTimeline && showTasks ? 'minmax(0, 1fr) minmax(0, 1fr)' : 'minmax(0, 1fr)',
          }}
          {...stopPropagationHandlers}
        >
          {showTimeline && <TimelinePanel visible timelineEntries={timelineEntries} known={spending} currentTime={currentTime} onClose={() => setShowTimeline(false)} />}
          {showTasks && <TaskPanel project={bridge.projectTasks} tasks={tasks} agents={agents} toolCalls={toolCalls} watch={watchItems} records={bridge.watch?.records.filter(r => r.sessionId === bridge.selectedSessionId) ?? []} onRelaunch={relaunch} onClose={() => setShowTasks(false)} />}
        </div>
      )}

      {showStuck && <StuckPanel watch={bridge.watch} sessionId={bridge.selectedSessionId} onChange={bridge.setWatch} onShow={showStuckItem} onClose={() => setShowStuck(false)} />}
      <LegendPanel visible={showLegend} onClose={() => setShowLegend(false)} />

      {/* Top bar: session picker + info/controls */}
      <div className="absolute top-3 left-3 right-3 pointer-events-none" style={{ zIndex: Z.info }}>
      <div className="pointer-events-auto">
      <TopBar
        stacked={meter.stacked}
        sessions={bridge.sessions}
        selectedSessionId={bridge.selectedSessionId}
        sessionsWithActivity={bridge.sessionsWithActivity}
        onSelectSession={bridge.selectSession}
        onCloseSession={handleCloseSession}
        isVSCode={bridge.isVSCode}
        connectionStatus={bridge.connectionStatus}
        agentCount={agents.size}
        totalTokens={totalTokens}
        totalCost={totalCost}
        showFileAttention={showFileAttention}
        showCostOverlay={showCostOverlay}
        showMessages={showMessages}
        unreadMessages={unreadMessages}
        showTimeline={showTimeline}
        showTasks={showTasks}
        showMachine={showMachine}
        showLegend={showLegend}
        showStuck={showStuck}
        stuckCount={watchItems.filter(i => i.since !== undefined || i.closing).length}
        isMuted={isMuted}
        onTogglePanel={toggleExclusivePanel}
        onToggleMessages={toggleMessages}
        onToggleTimeline={toggleTimeline}
        onToggleTasks={() => setShowTasks(prev => !prev)}
        onToggleMachine={() => setShowMachine(prev => !prev)}
        onToggleMute={handleToggleMute}
        onChangeLanguage={changeLanguage}
      />
      </div>
      {hasMeter && (
        <div className="flex justify-end" style={{ marginTop: 8 }}><MachineMeter history={bridge.machineHistory} width={meter.width} /></div>
      )}
      </div>
    </div>
    </OpenFileProvider>
  )
}
