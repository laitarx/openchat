import { createSignal, For, onCleanup, Show } from "solid-js"
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "@opencode/ui/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import type { OutputFile } from "./output-files"

const labels = {
  en: { title: "Conversation files", help: "Up to 100 supported files from currently loaded, visible tool results. Select a file to load its saved bytes. External links and executable previews are not opened.", empty: "No supported files in loaded messages.", search: "Search files", load: "Load file", download: "Download file", loading: "Loading…", error: "Saved file unavailable, expired or unsupported", ready: "Ready to download" },
  ar: { title: "ملفات المحادثة", help: "حتى 100 ملف مدعوم من نتائج الأدوات الظاهرة والمحمّلة حاليًا. اختر ملفًا لتحميل بياناته المحفوظة. لا تُفتح الروابط الخارجية أو المعاينات التنفيذية.", empty: "لا توجد ملفات مدعومة في الرسائل المحمّلة.", search: "البحث في الملفات", load: "تحميل الملف", download: "تنزيل الملف", loading: "جارٍ التحميل…", error: "الملف غير متاح أو انتهت صلاحيته أو غير مدعوم", ready: "جاهز للتنزيل" },
}

export function OpenChatOutputLibrary(props: { files: OutputFile[]; load: (file: OutputFile, signal: AbortSignal) => Promise<string | undefined>; loadBlob: (id: string, signal: AbortSignal) => Promise<Uint8Array> }) {
  const language = useLanguage()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const [query, setQuery] = createSignal("")
  const [selected, setSelected] = createSignal<OutputFile>()
  const [url, setUrl] = createSignal<string>()
  const [status, setStatus] = createSignal<"idle" | "loading" | "ready" | "error">("idle")
  let controller: AbortController | undefined
  let owned: string | undefined
  function release() { if (owned) URL.revokeObjectURL(owned); owned = undefined }
  onCleanup(() => { controller?.abort(); release() })
  async function open(file: OutputFile) {
    controller?.abort()
    release()
    const next = new AbortController()
    controller = next
    setSelected(file)
    setUrl(undefined)
    setStatus("loading")
    try {
      let loaded: string | undefined
      if (file.blobID) {
        const bytes = await props.loadBlob(file.blobID, next.signal)
        if (next.signal.aborted) return
        if (bytes.byteLength !== file.bytes || bytes.byteLength > 10 * 1024 * 1024) throw new Error("Unexpected download size")
        owned = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" }))
        loaded = owned
      } else loaded = await props.load(file, next.signal)
      if (next.signal.aborted) return
      if (!loaded?.startsWith("blob:")) { setStatus("error"); return }
      setUrl(loaded)
      setStatus("ready")
    } catch {
      if (!next.signal.aborted) setStatus("error")
    }
  }
  const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs hover:bg-v2-overlay-simple-overlay-hover"
  return (
    <Dialog size="large" fit>
      <DialogHeader closeLabel={language.t("common.close")}><DialogTitle>{copy().title}</DialogTitle></DialogHeader>
      <DialogBody class="flex min-h-0 flex-col gap-3 p-4">
        <p class="text-xs leading-5 text-v2-text-text-muted">{copy().help}</p>
        <input class="rounded-lg border border-v2-border-border-muted bg-transparent p-2 text-sm" aria-label={copy().search} placeholder={copy().search} value={query()} onInput={(event) => setQuery(event.currentTarget.value)} />
        <div class="max-h-64 overflow-auto flex flex-col gap-2">
          <For each={props.files.filter((file) => file.name.toLowerCase().includes(query().trim().toLowerCase()))} fallback={<p class="text-sm">{copy().empty}</p>}>{(file) => (
            <div class="flex items-center justify-between gap-2 rounded-lg border border-v2-border-border-muted p-2">
              <div class="min-w-0"><p class="break-all text-sm" dir="auto">{file.name}</p><p class="text-xs text-v2-text-text-muted">{file.mime}</p></div>
              <button type="button" class={button} aria-label={copy().load + ": " + file.name} onClick={() => void open(file)}>{copy().load}</button>
            </div>
          )}</For>
        </div>
        <Show when={status() === "loading"}><p role="status">{copy().loading}</p></Show>
        <Show when={status() === "error"}><p role="alert">{copy().error}</p></Show>
        <Show when={url()}>{(source) => (
          <section class="flex flex-col gap-2" aria-label={selected()?.name}>
            <p role="status" class="text-xs">{copy().ready}</p>
            <Show when={selected()?.preview === "image"}><img class="max-h-64 max-w-full object-contain" src={source()} alt={selected()?.name} /></Show>
            <Show when={selected()?.preview === "audio"}><audio controls preload="metadata" src={source()} /></Show>
            <Show when={selected()?.preview === "video"}><video controls preload="metadata" class="max-h-64" src={source()} /></Show>
            <a class={button} href={source()} download={selected()?.name}>{copy().download}</a>
          </section>
        )}</Show>
      </DialogBody>
    </Dialog>
  )
}
