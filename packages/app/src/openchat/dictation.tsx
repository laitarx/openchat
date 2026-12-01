import { createSignal, onCleanup, Show } from "solid-js"
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "@opencode/ui/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { useDialog } from "@opencode/ui/context/dialog"
import type { ComposerModel } from "@/composer/model"
import { transitionDictation, type DictationError, type DictationState } from "./dictation-machine"

type Recognition = EventTarget & {
  processLocally: boolean
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  abort(): void
}
type Result = { isFinal: boolean; [index: number]: { transcript: string } | undefined }
type ResultEvent = Event & { results: ArrayLike<Result> }
type ErrorEvent = Event & { error: string }

const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"
const field = "rounded border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"

export function OpenChatDictation(props: { composer: ComposerModel } | { accept: (text: string) => void }) {
  const language = useLanguage()
  const dialog = useDialog()
  const tr = (ar: string, en: string) => language.locale() === "ar" ? ar : en
  const [state, setState] = createSignal<DictationState>({ status: "idle" })
  const [locale, setLocale] = createSignal(tr("ar-SA", "en-US"))
  type Transition = Parameters<typeof transitionDictation>[1]
  const dispatch = (event: Transition) => setState(value => transitionDictation(value, event))
  const active = () => state().status === "listening" || state().status === "stopping"
  const review = () => { const value = state(); return value.status === "review" ? value : undefined }
  const canInsert = () => "accept" in props || (props.composer.mode() === "normal" && !props.composer.value().trim() &&
    props.composer.parts().every(part => part.type === "text") && !props.composer.uploads().length)
  let release: (() => void) | undefined
  let requestStop: (() => void) | undefined
  onCleanup(() => {
    release?.()
    dispatch({ type: "discard" })
  })

  function start() {
    if (active()) return
    const browser = window as Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
    const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
    if (!Constructor) { dispatch({ type: "unavailable" }); return }
    let recognition: Recognition
    try {
      recognition = new Constructor()
      if (!("processLocally" in recognition)) { dispatch({ type: "unavailable" }); return }
      recognition.processLocally = true
      if (recognition.processLocally !== true) { dispatch({ type: "unavailable" }); return }
      recognition.lang = locale()
      recognition.continuous = true
      recognition.interimResults = false
    } catch { dispatch({ type: "unavailable" }); return }

    const attempt = Symbol()
    dispatch({ type: "start", attempt })
    const listeners = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const detach = () => {
      clearTimeout(timer)
      listeners.abort()
      release = undefined
      requestStop = undefined
    }
    release = () => {
      detach()
      try { recognition.abort() } catch { /* The browser already ended recognition. */ }
    }
    const fail = (error: DictationError) => {
      dispatch({ type: "error", attempt, error })
      release?.()
    }
    requestStop = () => {
      dispatch({ type: "stop", attempt })
      clearTimeout(timer)
      timer = setTimeout(() => fail("timeout"), 3000)
      try { recognition.stop() } catch { fail("recognition") }
    }
    const options = { signal: listeners.signal }
    recognition.addEventListener("result", event => {
      const text = Array.from((event as ResultEvent).results)
        .filter(result => result.isFinal)
        .map(result => result[0]?.transcript.trim() ?? "")
        .filter(Boolean).join(" ")
      dispatch({ type: "text", attempt, text })
      if (text.length >= 12000 && state().status === "listening") requestStop?.()
    }, options)
    recognition.addEventListener("end", () => { detach(); dispatch({ type: "end", attempt }) }, options)
    recognition.addEventListener("error", event => {
      const code = (event as ErrorEvent).error
      fail(code === "language-not-supported" ? "language" :
        ["not-allowed", "service-not-allowed", "audio-capture"].includes(code) ? "microphone" : "recognition")
    }, options)
    timer = setTimeout(() => requestStop?.(), 60000)
    try { recognition.start() } catch { fail("recognition") }
  }

  function insert() {
    const text = review()?.text.trim()
    if (!text || !canInsert()) return
    if ("accept" in props) {
      props.accept(text)
      dispatch({ type: "discard" })
      dialog.close()
      return
    }
    props.composer.onInput(text, [{ type: "text", content: text, start: 0, end: text.length }], text.length)
    dispatch({ type: "discard" })
    dialog.close()
    props.composer.restoreFocus(text.length)
  }

  function errorText(error: DictationError) {
    if (error === "unsupported") return tr("المتصفح لا يدعم الإملاء المحلي.", "This browser does not support on-device dictation.")
    if (error === "language") return tr("حزمة هذه اللغة غير متاحة محليًا في المتصفح.", "This language pack is unavailable locally in the browser.")
    if (error === "microphone") return tr("تعذر الوصول إلى الميكروفون.", "Microphone access is unavailable.")
    if (error === "timeout") return tr("انتهت مهلة الإنهاء. راجع النص المتاح.", "Finishing timed out. Review the available text.")
    return tr("تعذر إكمال التفريغ المحلي.", "On-device recognition could not finish.")
  }

  return <Dialog>
    <DialogHeader><DialogTitle>{tr("إملاء محلي", "On-device dictation")}</DialogTitle></DialogHeader>
    <DialogBody>
      <div class="flex flex-col gap-3 p-2">
        <p class="text-xs">{tr("راجع نص التفريغ بعد التسجيل. يبدأ الميكروفون عند الضغط على تشغيل.", "Review the transcription after recording. The microphone starts when you press Start.")}</p>
        <label class="flex gap-2 items-center text-xs">{tr("لغة الإملاء", "Dictation language")}
          <select class={field} value={locale()} disabled={active()} onChange={e => setLocale(e.currentTarget.value)}>
            <option value="ar-SA">العربية</option><option value="en-US">English</option>
          </select>
        </label>
        <div class="flex gap-2">
          <button type="button" class={button} disabled={state().status !== "idle"} onClick={start}>{tr("تشغيل", "Start")}</button>
          <button type="button" class={button} disabled={state().status !== "listening"} onClick={() => requestStop?.()}>{tr("إيقاف", "Stop")}</button>
          <button type="button" class={button} disabled={state().status === "idle"} onClick={() => { release?.(); dispatch({ type: "discard" }) }}>{tr("تجاهل", "Discard")}</button>
        </div>
        <Show when={active()}><p role="status" class="text-xs">{state().status === "stopping" ? tr("جارٍ الإنهاء", "Finishing") : tr("جارٍ طلب الإذن أو الإملاء", "Requesting permission or listening")}</p></Show>
        <Show when={review()}>{result => <>
          <Show when={result().error}>{error => <p role="alert" class="text-xs">{errorText(error())}</p>}</Show>
          <textarea dir="auto" class={field + " min-h-24"} aria-label={tr("نص الإملاء", "Dictated text")} value={result().text} maxLength={12000} onInput={e => dispatch({ type: "edit", text: e.currentTarget.value })} />
          <button type="button" class={button} disabled={!result().text.trim() || !canInsert()} onClick={insert}>{"accept" in props ? tr("اعتماد النص", "Use transcription") : tr("إدراج في المسودة", "Insert into draft")}</button>
        </>}</Show>
      </div>
    </DialogBody>
  </Dialog>
}
