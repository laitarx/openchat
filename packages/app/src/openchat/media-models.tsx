import { createEffect, createSignal, For, Show, onCleanup } from "solid-js"
import { Schema } from "effect"
import { Persistence } from "@/runtime/persistence/schema"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { useServerSDK } from "@/runtime/server/client"
import { useLanguage } from "@/runtime/i18n/language"

type Kind = "image" | "video"
type Model = { id: string; providerID: string; name: string; type?: string; enabled: boolean }
const Settings = Persistence.struct({ image: Schema.String, video: Schema.String, videoJob: Schema.String })
const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"
const field = "w-full rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"
const key = (m: Model) => JSON.stringify([m.providerID, m.id])
const safeMimes = new Set(["image/png", "image/jpeg", "image/webp", "video/mp4", "video/webm"])
export function OpenChatMediaModels(props: { directory: () => string | undefined }) {
  const sdk = useServerSDK()
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const [settings, setSettings, , ready] = persisted(Persist.serverGlobal(sdk.scope, "openchat.media-models.v1"), Settings, { image: "", video: "", videoJob: "" })
  const [models, setModels] = createSignal<Model[]>([])
  const [kind, setKind] = createSignal<Kind>("image")
  const [prompt, setPrompt] = createSignal("")
  const [review, setReview] = createSignal<{ directory: string; kind: Kind; model: Model; prompt: string }>()
  const [busy, setBusy] = createSignal(false)
  const [status, setStatus] = createSignal("")
  const [output, setOutput] = createSignal<{ url: string; mime: string }>()
  const current = () => models().find(m => m.enabled && m.type === kind() && key(m) === settings[kind()])
  let disposed = false
  function clear() { const old = output(); if (old) URL.revokeObjectURL(old.url); setOutput(undefined) }
  onCleanup(() => { disposed = true; clear() })
  createEffect(() => { props.directory(); setModels([]); setReview(undefined) })
  async function load() {
    const directory = props.directory()
    if (!directory || busy()) return
    setBusy(true); setReview(undefined)
    try {
      const result = await sdk.api.model.list({ location: { directory }, types: ["image", "video"] })
      if (!disposed && directory === props.directory()) setModels(result.data.filter(m => m.enabled && (m.type === "image" || m.type === "video")))
      setStatus(ar() ? "حُدّثت النماذج" : "Models refreshed")
    } catch { setStatus(ar() ? "تعذر تحميل النماذج" : "Could not load models") }
    finally { setBusy(false) }
  }
  function show(bytes: Uint8Array, mime: string) {
    if (disposed || !safeMimes.has(mime) || bytes.byteLength > 50 * 1024 * 1024) throw Error("Unsupported media")
    clear()
    setOutput({ url: URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime })), mime })
  }
  async function generate() {
    const target = review()
    if (!target || busy() || target.directory !== props.directory()) return
    setBusy(true); setReview(undefined)
    try {
      const fresh = await sdk.api.model.list({ location: { directory: target.directory }, types: [target.kind] })
      if (disposed || target.directory !== props.directory() || !fresh.data.some(m => m.enabled && m.type === target.kind && key(m) === key(target.model))) throw Error("Model unavailable")
      const model = { id: target.model.id, providerID: target.model.providerID }
      if (target.kind === "image") {
        const result = await sdk.api.experimental.generate.image({ model, prompt: target.prompt, n: 1 })
        const first = result.images[0]
        if (!first || first.data.length > 70 * 1024 * 1024 || !first.mime.startsWith("image/")) throw Error("Image unavailable")
        show(Uint8Array.from(atob(first.data), c => c.charCodeAt(0)), first.mime)
        setStatus(ar() ? "تم استلام الصورة" : "Image received")
      } else {
        const result = await sdk.api.experimental.generate.video.create({ model, prompt: target.prompt })
        setSettings("videoJob", result.id)
        setStatus(ar() ? "قُبلت مهمة الفيديو؛ حدّث حالتها" : "Video job accepted; refresh its status")
      }
    } catch { setStatus(ar() ? "تعذر التوليد بالنموذج المحدد؛ لم يُستخدم بديل" : "Generation failed with selected model; no fallback used") }
    finally { setBusy(false) }
  }
  async function videoStatus() {
    const id = settings.videoJob
    if (!id || busy()) return
    setBusy(true)
    try {
      const result = await sdk.api.experimental.generate.video.get({ id })
      if (result.status === "completed") {
        const blob = result.blobs.find(b => b.mime === "video/mp4" || b.mime === "video/webm")
        if (!blob || blob.bytes > 50 * 1024 * 1024) throw Error("Unsupported video")
        const bytes = await sdk.api.experimental.blob.get({ id: blob.id })
        if (bytes.byteLength !== blob.bytes) throw Error("Unexpected size")
        show(bytes, blob.mime)
      }
      setStatus(result.status)
    } catch { setStatus(ar() ? "تعذر تحميل حالة الفيديو" : "Could not load video status") }
    finally { setBusy(false) }
  }
  return <details class="rounded-lg border border-v2-border-border-muted p-3">
    <summary class="cursor-pointer text-sm font-medium">{ar() ? "نماذج توليد الصور والفيديو" : "Image and video models"}</summary>
    <div class="mt-2 flex flex-col gap-2">
      <p class="text-xs">{ar() ? "اختر محرك المزود من كتالوج OpenCode. الإعداد مستقل لكل نوع. ComfyUI المحلي يظل متاحًا عبر أدوات MCP. قد يفرض المزود رسومًا." : "Select a provider engine from the OpenCode catalog, independently for each media type. Local ComfyUI remains available through MCP. Provider charges may apply."}</p>
      <button type="button" class={button} disabled={busy() || !props.directory()} onClick={() => void load()}>{ar() ? "تحميل محركات الوسائط" : "Load media engines"}</button>
      <select class={field} value={kind()} disabled={busy()} onChange={e => { setKind(e.currentTarget.value === "video" ? "video" : "image"); setReview(undefined) }}><option value="image">{ar() ? "صورة" : "Image"}</option><option value="video">{ar() ? "فيديو" : "Video"}</option></select>
      <select class={field} disabled={busy() || !ready()} value={settings[kind()]} onChange={e => { setSettings(kind(), e.currentTarget.value); setReview(undefined) }}>
        <option value="" selected={!settings[kind()]}>{ar() ? "دون اختيار" : "No selection"}</option>
        <Show when={settings[kind()] && !current()}><option value={settings[kind()]} selected disabled>{ar() ? "النموذج المحفوظ غير متاح" : "Saved model unavailable"}</option></Show>
        <For each={models().filter(m => m.type === kind())}>{m => <option value={key(m)} selected={settings[kind()] === key(m)}>{m.providerID} / {m.name}</option>}</For>
      </select>
      <textarea class={field} rows={3} maxLength={4000} value={prompt()} disabled={busy()} onInput={e => { setPrompt(e.currentTarget.value); setReview(undefined) }} placeholder={ar() ? "وصف الوسائط" : "Media prompt"} />
      <button class={button} type="button" disabled={!current() || !prompt().trim() || busy()} onClick={() => { const directory = props.directory(), model = current(); if (directory && model) setReview({ directory, model, kind: kind(), prompt: prompt().trim() }) }}>{ar() ? "مراجعة طلب التوليد" : "Review generation"}</button>
      <Show when={review()}>{r => <div class="flex flex-col gap-2 text-xs"><bdi>{r().model.providerID} / {r().model.name}</bdi><p>{ar() ? "سيُرسل الوصف إلى هذا المزود وقد تُحسب رسوم." : "Prompt will be sent to this provider; charges may apply."}</p><div class="flex gap-2"><button type="button" class={button} onClick={() => void generate()}>{ar() ? "تأكيد التوليد" : "Confirm generation"}</button><button type="button" class={button} onClick={() => setReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div></div>}</Show>
      <Show when={settings.videoJob}><button type="button" class={button} disabled={busy()} onClick={() => void videoStatus()}>{ar() ? "تحديث آخر مهمة فيديو" : "Refresh last video job"}</button></Show>
      <Show when={output()}>{o => <div class="flex flex-col gap-2"><Show when={o().mime.startsWith("image/")} fallback={<video src={o().url} controls class="w-full" />}><img src={o().url} alt={ar() ? "ناتج التوليد" : "Generated result"} class="w-full" /></Show><a class={button} href={o().url} download={"openchat-media." + o().mime.split("/")[1]}>{ar() ? "تنزيل الناتج" : "Download result"}</a></div>}</Show>
      <p role="status" class="text-xs">{status()}</p>
    </div>
  </details>
}
