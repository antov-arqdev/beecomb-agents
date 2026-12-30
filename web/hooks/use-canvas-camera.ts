// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { HONEYCOMB, cellCentre } from '@/lib/honeycomb'
import { useRef, useEffect, useCallback, type MutableRefObject } from 'react'
import { Agent, ToolCallNode, Discovery, ANIM } from '@/lib/agent-types'
import { CAMERA, DISC_BOUNDS_HALF_W, DISC_BOUNDS_HALF_H } from '@/lib/canvas-constants'

export interface Transform {
  x: number
  y: number
  scale: number
}

/** Screen space covered by panels, in pixels */
export interface ViewInset { top: number; left: number; right: number; bottom: number }

interface CameraOptions {
  mainCanvasRef: MutableRefObject<HTMLCanvasElement | null>
  drawPropsRef: MutableRefObject<{
    agents: Map<string, Agent>
    toolCalls: Map<string, ToolCallNode>
    discoveries: Discovery[]
    dimensions: { width: number; height: number }
    /** Area of the focused agent and its tool calls */
    focusArea: { x: number; y: number; radius: number } | null
    inset: ViewInset
    pauseAutoFit?: boolean
    isDragging: boolean
  }>
  dimensions: { width: number; height: number }
  agentCount: number
  zoomToFitTrigger?: number
  expandedAgentId: string | null
}

export function useCanvasCamera({
  mainCanvasRef,
  drawPropsRef,
  dimensions,
  agentCount,
  zoomToFitTrigger,
  expandedAgentId,
}: CameraOptions) {
  const transformRef = useRef<Transform>({ x: 0, y: 0, scale: 1 })
  const userHasNavigatedRef = useRef(false)
  const targetTransformRef = useRef<Transform | null>(null)
  const panVelocityRef = useRef({ vx: 0, vy: 0, active: false })

  // Cache for computeFitTransform — avoids O(n) iteration every frame.
  // Invalidates on collection reference change (React creates new Map/array on state updates).
  const fitCacheRef = useRef<{
    agents: Map<string, Agent> | null
    toolCalls: Map<string, ToolCallNode> | null
    discoveries: Discovery[] | null
    focusRadius: number
    inset: ViewInset | null
    dimensions: { width: number; height: number } | null
    result: Transform | null
  }>({ agents: null, toolCalls: null, discoveries: null, focusRadius: 0, inset: null, dimensions: null, result: null })

  // Initialize transform centered on first agents
  useEffect(() => {
    if (agentCount > 0 && transformRef.current.x === 0 && transformRef.current.y === 0) {
      transformRef.current = { x: dimensions.width / 2, y: dimensions.height / 2, scale: 1 }
    }
  }, [agentCount, dimensions])

  const computeFitTransform = useCallback((): Transform | null => {
    const { agents, toolCalls, discoveries, dimensions, focusArea, inset } = drawPropsRef.current
    if (agents.size === 0) return null

    const focusRadius = focusArea?.radius ?? 0
    // Return cached result if inputs haven't changed (reference equality —
    // React creates new Map/array objects on state updates, so same ref = same data)
    const cache = fitCacheRef.current
    if (cache.agents === agents
      && cache.toolCalls === toolCalls
      && cache.discoveries === discoveries
      && cache.focusRadius === focusRadius
      && cache.inset === inset
      && cache.dimensions === dimensions) {
      return cache.result
    }

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    const include = (centre: { x: number; y: number }) => {
      minX = Math.min(minX, centre.x - HONEYCOMB.radius)
      maxX = Math.max(maxX, centre.x + HONEYCOMB.radius)
      minY = Math.min(minY, centre.y - HONEYCOMB.radius)
      maxY = Math.max(maxY, centre.y + HONEYCOMB.radius)
    }
    if (focusArea) {
      minX = focusArea.x - focusArea.radius; maxX = focusArea.x + focusArea.radius
      minY = focusArea.y - focusArea.radius; maxY = focusArea.y + focusArea.radius
    } else {
      for (const agent of agents.values()) include(cellCentre(agent))
    }
    for (const disc of discoveries) {
      if (disc.opacity > 0.1 && !focusArea) {
        minX = Math.min(minX, disc.x - DISC_BOUNDS_HALF_W)
        maxX = Math.max(maxX, disc.x + DISC_BOUNDS_HALF_W)
        minY = Math.min(minY, disc.y - DISC_BOUNDS_HALF_H)
        maxY = Math.max(maxY, disc.y + DISC_BOUNDS_HALF_H)
      }
    }
    if (minX === Infinity) {
      fitCacheRef.current = { agents, toolCalls, discoveries, focusRadius, inset, dimensions, result: null }
      return null
    }
    const padding = ANIM.viewportPadding
    const boundsW = maxX - minX + padding * 2
    const boundsH = maxY - minY + padding * 2
    const centerX = (minX + maxX) / 2
    const centerY = (minY + maxY) / 2
    // Use the space that the panels leave free
    const left = Math.min(inset.left, Math.max(0, dimensions.width - CAMERA.minView))
    const width = Math.max(CAMERA.minView, dimensions.width - left - inset.right)
    const height = Math.max(CAMERA.minView, dimensions.height - CAMERA.controlsInset - inset.top - inset.bottom)
    const scale = Math.min(width / boundsW, height / boundsH, 2)
    const result = {
      x: left + width / 2 - centerX * scale,
      y: inset.top + height / 2 - centerY * scale,
      scale,
    }
    fitCacheRef.current = { agents, toolCalls, discoveries, focusRadius, inset, dimensions, result }
    return result
  }, [drawPropsRef])

  const doZoomToFit = useCallback(() => {
    userHasNavigatedRef.current = false
    const target = computeFitTransform()
    if (target) targetTransformRef.current = target
  }, [computeFitTransform])

  useEffect(() => {
    if (zoomToFitTrigger && zoomToFitTrigger > 0) doZoomToFit()
  }, [zoomToFitTrigger, doZoomToFit])

  // Opening or closing an agent rearranges everything, so frame it again
  useEffect(() => { doZoomToFit() }, [expandedAgentId, doZoomToFit])

  /** Zoom keeping `anchor` (canvas pixels, centre by default) in place. */
  const zoomBy = useCallback((factor: number, anchor?: { x: number; y: number }) => {
    const { width, height } = drawPropsRef.current.dimensions
    const { x, y } = anchor ?? { x: width / 2, y: height / 2 }
    const t = transformRef.current
    const scale = Math.max(CAMERA.minZoom, Math.min(CAMERA.maxZoom, t.scale * factor))
    userHasNavigatedRef.current = true
    targetTransformRef.current = null
    transformRef.current = { scale, x: x - (x - t.x) * (scale / t.scale), y: y - (y - t.y) * (scale / t.scale) }
  }, [drawPropsRef])

  const screenToCanvas = useCallback((screenX: number, screenY: number) => {
    const canvas = mainCanvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const t = transformRef.current
    return {
      x: (screenX - rect.left - t.x) / t.scale,
      y: (screenY - rect.top - t.y) / t.scale,
    }
  }, [mainCanvasRef])

  /** Call from draw loop to update inertia and auto-fit lerp */
  const updateCamera = useCallback((isDragging: boolean, pauseAutoFit?: boolean) => {
    const transform = transformRef.current

    // Pan inertia
    const inertia = panVelocityRef.current
    if (inertia.active) {
      transformRef.current = { ...transform, x: transform.x + inertia.vx, y: transform.y + inertia.vy }
      inertia.vx *= ANIM.inertiaDecay
      inertia.vy *= ANIM.inertiaDecay
      if (Math.abs(inertia.vx) < 0.1 && Math.abs(inertia.vy) < 0.1) {
        inertia.active = false
      }
    }

    // Auto-fit
    if (!userHasNavigatedRef.current && !isDragging && !pauseAutoFit) {
      const fit = computeFitTransform()
      if (fit) targetTransformRef.current = fit
    }

    // Smooth lerp toward target
    const target = targetTransformRef.current
    if (target) {
      const lerpSpeed = ANIM.autoFitLerp
      const t = transformRef.current
      const nx = t.x + (target.x - t.x) * lerpSpeed
      const ny = t.y + (target.y - t.y) * lerpSpeed
      const ns = t.scale + (target.scale - t.scale) * lerpSpeed
      if (Math.abs(target.x - nx) < 0.5 && Math.abs(target.y - ny) < 0.5 && Math.abs(target.scale - ns) < 0.001) {
        targetTransformRef.current = null
        transformRef.current = { x: target.x, y: target.y, scale: target.scale }
      } else {
        transformRef.current = { x: nx, y: ny, scale: ns }
      }
    }
  }, [computeFitTransform])

  return {
    transformRef,
    userHasNavigatedRef,
    panVelocityRef,
    screenToCanvas,
    doZoomToFit,
    zoomBy,
    updateCamera,
  }
}
