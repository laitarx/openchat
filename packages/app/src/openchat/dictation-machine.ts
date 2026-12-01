export type DictationError = "unsupported" | "language" | "microphone" | "recognition" | "timeout"
export type DictationState =
  | { status: "idle" }
  | { status: "listening" | "stopping"; attempt: symbol; text: string }
  | { status: "review"; text: string; error?: DictationError }

type Event =
  | { type: "start"; attempt: symbol }
  | { type: "unavailable" }
  | { type: "text" | "edit"; text: string; attempt?: symbol }
  | { type: "stop" | "end"; attempt: symbol }
  | { type: "error"; attempt: symbol; error: DictationError }
  | { type: "discard" }

export function transitionDictation(state: DictationState, event: Event): DictationState {
  if (event.type === "discard") return { status: "idle" }
  if (state.status === "idle" || state.status === "review") {
    if (event.type === "start") return { status: "listening", attempt: event.attempt, text: "" }
    if (event.type === "unavailable") return { status: "review", text: "", error: "unsupported" }
    if (state.status === "review" && event.type === "edit") return { ...state, text: event.text.slice(0, 12000) }
    return state
  }
  if (!("attempt" in event) || state.attempt !== event.attempt) return state
  if (event.type === "text") return { ...state, text: event.text.slice(0, 12000) }
  if (event.type === "stop") return { ...state, status: "stopping" }
  if (event.type === "end") return { status: "review", text: state.text }
  if (event.type === "error") return { status: "review", text: state.text, error: event.error }
  return state
}
