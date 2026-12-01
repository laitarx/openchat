import { createSignal } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { writeClipboard } from "@opencode/session-ui/copy"
import { MAX_DRAFT, writingFilename, type WritingData } from "./writing-data"

const labels = {
  en: { editor: "Editable draft", copy: "Copy draft", save: "Save draft", reset: "Reset draft", edited: "Edited locally", original: "Original draft", copied: "Copied", saved: "Saved", download: "Download requested", failed: "Could not complete action", warning: "Edits are temporary in this card. Copy or save before leaving the conversation. Changes are not sent to the model." },
  ar: { editor: "مسودة قابلة للتحرير", copy: "نسخ المسودة", save: "حفظ المسودة", reset: "إعادة المسودة الأصلية", edited: "معدلة محليًا", original: "المسودة الأصلية", copied: "تم النسخ", saved: "تم الحفظ", download: "طُلب تنزيل الملف", failed: "تعذر إكمال العملية", warning: "التعديلات مؤقتة في هذه البطاقة. انسخها أو احفظها قبل مغادرة المحادثة. لا تُرسل التعديلات إلى النموذج." },
}

export function OpenChatWriting(props: { writing: WritingData }) {
  const language = useLanguage()
  const platform = usePlatform()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const [text, setText] = createSignal(props.writing.text)
  const [status, setStatus] = createSignal<"copied" | "saved" | "download" | "failed">()
  const [busy, setBusy] = createSignal(false)
  const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs hover:bg-v2-overlay-simple-overlay-hover disabled:opacity-50 focus-visible:-outline-offset-2"

  async function perform(action: "copy" | "save") {
    if (busy()) return
    setBusy(true)
    setStatus(undefined)
    const snapshot = text()
    try {
      if (action === "copy") {
        const ok = platform.writeClipboardText ? await platform.writeClipboardText(snapshot).then(() => true) : await writeClipboard(snapshot)
        setStatus(ok ? "copied" : "failed")
      } else {
        const filename = writingFilename(props.writing.format)
        if (platform.saveFile) {
          if (await platform.saveFile({ defaultPath: filename }, snapshot)) setStatus("saved")
        } else {
          const url = URL.createObjectURL(new Blob([snapshot], { type: "text/plain;charset=utf-8" }))
          try {
            const link = document.createElement("a")
            link.href = url
            link.download = filename
            document.body.appendChild(link)
            link.click()
            link.remove()
            setStatus("download")
          } finally {
            URL.revokeObjectURL(url)
          }
        }
      }
    } catch {
      setStatus("failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label={props.writing.title} class="flex min-w-0 flex-col gap-3 rounded-xl border border-v2-border-border-muted p-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-medium break-words">{props.writing.title}</h3>
        <span class="text-xs text-v2-text-text-muted">{text() === props.writing.text ? copy().original : copy().edited}</span>
      </div>
      <label class="flex flex-col gap-2">
        <span class="text-xs">{copy().editor}</span>
        <textarea
          dir="auto"
          class="w-full min-h-48 resize-y rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-3 text-sm leading-6"
          maxLength={MAX_DRAFT}
          value={text()}
          onInput={(event) => { setText(event.currentTarget.value); setStatus(undefined) }}
        />
      </label>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class={button} disabled={busy()} onClick={() => void perform("copy")}>{copy().copy}</button>
        <button type="button" class={button} disabled={busy()} onClick={() => void perform("save")}>{copy().save}</button>
        <button type="button" class={button} disabled={busy() || text() === props.writing.text} onClick={() => { setText(props.writing.text); setStatus(undefined) }}>{copy().reset}</button>
        <span class="text-xs text-v2-text-text-muted">{text().length}/{MAX_DRAFT}</span>
      </div>
      <p role="status" class="text-xs text-v2-text-text-muted">{status() ? copy()[status()!] : ""}</p>
      <p class="text-xs leading-5 text-v2-text-text-muted">{copy().warning}</p>
    </section>
  )
}
