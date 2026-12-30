// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { useState, useCallback, useRef, useEffect } from 'react'
import {
  Agent,
  SimulationEvent,
  type TimelineEntry,
} from '@/lib/agent-types'
import { MODEL_FAMILY_CONTEXT, DEFAULT_CONTEXT_SIZE, FALLBACK_CONTEXT_SIZE, ANIM_SPEED } from '@/lib/canvas-constants'

import type { SimulationState, UseAgentSimulationOptions } from './simulation/types'
import { createEmptyState, MAX_EVENT_LOG } from './simulation/types'
import { processEvent, type ProcessEventContext } from './simulation/process-event'
import { computeNextFrame } from './simulation/animate'
import { snapVisualState } from './simulation/snap-visual-state'
import { shouldCommitFrame } from './simulation/ui-throttle'

export function useAgentSimulation(options: UseAgentSimulationOptions = {}) {
  const { externalEvents, onExternalEventsConsumed, sessionFilter, sessionFilterRef: externalFilterRef, disable1MContext = false } = options
  const internalFilterRef = useRef(sessionFilter)
  internalFilterRef.current = sessionFilter
  const sessionFilterRef = externalFilterRef ?? internalFilterRef

  // ─── State management ──────────────────────────────────────────────────────
  // frameRef: source of truth, updated every animation frame (no React render).
  // state: React state for UI components, updated only on structural data changes
  //        (new events, play/pause, seek) — NOT on every animation tick.
  // Canvas reads from frameRef directly for 60fps rendering.
  const [state, setState] = useState<SimulationState>(createEmptyState)
  const frameRef = useRef<SimulationState>(createEmptyState())

  /** Update both frameRef and React state (triggers UI re-render) */
  const commitState = useCallback((next: SimulationState) => {
    frameRef.current = next
    setState(next)
  }, [])

  const animationRef = useRef<number>(0)
  const lastTimeRef = useRef<number>(0)
  const blockIdCounter = useRef(0)
  const animateRef = useRef<(timestamp: number) => void>(() => {})
  /** Throttle React UI updates to ~4/sec — canvas stays smooth via frameRef */
  const lastUIUpdateRef = useRef(0)
  const lastUITimeRef = useRef(0)

  const getContextWindowSize = useCallback((modelId?: string): number => {
    if (!modelId) return disable1MContext ? DEFAULT_CONTEXT_SIZE : FALLBACK_CONTEXT_SIZE
    const id = modelId.toLowerCase()
    for (const { pattern, size } of MODEL_FAMILY_CONTEXT) {
      if (pattern.test(id)) return disable1MContext ? Math.min(size, DEFAULT_CONTEXT_SIZE) : size
    }
    return DEFAULT_CONTEXT_SIZE
  }, [disable1MContext])

  const processEventWithContext = useCallback((event: SimulationEvent, prev: SimulationState): SimulationState => {
    const ctx: ProcessEventContext = {
      getContextWindowSize,
      blockIdCounter,
    }
    return processEvent(event, prev, ctx)
  }, [getContextWindowSize])

  // ─── Animation loop ──────────────────────────────────────────────────────
  // Reads/writes frameRef directly. Only calls commitState when new events
  // are processed, so React only re-renders UI on structural data changes.
  const animate = useCallback((timestamp: number) => {
    // Cap at 60fps to reduce CPU/GPU load
    const elapsed = timestamp - lastTimeRef.current
    if (lastTimeRef.current && elapsed < ANIM_SPEED.minFrameInterval) {
      animationRef.current = requestAnimationFrame(animateRef.current)
      return
    }

    if (!lastTimeRef.current) lastTimeRef.current = timestamp
    const deltaTime = Math.min((timestamp - lastTimeRef.current) / 1000, ANIM_SPEED.maxDeltaTime)
    lastTimeRef.current = timestamp

    // Snapshot and consume external events OUTSIDE the main processing
    // to avoid React strict mode double-invocation clearing them
    let capturedEvents: SimulationEvent[] | null = null
    if (externalEvents && externalEvents.length > 0) {
      capturedEvents = externalEvents.slice()
      onExternalEventsConsumed?.()
    }

    const prev = frameRef.current
    if (!prev.isPlaying) {
      animationRef.current = requestAnimationFrame(animateRef.current)
      return
    }

    let newTime = prev.currentTime + deltaTime * prev.speed
    let maxT = Math.max(prev.maxTimeReached, newTime)
    let newEventIndex = prev.eventIndex

    // Process events — thread state through each event
    let currentState = prev
    const newEvents: SimulationEvent[] = []

    while (newEventIndex < currentState.eventLog.length && currentState.eventLog[newEventIndex].time <= newTime) {
      const evt = currentState.eventLog[newEventIndex]
      currentState = processEventWithContext(evt, currentState)
      newEventIndex++
    }

    // Process captured external events (snapshotted outside the main
    // processing to avoid React strict mode double-invocation issues)
    if (capturedEvents) {
      // Live events are appended at the tail and eventIndex snapped to the end
      // below; if part of the log had not been replayed yet (review playback,
      // restored snapshot) those events would be skipped forever. Apply them first.
      while (newEventIndex < currentState.eventLog.length) {
        const evt = currentState.eventLog[newEventIndex]
        currentState = { ...processEventWithContext(evt, { ...currentState, currentTime: evt.time }), currentTime: evt.time }
        newEventIndex++
      }
      newTime = Math.max(newTime, currentState.currentTime)
      for (const event of capturedEvents) {
        const activeFilter = sessionFilterRef.current
        if (activeFilter && event.sessionId && event.sessionId !== activeFilter) {
          continue
        }
        const eventTime = Math.max(event.time || newTime, newTime)
        const timedEvent = { ...event, time: eventTime }
        currentState = { ...currentState, currentTime: eventTime }
        currentState = processEventWithContext(timedEvent, currentState)
        newEvents.push(timedEvent)
      }
      // Sync simulation clock to latest event so active state renders correctly
      newTime = Math.max(newTime, currentState.currentTime)
      maxT = Math.max(maxT, newTime)
    }

    // Append new events to log
    if (newEvents.length > 0) {
      let newLog = currentState.eventLog.concat(newEvents)
      if (newLog.length > MAX_EVENT_LOG) {
        newLog = newLog.slice(newLog.length - MAX_EVENT_LOG)
      }
      newEventIndex = newLog.length
      currentState = { ...currentState, eventLog: newLog }
    }

    currentState = { ...currentState, eventIndex: newEventIndex }

    const result = computeNextFrame(prev, deltaTime, newTime, maxT, currentState)

    // Write to frameRef (canvas reads this every frame)
    frameRef.current = result

    // Throttle React re-renders — UI updates at most ~4/sec, canvas stays smooth via frameRef
    if (shouldCommitFrame({
      now: timestamp,
      lastCommitAt: lastUIUpdateRef.current,
      processedEvents: newEvents.length > 0,
      currentTime: result.currentTime,
      lastCommittedTime: lastUITimeRef.current,
    })) {
      setState(frameRef.current)
      lastUIUpdateRef.current = timestamp
      lastUITimeRef.current = result.currentTime
    }

    animationRef.current = requestAnimationFrame(animateRef.current)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sessionFilter intentionally omitted; we read sessionFilterRef.current
  }, [processEventWithContext, externalEvents, onExternalEventsConsumed])

  animateRef.current = animate

  useEffect(() => {
    const loop = (timestamp: number) => animateRef.current(timestamp)
    if (state.isPlaying) {
      lastTimeRef.current = 0
      animationRef.current = requestAnimationFrame(loop)
    } else if (animationRef.current) {
      cancelAnimationFrame(animationRef.current)
    }
    return () => { if (animationRef.current) cancelAnimationFrame(animationRef.current) }
  }, [state.isPlaying])

  // ─── Playback controls ───────────────────────────────────────────────────
  const play = useCallback(() => {
    const next = { ...frameRef.current, isPlaying: true }
    commitState(next)
  }, [commitState])

  const pause = useCallback(() => {
    const next = { ...frameRef.current, isPlaying: false }
    commitState(next)
  }, [commitState])

  const setSpeed = useCallback((speed: number) => {
    frameRef.current = { ...frameRef.current, speed }
    setState(prev => ({ ...prev, speed }))
  }, [])

  const restart = useCallback((keepActive = false) => {
    blockIdCounter.current = 0
    if (!keepActive) {
      commitState(createEmptyState({ isPlaying: true, speed: frameRef.current.speed }))
      return
    }
    // Keep active agents but clear completed state and visual history
    const prev = frameRef.current
    const agents = new Map<string, Agent>()
    for (const [id, agent] of prev.agents) {
      if (agent.state !== 'complete') {
        agents.set(id, { ...agent, toolCalls: 0, messageBubbles: [], timeAlive: 0 })
      }
    }

    const edges = prev.edges.filter(e =>
      e.type === 'parent-child' && agents.has(e.from) && agents.has(e.to)
    )

    const timelineEntries = new Map<string, TimelineEntry>()
    for (const [id, entry] of prev.timelineEntries) {
      if (agents.has(id)) {
        timelineEntries.set(id, { ...entry, blocks: [] })
      }
    }

    const conversations: SimulationState['conversations'] = new Map()
    for (const id of agents.keys()) conversations.set(id, [])

    const eventLog = prev.eventLog.filter(e =>
      e.type === 'agent_spawn' && agents.has(e.payload?.name as string)
    )

    const next = {
      ...createEmptyState({ isPlaying: true, speed: prev.speed }),
      agents, edges, timelineEntries, conversations,
      eventLog, eventIndex: eventLog.length,
    }
    commitState(next)
  }, [commitState])

  const updateAgentPosition = useCallback((agentId: string, x: number, y: number) => {
    // Drag updates — write to frameRef only (canvas reads it, no React render)
    const prev = frameRef.current
    const newAgents = new Map(prev.agents)
    const agent = newAgents.get(agentId)
    if (agent) newAgents.set(agentId, { ...agent, x, y, home: undefined, pinned: true })
    frameRef.current = { ...prev, agents: newAgents }

  }, [])

  /** Seek to a specific time — replays events from scratch up to targetTime */
  const seekToTime = useCallback((targetTime: number) => {
    const prev = frameRef.current
    const events = prev.eventLog

    let replayState = createEmptyState({
      speed: prev.speed,
      eventLog: prev.eventLog,
      maxTimeReached: prev.maxTimeReached,
    })

    blockIdCounter.current = 0
    let newEventIndex = 0
    for (const event of events) {
      if (event.time > targetTime) break
      replayState.currentTime = event.time
      replayState = { ...processEventWithContext(event, replayState), currentTime: event.time }
      newEventIndex++
    }

    replayState = snapVisualState(replayState, targetTime)
    replayState.currentTime = targetTime
    replayState.eventIndex = newEventIndex

    commitState(replayState)
  }, [processEventWithContext, commitState])

  // ─── Session state save/restore ──────────────────────────────────────────
  const saveSnapshot = useCallback((): { simState: SimulationState; blockId: number } => ({
    simState: frameRef.current,
    blockId: blockIdCounter.current,
  }), [])

  const restoreSnapshot = useCallback((snapshot: { simState: SimulationState; blockId: number }) => {
    blockIdCounter.current = snapshot.blockId
    let st = snapshot.simState
    // A snapshot taken while paused/scrubbed still has un-replayed log entries.
    // Restoring it with isPlaying=true would play them back at 1x under a LIVE
    // badge; fast-forward to the end of the log so the tab comes back live.
    if (st.eventIndex < st.eventLog.length) {
      for (const evt of st.eventLog.slice(st.eventIndex)) {
        st = { ...processEventWithContext(evt, { ...st, currentTime: evt.time }), currentTime: evt.time }
      }
      const t = Math.max(st.currentTime, st.maxTimeReached)
      st = { ...snapVisualState(st, t), currentTime: t, eventIndex: st.eventLog.length }
    }
    commitState({ ...st, isPlaying: true })
  }, [commitState, processEventWithContext])

  return {
    // Canvas reads frameRef directly for 60fps rendering
    frameRef,
    // UI components use React state (updated only on events/user actions)
    agents: state.agents, toolCalls: state.toolCalls,
    particles: state.particles, edges: state.edges,
    discoveries: state.discoveries,
    spending: state.spending, tasks: state.tasks,
    fileAttention: state.fileAttention,
    timelineEntries: state.timelineEntries,
    currentTime: state.currentTime, isPlaying: state.isPlaying, speed: state.speed,
    maxTimeReached: state.maxTimeReached,
    conversations: state.conversations,
    play, pause, restart, setSpeed, seekToTime,
    updateAgentPosition,
    saveSnapshot, restoreSnapshot,
  }
}
