import { createMemo, createSignal, For, Show } from "solid-js"
import { Schema } from "effect"
import { Persistence } from "@/runtime/persistence/schema"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useServerSDK } from "@/runtime/server/client"
import { writeClipboard } from "@opencode/session-ui/copy"
import { MAX_SKILL_INSTRUCTIONS, skillManifest, parseSkillManifest, type SkillDraft } from "./skill-author-data"

const Draft = Persistence.struct({ name: Schema.String, description: Schema.String, instructions: Schema.String })
const labels = {
  en: { title: "Create an agent skill", help: "Create an instruction-only SKILL.md for OpenCode. This editor can save a reviewed skill to the server, but never executes it. Automatic invocation is disabled in the exported manifest; review permissions before installing in a trusted skill directory.", name: "Skill identifier", description: "When to use it", instructions: "Skill instructions", preview: "Manifest preview", invalid: "Use a lowercase hyphenated identifier, a one-line description, and nonempty instructions.", copy: "Copy SKILL.md", save: "Save SKILL.md", copied: "Copied", saved: "Saved", download: "Download requested", failed: "Could not complete action", location: "Suggested folder name", clear: "Clear draft", loading: "Loading draft…" },
  ar: { title: "إنشاء مهارة للوكيل", help: "أنشئ ملف SKILL.md للتعليمات فقط، متوافقًا مع OpenCode. يمكن للمحرر تثبيت مهارة بعد مراجعتها، ولا يشغلها تلقائيًا. الاستدعاء التلقائي معطّل في الملف؛ راجع الصلاحيات قبل التثبيت في مجلد مهارات موثوق.", name: "معرّف المهارة", description: "متى تُستخدم", instructions: "تعليمات المهارة", preview: "معاينة الملف", invalid: "استخدم اسمًا إنجليزيًا صغيرًا مفصولًا بشرطات ووصفًا بسطر واحد وتعليمات غير فارغة.", copy: "نسخ SKILL.md", save: "حفظ SKILL.md", copied: "تم النسخ", saved: "تم الحفظ", download: "طُلب التنزيل", failed: "تعذر إكمال العملية", location: "اسم المجلد المقترح", clear: "مسح المسودة", loading: "جارٍ تحميل المسودة…" },
}
const field = "w-full rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"
const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"

export function OpenChatSkillAuthor(props: { directory?: () => string | undefined }) {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const [draft, setDraft, , ready] = persisted(Persist.serverGlobal(sdk.scope, "openchat.skill-draft.v1"), Draft, { name: "", description: "", instructions: "" })
  const manifest = createMemo(() => skillManifest(draft))
  const [status, setStatus] = createSignal<"copied" | "saved" | "download" | "failed">()
  const [busy, setBusy] = createSignal(false)
  const [clear, setClear] = createSignal(false)
  const [installReview, setInstallReview] = createSignal<{ name: string; description: string; instructions: string }>()
  const [installed, setInstalled] = createSignal<{ id: string; name: string; description?: string; content: string; autoinvoke?: boolean }[]>([])
  const [removeReview, setRemoveReview] = createSignal<SkillDraft>()
  const [importText, setImportText] = createSignal("")
  const [skillQuery, setSkillQuery] = createSignal("")
  async function importFile(file: File | undefined) {
    if (!file || busy()) return
    setBusy(true)
    try {
      if (file.size > 72000) throw Error("Oversized skill")
      const content = await file.text()
      if (!parseSkillManifest(content)) throw Error("Unsupported manifest")
      setImportText(content)
      setSkillStatus(ar() ? "تم تحميل الملف للمراجعة فقط" : "File loaded for review only")
    } catch { setSkillStatus(ar() ? "ملف غير مدعوم" : "Unsupported skill file") }
    finally { setBusy(false) }
  }
  function importManifest() {
    const value = parseSkillManifest(importText())
    if (!value) { setSkillStatus(ar() ? "صيغة غير مدعومة؛ استخدم ملفًا تعليماتيًا صادرًا من المحرر" : "Unsupported format; use an instruction-only manifest exported by this editor"); return }
    setDraft(value); setImportText(""); setInstallReview(undefined); setRemoveReview(undefined)
    setSkillStatus(ar() ? "استُوردت المسودة فقط؛ راجعها قبل التثبيت" : "Draft imported only; review before installation")
  }
  async function removeSkill() {
    const value = removeReview(), expected = value && skillManifest(value)
    if (!value || !expected || busy()) return
    setBusy(true); setRemoveReview(undefined)
    try {
      await sdk.api.experimental.config.update({ openchat_skill_remove: { name: value.name, manifest: expected } })
      setInstalled([])
      setSkillStatus(ar() ? "حُذف الملف المطابق؛ حدّث قائمة المهارات" : "Matching file removed; refresh discovered skills")
    } catch { setSkillStatus(ar() ? "رفض الحذف؛ الملف ليس تسجيلًا عامًا مطابقًا أو يحتوي ملفات أخرى" : "Removal refused; not a matching global registration or contains other files") }
    finally { setBusy(false) }
  }
  const [skillStatus, setSkillStatus] = createSignal("")
  const ar = () => language.locale() === "ar"
  async function listSkills() {
    if (busy()) return
    setBusy(true)
    try {
      const directory = props.directory?.()
      const result = await sdk.api.skill.list(directory ? { location: { directory } } : undefined)
      if (directory !== props.directory?.()) return
      setInstalled(result.data.map(s => ({ id: s.id, name: s.name, description: s.description, content: s.content, autoinvoke: s.autoinvoke })))
      setSkillStatus(ar() ? "تم تحديث قائمة المهارات" : "Skill list refreshed")
    } catch { setSkillStatus(ar() ? "تعذر قراءة المهارات" : "Could not load skills") }
    finally { setBusy(false) }
  }
  async function installSkill() {
    const value = installReview()
    if (!value || busy()) return
    setBusy(true)
    try {
      await sdk.api.experimental.config.update({ openchat_skill_install: value })
      setInstallReview(undefined)
      setSkillStatus(ar() ? "حُفظت المهارة على الخادم؛ حدّث قائمة المهارات للتحقق من اكتشافها" : "Skill saved on server; refresh the skill list to confirm discovery")
    } catch { setSkillStatus(ar() ? "رفض التثبيت؛ قد يكون الاسم موجودًا" : "Installation refused; the name may already exist") }
    finally { setBusy(false) }
  }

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
          <label class="flex flex-col gap-1 text-xs">{copy().name}<input class={field} dir="ltr" maxLength={64} placeholder="research-notes" value={draft.name} onInput={(event) => { setDraft("name", event.currentTarget.value); setStatus(undefined); setInstallReview(undefined); setRemoveReview(undefined) }} /></label>
          <label class="flex flex-col gap-1 text-xs">{copy().description}<input class={field} dir="auto" maxLength={500} value={draft.description} onInput={(event) => { setDraft("description", event.currentTarget.value); setStatus(undefined); setInstallReview(undefined); setRemoveReview(undefined) }} /></label>
          <label class="flex flex-col gap-1 text-xs">{copy().instructions}<textarea class={field + " min-h-32 resize-y"} dir="auto" maxLength={MAX_SKILL_INSTRUCTIONS} value={draft.instructions} onInput={(event) => { setDraft("instructions", event.currentTarget.value); setStatus(undefined); setInstallReview(undefined); setRemoveReview(undefined) }} /></label>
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
          <button type="button" class={button} disabled={!manifest() || busy()} onClick={() => setInstallReview({ name: draft.name, description: draft.description, instructions: draft.instructions })}>{ar() ? "مراجعة التثبيت على الخادم" : "Review server installation"}</button>
          <Show when={installReview()}>{value => <section class="flex flex-col gap-2 rounded-lg border border-v2-border-border-muted p-2">
            <p class="text-xs">{ar() ? "تثبيت عام لكل مشاريع هذا الخادم، دون استبدال مهارة موجودة أو تشغيلها." : "Global installation for all projects on this server; no overwrite or automatic invocation."}</p>
            <pre class="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{skillManifest(value())}</pre>
            <div class="flex gap-2"><button type="button" class={button} disabled={busy()} onClick={() => void installSkill()}>{ar() ? "تأكيد التثبيت" : "Confirm installation"}</button><button type="button" class={button} disabled={busy()} onClick={() => setInstallReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div>
          </section>}</Show>
          <button type="button" class={button} disabled={busy()} onClick={() => void listSkills()}>{ar() ? "المهارات المكتشفة" : "List discovered skills"}</button>
          <details class="rounded-lg border border-v2-border-border-muted p-2"><summary class="cursor-pointer text-xs">{ar() ? "استيراد SKILL.md" : "Import SKILL.md"}</summary>
            <input type="file" class={field} accept=".md,text/markdown,text/plain" disabled={busy()} onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void importFile(file) }} />
            <textarea class={field} rows={4} maxLength={18000} value={importText()} onInput={e => setImportText(e.currentTarget.value)} />
            <button type="button" class={button} disabled={busy()} onClick={importManifest}>{ar() ? "استيراد للمراجعة" : "Import for review"}</button>
          </details>
          <input class={field} value={skillQuery()} onInput={e => setSkillQuery(e.currentTarget.value)} placeholder={ar() ? "البحث في المهارات" : "Search installed skills"} />
          <For each={installed().filter(skill => (skill.name + " " + (skill.description ?? "")).toLowerCase().includes(skillQuery().trim().toLowerCase()))}>{skill => <div class="text-xs rounded-lg border border-v2-border-border-muted p-2"><bdi>{skill.name}</bdi><p>{skill.description}</p>
            <details><summary class="cursor-pointer">{ar() ? "عرض التعليمات" : "View instructions"}</summary><pre class="max-h-48 overflow-auto whitespace-pre-wrap">{skill.content}</pre></details>
            <Show when={skill.autoinvoke === false && skillManifest({ name: skill.id, description: skill.description ?? "", instructions: skill.content }) && skill.id === skill.name}>
              <div class="flex gap-2"><button type="button" class={button} disabled={busy()} onClick={() => { setDraft({ name: skill.id, description: skill.description ?? "", instructions: skill.content }); setInstallReview(undefined) }}>{ar() ? "نسخ إلى المسودة" : "Copy to draft"}</button>
              <button type="button" class={button} disabled={busy()} onClick={() => setRemoveReview({ name: skill.id, description: skill.description ?? "", instructions: skill.content })}>{ar() ? "مراجعة الحذف" : "Review removal"}</button></div>
            </Show></div>}</For>
          <Show when={removeReview()}>{r => <div class="flex flex-col gap-2 text-xs"><p>{ar() ? "حذف المهارة العامة المطابقة فقط، دون حذف مهارات ذات ملفات إضافية:" : "Remove only the matching global instruction-only skill:"} <bdi>{r().name}</bdi></p><button type="button" class={button} disabled={busy()} onClick={() => void removeSkill()}>{ar() ? "تأكيد الحذف" : "Confirm removal"}</button><button type="button" class={button} onClick={() => setRemoveReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div>}</Show>
          <p role="status" class="text-xs">{skillStatus()}</p>
          <Show when={clear()}><div class="flex gap-2"><button type="button" class={button} onClick={() => { setDraft({ name: "", description: "", instructions: "" }); setClear(false); setStatus(undefined) }}>{copy().clear}</button><button type="button" class={button} onClick={() => setClear(false)}>{language.locale() === "ar" ? "إلغاء" : "Cancel"}</button></div></Show>
          <p role="status" class="text-xs">{status() ? copy()[status()!] : ""}</p>
        </section>
      </Show>
    </details>
  )
}
