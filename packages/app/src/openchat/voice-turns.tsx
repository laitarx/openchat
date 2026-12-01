import { createEffect, createSignal, For, onCleanup, Show } from "solid-js"
import { useDialog } from "@opencode/ui/context/dialog"
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "@opencode/ui/dialog"
import type { SessionMessageInfo } from "@opencode/client/promise"
import { SessionMessage } from "@opencode/schema/session-message"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import { useServer } from "@/runtime/server/current"
import { useTabs } from "@/shell/tabs/tabs"
import { OpenChatDictation } from "./dictation"
import { useOpenChatSpeech } from "./speech"
import { latestSpeechText } from "./speech-text"
import { taskModelKey } from "./task-models"
import { transitionVoiceTurn, type VoiceTurn, type VoiceTurnState } from "./voice-turn-machine"

type Model = { providerID: string; id: string; name: string }
const button = "rounded border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"
const field = "w-full rounded border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"

export function OpenChatVoiceTurns(props: { directory: () => string | undefined }) {
  const language = useLanguage()
  const tr = (ar: string, en: string) => language.locale() === "ar" ? ar : en
  const sdk = useServerSDK(), server = useServer(), tabs = useTabs(), dialog = useDialog()
  const [state, setState] = createSignal<VoiceTurnState>({ status: "idle" })
  const [models, setModels] = createSignal<Model[]>([])
  const [modelKey, setModelKey] = createSignal("")
  const [text, setText] = createSignal("")
  const [messages, setMessages] = createSignal<SessionMessageInfo[]>([])
  const [autoRead, setAutoRead] = createSignal(false)
  const [feedback, setFeedback] = createSignal("")
  const [sessionID, setSessionID] = createSignal<string>()
  const [modelLoading, setModelLoading] = createSignal(false)
  let request: AbortController | undefined
  const speech = useOpenChatSpeech({ messages, revertID: () => undefined, sessionKey: () => sessionID() ?? "" })
  const busy = () => state().status === "pending" || state().status === "loading"
  const choice = () => models().find(item => taskModelKey({ providerID: item.providerID, modelID: item.id }) === modelKey())
  const reply = () => latestSpeechText(messages())
  type Event = Parameters<typeof transitionVoiceTurn>[1]
  const dispatch = (event: Event) => setState(value => transitionVoiceTurn(value, event))
  const current = (turn: VoiceTurn, signal: AbortSignal) => {
    const value = state()
    return !signal.aborted && value.status !== "idle" && value.turn.token === turn.token && props.directory() === turn.target.directory
  }

  createEffect(() => {
    props.directory()
    request?.abort()
    speech.stop()
    setMessages([])
    setText("")
    setSessionID(undefined)
    setModels([])
    setModelKey("")
    dispatch({ type: "clear" })
  })
  onCleanup(() => request?.abort())

  async function loadModels() {
    const directory = props.directory()
    if (!directory || modelLoading() || busy()) return
    setModelLoading(true)
    try {
      const result = await sdk.api.model.list({ location: { directory }, types: ["chat"] }, { signal: AbortSignal.timeout(12000) })
      if (directory !== props.directory()) return
      setModels(result.data.filter(item => item.enabled))
    } catch { setFeedback(tr("تعذّر تحميل النماذج", "Could not load models")) }
    finally { setModelLoading(false) }
  }

  async function readTurn(turn: VoiceTurn, controller: AbortController) {
    if (!turn.sessionID || !turn.messageID) return
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90000)])
    try {
      await sdk.api.experimental.session.wait({ sessionID: turn.sessionID }, { signal })
      const result = await sdk.api.message.list({ sessionID: turn.sessionID, order: "desc", limit: 80 }, { signal })
      if (!current(turn, controller.signal)) return
      const items = [...result.data].reverse()
      const start = items.findIndex(item => item.type === "user" && item.id === turn.messageID)
      if (start === -1) {
        dispatch({ type: "settle", token: turn.token, status: "sent" })
        return
      }
      const next = items.slice(start + 1).findIndex(item => item.type === "user")
      const selected = items.slice(start + 1, next < 0 ? undefined : start + 1 + next)
      if (!latestSpeechText(selected)) {
        const ended = selected.some(item => item.type === "idle")
        dispatch({ type: "settle", token: turn.token, status: ended ? "done" : "sent" })
        if (ended) setFeedback(tr("انتهى الدور من دون رد نصي.", "The turn ended without a text reply."))
        return
      }
      setMessages(selected)
      dispatch({ type: "settle", token: turn.token, status: "done" })
      if (autoRead()) speech.read()
    } catch {
      if (current(turn, controller.signal)) dispatch({ type: "settle", token: turn.token, status: "sent" })
    }
  }

  async function send() {
    const directory = props.directory(), model = choice(), prompt = text().trim()
    if (!directory || !model || !prompt || busy() || state().status === "sent") return
    const token = Symbol()
    const turn = { token, target: { directory, providerID: model.providerID, modelID: model.id } }
    const controller = new AbortController()
    request = controller
    dispatch({ type: "start", turn })
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
    speech.stop()
    setMessages([])
    setFeedback("")
    let submitted = false
    try {
      const id = sessionID()
      const session = id
        ? await sdk.api.session.get({ sessionID: id }, { signal })
        : await sdk.api.session.create({ location: { directory }, title: "OpenChat Voice · " + prompt.slice(0, 48),
          model: { providerID: model.providerID, id: model.id }, metadata: { openchatVoiceTurns: true } }, { signal })
      if (!current(turn, controller.signal)) return
      if (session.location.directory !== directory || session.model?.id !== model.id || session.model?.providerID !== model.providerID) throw Error("Model or workspace changed")
      setSessionID(session.id)
      dispatch({ type: "session", token, sessionID: session.id })
      const messageID = SessionMessage.ID.create()
      dispatch({ type: "sending", token, messageID })
      submitted = true
      const result = await sdk.api.session.prompt({ id: messageID, sessionID: session.id, text: prompt }, { signal })
      if (!current(turn, controller.signal)) return
      dispatch({ type: "admitted", token, messageID: result.data.id })
      setText("")
      await readTurn({ ...turn, sessionID: session.id, messageID: result.data.id }, controller)
    } catch {
      if (!current(turn, controller.signal)) return
      dispatch({ type: "settle", token, status: submitted ? "sent" : "failed" })
      setFeedback(tr("تعذّر تأكيد الدور. راجع المحادثة أو حالة النموذج.", "The turn could not be confirmed. Check the conversation or the model."))
    }
  }

  function refreshReply() {
    const value = state()
    if (value.status !== "sent" || props.directory() !== value.turn.target.directory) return
    const controller = new AbortController()
    const turn = { ...value.turn, token: Symbol() }
    request = controller
    dispatch({ type: "start", turn })
    void readTurn(turn, controller)
  }

  async function interrupt() {
    const value = state()
    const id = sessionID()
    speech.stop()
    if (!id || value.status === "idle") return
    request?.abort()
    dispatch({ type: "settle", token: value.turn.token, status: value.turn.messageID ? "sent" : "failed" })
    try {
      await sdk.api.session.interrupt({ sessionID: id }, { signal: AbortSignal.timeout(10000) })
      setFeedback(tr("أُرسل طلب الإيقاف.", "Interruption requested."))
    } catch { setFeedback(tr("لم يتأكد الإيقاف. افتح المحادثة.", "Interruption was not confirmed. Open the conversation.")) }
  }

  function newConversation() {
    if (busy()) return
    request?.abort()
    speech.stop()
    setSessionID(undefined)
    setMessages([])
    setText("")
    setFeedback("")
    dispatch({ type: "clear" })
  }

  return <Dialog>
    <DialogHeader><DialogTitle>{tr("محادثة صوتية بالتناوب", "Turn-based voice chat")}</DialogTitle></DialogHeader>
    <DialogBody>
      <div class="flex min-w-0 flex-col gap-3">
        <p class="text-xs">{tr("التفريغ والقراءة على جهازك. عند الإرسال يصل النص إلى النموذج المحدد ويُحفظ في محادثة.", "Dictation and playback stay on your device. Sending shares the text with the selected model and saves it in a conversation.")}</p>
        <button type="button" class={button} disabled={busy() || modelLoading() || !!sessionID()} onClick={() => void loadModels()}>{tr("تحميل النماذج", "Load models")}</button>
        <select class={field} dir="auto" aria-label={tr("نموذج المحادثة", "Chat model")} disabled={busy() || !!sessionID()} value={modelKey()} onChange={e => setModelKey(e.currentTarget.value)}>
          <option value="">{tr("اختر نموذجًا", "Select a model")}</option>
          <For each={models()}>{model => <option value={taskModelKey({ providerID: model.providerID, modelID: model.id })}>{model.providerID} / {model.name}</option>}</For>
        </select>
        <button type="button" class={button} disabled={busy() || state().status === "sent"} onClick={() => {
          speech.stop()
          void dialog.push(() => <OpenChatDictation accept={setText} />)
        }}>{tr("إملاء رسالة", "Dictate a message")}</button>
        <textarea dir="auto" class={field} rows={3} maxLength={12000} disabled={busy()} aria-label={tr("نص الرسالة", "Message text")} value={text()} onInput={e => setText(e.currentTarget.value)} />
        <label class="text-xs"><input type="checkbox" checked={autoRead()} onChange={e => setAutoRead(e.currentTarget.checked)} /> {tr("اقرأ الرد تلقائيًا بصوت محلي", "Read replies automatically with a local voice")}</label>
        <div class="flex flex-wrap gap-2">
          <button type="button" class={button} disabled={!choice() || !text().trim() || busy() || state().status === "sent"} onClick={() => void send()}>{tr("إرسال النص إلى النموذج", "Send text to the model")}</button>
          <Show when={state().status === "sent"}><button type="button" class={button} onClick={refreshReply}>{tr("تحقق من الرد", "Check for reply")}</button></Show>
          <Show when={busy() && sessionID()}><button type="button" class={button} onClick={() => void interrupt()}>{tr("إيقاف الرد", "Interrupt reply")}</button></Show>
          <Show when={sessionID()}>{id => <>
            <button type="button" class={button} onClick={() => tabs.previewSession({ server: server.key, sessionId: id() })}>{tr("فتح المحادثة", "Open conversation")}</button>
            <button type="button" class={button} disabled={busy()} onClick={newConversation}>{tr("محادثة صوتية جديدة", "New voice conversation")}</button>
          </>}</Show>
        </div>
        <Show when={busy()}><p class="text-xs" role="status">{tr("بانتظار الرد", "Waiting for reply")}</p></Show>
        <Show when={state().status === "sent"}><p class="text-xs" role="status">{tr("تحقق من حالة الرسالة أو راجع الموافقات في المحادثة.", "Check the message status or review approvals in the conversation.")}</p></Show>
        <Show when={reply()}><p dir="auto" class="max-h-52 overflow-auto whitespace-pre-wrap break-words text-sm">{reply()}</p>
          <div class="flex gap-2">
            <button type="button" class={button} disabled={speech.playing()} onClick={speech.read}>{tr("اقرأ الرد", "Read reply")}</button>
            <button type="button" class={button} disabled={!speech.playing()} onClick={speech.stop}>{tr("إيقاف القراءة", "Stop reading")}</button>
          </div>
        </Show>
        <p role="status" class="text-xs">{feedback()}</p>
      </div>
    </DialogBody>
  </Dialog>
}
