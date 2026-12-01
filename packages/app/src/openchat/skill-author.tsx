import { createMemo, createSignal, Show } from "solid-js"
import { Schema } from "effect"
import { Persistence } from "@/runtime/persistence/schema"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useServerSDK } from "@/runtime/server/client"
import { writeClipboard } from "@opencode/session-ui/copy"
import { MAX_SKILL_INSTRUCTIONS, skillManifest } from "./skill-author-data"

const Draft = Persistence.struct({ name: Schema.String, description: Schema.String, instructions: Schema.String })
const labels = {
  en: { title: "Create an agent skill", help: "Create an instruction-only SKILL.md for OpenCode. This editor never installs or executes a skill. Automatic invocation is disabled in the exported manifest; review permissions before installing in a trusted skill directory.", name: "Skill identifier", description: "When to use it", instructions: "Skill instructions", preview: "Manifest preview", invalid: "Use a lowercase hyphenated identifier, a one-line description, and nonempty instructions.", copy: "Copy SKILL.md", save: "Save SKILL.md", copied: "Copied", saved: "Saved", download: "Download requested", failed: "Could not complete action", location: "Suggested folder name", clear: "Clear draft", loading: "Loading draft…" },
  ar: { title: "إنشاء مهارة للوكيل", help: "أنشئ ملف SKILL.md للتعليمات فقط، متوافقًا مع OpenCode. لا يثبت هذا المحرر المهارة أو يشغلها. الاستدعاء التلقائي معطّل في الملف؛ راجع الصلاحيات قبل التثبيت في مجلد مهارات موثوق.", name: "معرّف المهارة", description: "متى تُستخدم", instructions: "تعليمات المهارة", preview: "معاينة الملف", invalid: "استخدم اسمًا إنجليزيًا صغيرًا مفصولًا بشرطات ووصفًا بسطر واحد وتعليمات غير فارغة.", copy: "نسخ SKILL.md", save: "حفظ SKILL.md", copied: "تم النسخ", saved: "تم الحفظ", download: "طُلب التنزيل", failed: "تعذر إكمال العملية", location: "اسم المجلد المقترح", clear: "مسح المسودة", loading: "جارٍ تحميل المسودة…" },
}
const field = "w-full rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"
const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"

export function OpenChatSkillAuthor() {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const [draft, setDraft, , ready] = persisted(Persist.serverGlobal(sdk.scope, "openchat.skill-draft.v1"), Draft, { name: "", description: "", instructions: "" })
  const manifest = createMemo(() => skillManifest(draft))
  const [status, setStatus] = createSignal<"copied" | "saved" | "download" | "failed">()
  const [busy, setBusy] = createSignal(false)
  const [clear, setClear] = createSignal(false)

  async function exportFile(action: "copy" | "save") {
    const value = manifest()
    if (!value || busy()) return
    setBusy(true)
    setStatus(undefined)
    try {
      if (action === "copy") {
        const ok = platform.writeClipboardText ? await platform.writeClipboardText(value).then(() => true) : await writeClipboard(value)
        setStatus(ok ? "copied" : "failed")
      } else if (platform.saveFile) {
        if (await platform.saveFile({ defaultPath: "SKILL.md" }, value)) setStatus("saved")
      } else {
        const url = URL.createObjectURL(new Blob([value], { type: "text/markdown;charset=utf-8" }))
        try {
          const link = document.createElement("a")
          link.href = url
          link.download = "SKILL.md"
          document.body.appendChild(link)
          link.click()
          link.remove()
          setStatus("download")
        } finally { URL.revokeObjectURL(url) }
      }
    } catch { setStatus("failed") }
    finally { setBusy(false) }
  }

  return (
    <details data-slot="openchat-skill-author" class="rounded-lg border border-v2-border-border-muted p-3">
      <summary class="cursor-pointer text-sm font-medium">{copy().title}</summary>
      <Show when={ready()} fallback={<p role="status">{copy().loading}</p>}>
        <section aria-label={copy().title} class="mt-2 flex flex-col gap-2">
          <p class="text-xs text-v2-text-text-muted">{copy().help}</p>
          <label class="flex flex-col gap-1 text-xs">{copy().name}<input class={field} dir="ltr" maxLength={64} placeholder="research-notes" value={draft.name} onInput={(event) => { setDraft("name", event.currentTarget.value); setStatus(undefined) }} /></label>
          <label class="flex flex-col gap-1 text-xs">{copy().description}<input class={field} dir="auto" maxLength={500} value={draft.description} onInput={(event) => { setDraft("description", event.currentTarget.value); setStatus(undefined) }} /></label>
          <label class="flex flex-col gap-1 text-xs">{copy().instructions}<textarea class={field + " min-h-32 resize-y"} dir="auto" maxLength={MAX_SKILL_INSTRUCTIONS} value={draft.instructions} onInput={(event) => { setDraft("instructions", event.currentTarget.value); setStatus(undefined) }} /></label>
          <Show when={manifest()} fallback={<p class="text-xs">{copy().invalid}</p>}>{(value) => (
            <div class="flex flex-col gap-1">
              <p class="text-xs">{copy().location}: <bdi>{draft.name.trim()}/SKILL.md</bdi></p>
              <details class="rounded-lg border border-v2-border-border-muted p-2"><summary class="cursor-pointer text-xs">{copy().preview}</summary><pre class="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs" dir="auto">{value()}</pre></details>
            </div>
          )}</Show>
          <div class="flex flex-wrap gap-2">
            <button type="button" class={button} disabled={!manifest() || busy()} onClick={() => void exportFile("copy")}>{copy().copy}</button>
            <button type="button" class={button} disabled={!manifest() || busy()} onClick={() => void exportFile("save")}>{copy().save}</button>
            <button type="button" class={button} disabled={busy() || (!draft.name && !draft.description && !draft.instructions)} onClick={() => setClear(true)}>{copy().clear}</button>
          </div>
          <Show when={clear()}><div class="flex gap-2"><button type="button" class={button} onClick={() => { setDraft({ name: "", description: "", instructions: "" }); setClear(false); setStatus(undefined) }}>{copy().clear}</button><button type="button" class={button} onClick={() => setClear(false)}>{language.locale() === "ar" ? "إلغاء" : "Cancel"}</button></div></Show>
          <p role="status" class="text-xs">{status() ? copy()[status()!] : ""}</p>
        </section>
      </Show>
    </details>
  )
}
