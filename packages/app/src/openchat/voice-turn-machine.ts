type Target = { directory: string; providerID: string; modelID: string }
export type VoiceTarget = Target
export type VoiceTurn = {
  token: symbol
  target: Target
  sessionID?: string
  messageID?: string
}

export type VoiceTurnState =
  | { status: "idle" }
  | { status: "pending" | "loading"; turn: VoiceTurn }
  | { status: "sent" | "done" | "failed"; turn: VoiceTurn }

type Event =
  | { type: "start"; turn: VoiceTurn }
  | { type: "session"; token: symbol; sessionID: string }
  | { type: "sending"; token: symbol; messageID: string }
  | { type: "admitted"; token: symbol; messageID: string }
  | { type: "settle"; token: symbol; status: "sent" | "done" | "failed" }
  | { type: "clear" }

export function transitionVoiceTurn(state: VoiceTurnState, event: Event): VoiceTurnState {
  if (event.type === "clear") return { status: "idle" }
  if (event.type === "start") {
    if (state.status === "loading" || state.status === "pending") return state
    return { status: event.turn.messageID ? "loading" : "pending", turn: event.turn }
  }
  if (state.status === "idle" || state.turn.token !== event.token) return state
  if (event.type === "session" && state.status === "pending") return { ...state, turn: { ...state.turn, sessionID: event.sessionID } }
  if (event.type === "sending" && state.status === "pending") return { ...state, turn: { ...state.turn, messageID: event.messageID } }
  if (event.type === "admitted" && state.status === "pending") return { status: "loading", turn: { ...state.turn, messageID: event.messageID } }
  if (event.type === "settle") return { status: event.status, turn: state.turn }
  return state
}
