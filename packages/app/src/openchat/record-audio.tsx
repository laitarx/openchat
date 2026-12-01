import { createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "@opencode/ui/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { encodeWav, recordedSignal } from "./wav"

const labels = {
  en: { input: "Microphone input", defaultInput: "System default", unnamedInput: "Audio input", actualInput: "Recorded using", level: "Recorded signal", silent: "Silent recording. Check the selected microphone.", quiet: "Very quiet or sparse signal. Check microphone gain and distance.", clipped: "Signal may be clipped. Reduce input gain.", levelHelp: "Signal level is not a speech intelligibility test.", title: "Record audio locally", start: "Start microphone", stop: "Stop recording", clear: "Discard recording", save: "Download WAV", ready: "Recording ready", requesting: "Requesting microphone access", recording: "Recording (maximum 60 seconds)", converting: "Preparing WAV", error: "Recording unavailable or failed. Check microphone permission and browser support.", help: "Audio stays in this dialog until you download it. For local transcription, save the WAV in your configured OpenChat audio folder and ask the speech tool to transcribe it. Nothing is uploaded automatically. Closing discards the recording." },
  ar: { input: "مدخل الميكروفون", defaultInput: "افتراضي النظام", unnamedInput: "مدخل صوت", actualInput: "جهاز التسجيل", level: "مستوى الإشارة المسجلة", silent: "التسجيل صامت. تحقق من الميكروفون المحدد.", quiet: "الإشارة ضعيفة أو متقطعة. تحقق من مستوى الميكروفون والمسافة.", clipped: "قد تكون الإشارة مشبعة. خفّض مستوى الإدخال.", levelHelp: "مستوى الإشارة لا يقيس وضوح الكلام.", title: "تسجيل الصوت محليًا", start: "تشغيل الميكروفون", stop: "إيقاف التسجيل", clear: "حذف التسجيل", save: "تنزيل WAV", ready: "التسجيل جاهز", requesting: "جارٍ طلب إذن الميكروفون", recording: "جارٍ التسجيل (60 ثانية كحد أقصى)", converting: "جارٍ تجهيز WAV", error: "تعذر التسجيل. تحقق من إذن الميكروفون ودعم المتصفح.", help: "يبقى الصوت هنا حتى تنزله. للتفريغ المحلي احفظ WAV في مجلد الصوت المُعدّ لـ OpenChat واطلب من أداة الصوت تفريغه. لا يُرفع شيء تلقائيًا. إغلاق النافذة يحذف التسجيل." },
}
const MAX_BYTES = 12 * 1024 * 1024

export function OpenChatRecordAudio() {
  const language = useLanguage()
  const platform = usePlatform()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const [state, setState] = createSignal<"idle" | "requesting" | "recording" | "converting" | "ready" | "error">("idle")
  const [url, setUrl] = createSignal<string>()
  const [devices, setDevices] = createSignal<MediaDeviceInfo[]>([])
  const [device, setDevice] = createSignal("")
  const [usedDevice, setUsedDevice] = createSignal("")
  const [quality, setQuality] = createSignal<ReturnType<typeof recordedSignal>>()
  let generation = 0
  let stream: MediaStream | undefined
  let recorder: MediaRecorder | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function refreshDevices() {
    const media = navigator.mediaDevices
    if (!media?.enumerateDevices) return
    const attempt = generation
    void media.enumerateDevices().then((items) => {
      if (disposed || attempt !== generation) return
      setDevices(items.filter((item) => item.kind === "audioinput" && !!item.deviceId))
    }).catch(() => undefined)
  }

  // Enumerating an already-authorized microphone does not open a recording stream.
  onMount(refreshDevices)

  function release() {
    clearTimeout(timer)
    timer = undefined
    const active = recorder
    recorder = undefined
    if (active) {
      active.ondataavailable = null
      active.onstop = null
      active.onerror = null
      if (active.state !== "inactive") active.stop()
    }
    stream?.getTracks().forEach((track) => track.stop())
    stream = undefined
  }
  function clear() {
    generation++
    release()
    const previous = url()
    if (previous) URL.revokeObjectURL(previous)
    setUrl(undefined)
    setQuality(undefined)
    setUsedDevice("")
    if (!disposed) setState("idle")
  }
  onCleanup(() => { disposed = true; clear() })

  async function start() {
    if (disposed || state() === "recording" || state() === "requesting" || state() === "converting") return
    clear()
    const attempt = generation
    const current = () => !disposed && attempt === generation
    setState("requesting")
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("Unsupported microphone")
      if (platform.requestMicrophone && !(await platform.requestMicrophone())) throw new Error("Permission denied")
      if (!current()) return
      const selected = device()
      const acquired = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, ...(selected ? { deviceId: { exact: selected } } : {}) }, video: false })
      if (!current()) { acquired.getTracks().forEach((track) => track.stop()); return }
      stream = acquired
      setUsedDevice(acquired.getAudioTracks()[0]?.label || copy().defaultInput)
      // Refresh labels after the browser grants access for this recording.
      refreshDevices()
      const active = new MediaRecorder(acquired)
      recorder = active
      const chunks: Blob[] = []
      let bytes = 0
      let excessive = false
      active.ondataavailable = (event) => {
        if (!current()) return
        bytes += event.data.size
        if (bytes > MAX_BYTES) {
          excessive = true
          if (active.state !== "inactive") active.stop()
          return
        }
        if (event.data.size) chunks.push(event.data)
      }
      active.onerror = () => {
        if (!current()) return
        release()
        setState("error")
      }
      active.onstop = async () => {
        if (!current()) return
        release()
        if (excessive || !chunks.length) { setState("error"); return }
        setState("converting")
        let context: AudioContext | undefined
        try {
          context = new AudioContext({ sampleRate: 16000 })
          const raw = await new Blob(chunks, { type: active.mimeType }).arrayBuffer()
          const decoded = await context.decodeAudioData(raw)
          // Browser codecs may add a small padding tail; cap PCM to 60 seconds.
          const frames = Math.min(decoded.length, decoded.sampleRate * 60)
          const audio = encodeWav(Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, i) => decoded.getChannelData(i).subarray(0, frames)), decoded.sampleRate)
          if (!current()) return
          setQuality(recordedSignal(audio))
          setUrl(URL.createObjectURL(new Blob([audio], { type: "audio/wav" })))
          setState("ready")
        } catch {
          if (current()) setState("error")
        } finally {
          await context?.close().catch(() => undefined)
        }
      }
      active.start(250)
      timer = setTimeout(() => { if (current() && active.state !== "inactive") active.stop() }, 60_000)
      setState("recording")
    } catch {
      if (current()) { release(); setState("error") }
    }
  }

  function download() {
    const source = url()
    if (!source) return
    const link = document.createElement("a")
    link.href = source
    link.download = "openchat-recording.wav"
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-sm disabled:opacity-50"
  return (
    <Dialog size="large" fit>
      <DialogHeader closeLabel={language.t("common.close")}><DialogTitle>{copy().title}</DialogTitle></DialogHeader>
      <DialogBody class="flex flex-col gap-3 p-4">
        <p class="text-xs leading-5 text-v2-text-text-muted">{copy().help}</p>
        <Show when={devices().length > 0}>
          <label class="flex flex-col gap-1 text-sm">
            {copy().input}
            <select class="rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2" value={device()} disabled={["requesting", "recording", "converting"].includes(state())} onChange={(event) => setDevice(event.currentTarget.value)}>
              <option value="">{copy().defaultInput}</option>
              <For each={devices()}>{(item, index) => <option value={item.deviceId}>{item.label || `${copy().unnamedInput} ${index() + 1}`}</option>}</For>
            </select>
          </label>
        </Show>
        <Show when={state() === "requesting" || state() === "recording" || state() === "converting" || state() === "ready"}>
          <p role="status" class="text-sm">{state() === "requesting" ? copy().requesting : state() === "recording" ? copy().recording : state() === "converting" ? copy().converting : copy().ready}</p>
        </Show>
        <Show when={state() === "error"}><p role="alert" class="text-sm">{copy().error}</p></Show>
        <Show when={url()}>{(source) => <audio controls preload="metadata" src={source()} class="w-full" />}</Show>
        <Show when={quality()}>{(signal) => (
          <section aria-label={copy().level} class="rounded-lg border border-v2-border-border-muted p-2 text-xs">
            <p dir="auto">{copy().actualInput}: {usedDevice()}</p>
            <p dir="ltr" class="tabular-nums">{signal().duration.toFixed(1)} s · RMS {signal().rmsDb} dBFS · Peak {signal().peakDb} dBFS</p>
            <p>{copy().levelHelp}</p>
            <Show when={signal().silent}><p role="alert">{copy().silent}</p></Show>
            <Show when={!signal().silent && signal().quiet}><p role="status">{copy().quiet}</p></Show>
            <Show when={signal().clipped}><p role="status">{copy().clipped}</p></Show>
          </section>
        )}</Show>
        <div class="flex flex-wrap gap-2">
          <button type="button" class={button} disabled={["requesting", "recording", "converting"].includes(state())} onClick={() => void start()}>{copy().start}</button>
          <button type="button" class={button} disabled={state() !== "recording"} onClick={() => { if (recorder && recorder.state !== "inactive") recorder.stop() }}>{copy().stop}</button>
          <button type="button" class={button} disabled={state() === "idle"} onClick={clear}>{copy().clear}</button>
          <button type="button" class={button} disabled={!url()} onClick={download}>{copy().save}</button>
        </div>
      </DialogBody>
    </Dialog>
  )
}
