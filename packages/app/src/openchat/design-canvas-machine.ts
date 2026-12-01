export type CanvasPoint = { x: number; y: number }
type ActiveDrag = {
  status: "dragging"
  pointer: number
  layer: number
  source: string
  start: CanvasPoint
  original: CanvasPoint
  position: CanvasPoint
}
export type CanvasDrag = { status: "idle" } | ActiveDrag
export const idleCanvasDrag: CanvasDrag = { status: "idle" }
type Event =
  | { type: "start"; pointer: number; layer: number; source: string; start: CanvasPoint; original: CanvasPoint }
  | { type: "move"; pointer: number; point: CanvasPoint }
  | { type: "end"; pointer: number }

export function transitionCanvasDrag(state: CanvasDrag, event: Event): CanvasDrag {
  if (event.type === "start") {
    if (state.status !== "idle") return state
    return { status: "dragging", pointer: event.pointer, layer: event.layer, source: event.source,
      start: event.start, original: event.original, position: event.original }
  }
  if (state.status !== "dragging" || state.pointer !== event.pointer) return state
  if (event.type === "end") return idleCanvasDrag
  const x = Math.max(0, Math.min(800, Math.round(state.original.x + event.point.x - state.start.x)))
  const y = Math.max(0, Math.min(450, Math.round(state.original.y + event.point.y - state.start.y)))
  return state.position.x === x && state.position.y === y ? state : { ...state, position: { x, y } }
}
