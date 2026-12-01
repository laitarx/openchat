import { createEffect, createSignal, For, Show } from "solid-js"
import { useServerSDK } from "@/runtime/server/client"
import { useLanguage } from "@/runtime/i18n/language"
import { OpenChatOfficeGrid, parseGrid, writeGrid } from "./office-grid"
import { OpenChatDesignStudio } from "./design-studio"
import { OpenChatSitePreview } from "./site-preview"
import { OpenChatFlashcards } from "./flashcards"
import { OpenChatDashboard } from "./dashboard"
import { decodeArtifactPackage, encodeArtifactPackage, MAX_ARTIFACT_PACKAGE, validArtifactPath } from "./artifact-package"

const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"
const field = "w-full rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"
type Item = { id: string; title: string; provider: string; entry: string; time: { updated: number } }
type Draft = { title: string; entry: string; files: Record<string, string>; id?: string; updated?: number }
const initial = (): Draft => ({ title: "", entry: "README.md", files: { "README.md": "" } })
const templates = {
  dashboard: { entry: "dashboard.json", text: JSON.stringify({ format: "openchat-dashboard-v1", charts: [] }, null, 2) },
  study: { entry: "flashcards.json", text: JSON.stringify({ format: "openchat-flashcards-v1", cards: [] }, null, 2) },
  document: { entry: "document.md", text: "# Title\n\nWrite the document here.\n" },
  sheet: { entry: "sheet.csv", text: "Item,Amount\nExample,0\n" },
  slides: { entry: "slides.md", text: "# Slide 1\n\n---\n\n# Slide 2\n" },
  design: { entry: "design.svg", text: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><rect width="800" height="450" fill="#EDE6FF"/><text x="40" y="100" font-size="48" fill="#4B1D99">Design</text></svg>' },
  site: { entry: "index.html", text: "<!doctype html>\n<html><body><h1>My site</h1></body></html>" },
}
export function OpenChatArtifactStudio(props: { directory: () => string | undefined }) {
  const sdk = useServerSDK()
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const [items, setItems] = createSignal<Item[]>([])
  const [draft, setDraft] = createSignal<Draft>(initial())
  const [file, setFile] = createSignal("README.md")
  const [newFile, setNewFile] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [status, setStatus] = createSignal("")
  const [confirm, setConfirm] = createSignal<"save" | "delete" | "reset" | "revision" | "copy">()
  const [search, setSearch] = createSignal("")
  const [showRevisions, setShowRevisions] = createSignal(false)
  const [revisionReview, setRevisionReview] = createSignal<{ id: string; title: string; entry: string; files: Record<string, string>; base: Draft }>()
  const revisions = () => {
    const id = draft().id
    return id ? items().filter(item => item.title.startsWith("Revision · " + id + " · ")) : []
  }
  const [removeFile, setRemoveFile] = createSignal<string>()
  const [dirty, setDirty] = createSignal(false)
  const [importReview, setImportReview] = createSignal<ReturnType<typeof decodeArtifactPackage>>()
  const [enableReview, setEnableReview] = createSignal(false)
  async function enableArtifacts() {
    if (!enableReview() || busy()) return
    setBusy(true); setEnableReview(false)
    try {
      await sdk.api.experimental.config.update({ openchat_artifacts: true })
      setStatus(ar() ? "حُفظ تفعيل Artifacts؛ حدّث المكتبة بعد تطبيق إعداد الخادم" : "Artifacts setting saved; refresh the library after configuration reload")
    } catch { setStatus(ar() ? "تعذر تفعيل Artifacts" : "Could not enable artifacts") }
    finally { setBusy(false) }
  }
  createEffect(() => { props.directory(); setItems([]); setDraft(initial()); setFile("README.md"); setDirty(false); setConfirm(undefined); setRemoveFile(undefined); setImportReview(undefined); setRevisionReview(undefined) })
  async function refresh() {
    const directory = props.directory()
    if (!directory || busy()) return
    setBusy(true)
    try {
      const result = await sdk.api.experimental.artifacts.list({ location: { directory }, provider: "local" })
      if (props.directory() === directory) setItems(result.data)
      setStatus(ar() ? "تم تحديث المكتبة" : "Library refreshed")
    } catch { setStatus(ar() ? "المكتبة غير متاحة؛ تحقق من ميزة Artifacts على الخادم" : "Library unavailable; check the server artifacts feature") }
    finally { setBusy(false) }
  }
  async function load(item: Item) {
    const directory = props.directory()
    if (!directory || dirty() || busy()) return
    setBusy(true)
    try {
      const result = await sdk.api.experimental.artifacts.get({ artifactID: item.id, location: { directory } })
      if (directory !== props.directory() || result.data.info.provider !== "local") return
      const value = result.data
      setDraft({ id: value.info.id, title: value.info.title, entry: value.info.entry, files: value.files, updated: value.info.time.updated })
      setFile(value.info.entry); setDirty(false); setConfirm(undefined); setRevisionReview(undefined)
    } catch { setStatus(ar() ? "تعذر فتح الملف" : "Could not open artifact") }
    finally { setBusy(false) }
  }
  async function reviewRevision(id: string) {
    const directory = props.directory()
    const base = draft()
    const revision = revisions().find(item => item.id === id)
    if (!directory || !base.id || !revision || dirty() || busy()) return
    setBusy(true)
    setRevisionReview(undefined)
    try {
      const { data: value } = await sdk.api.experimental.artifacts.get({ artifactID: revision.id, location: { directory } })
      if (directory !== props.directory() || draft() !== base) return
      if (value.info.provider !== "local" || !value.info.title.startsWith("Revision · " + base.id + " · ") ||
        !Object.hasOwn(value.files, value.info.entry)) throw Error("Invalid revision")
      setRevisionReview({ id: revision.id, title: value.info.title, entry: value.info.entry, files: value.files, base })
    } catch {
      if (directory === props.directory()) setStatus(ar() ? "تعذّر تحميل الإصدار" : "Could not load revision")
    } finally { setBusy(false) }
  }
  function applyRevision() {
    const revision = revisionReview()
    if (!revision || revision.base !== draft() || dirty() || busy()) return
    setDraft({ ...revision.base, entry: revision.entry, files: revision.files })
    setFile(revision.entry)
    setDirty(true)
    setConfirm(undefined)
    setRevisionReview(undefined)
    setStatus(ar() ? "استُعيد الإصدار في المسودة. احفظ لاعتماد التغيير." : "Revision restored to the draft. Save to apply it.")
  }
  async function commit() {
    const directory = props.directory(), value = draft(), action = confirm()
    if (!directory || busy() || !action) return
    setConfirm(undefined)
    if (action === "reset") { setRevisionReview(undefined); setDraft(initial()); setFile("README.md"); setDirty(false); return }
    setBusy(true)
    try {
      if (value.id && action !== "copy" && action !== "revision") {
        const latest = await sdk.api.experimental.artifacts.get({ artifactID: value.id, location: { directory } })
        if (latest.data.info.provider !== "local" || latest.data.info.time.updated !== value.updated || directory !== props.directory()) throw Error("Changed")
      }
      if (action === "revision" || action === "copy") {
        if (!value.title.trim() || !Object.hasOwn(value.files, value.entry) || directory !== props.directory()) throw Error("Invalid draft")
        const title = action === "revision" ? "Revision · " + (value.id ?? "draft") + " · " + new Date().toISOString() + " · " + value.title : "Copy · " + value.title
        const result = await sdk.api.experimental.artifacts.create({ location: { directory }, provider: "local", title: title.slice(0, 240), entry: value.entry, files: value.files })
        if (directory === props.directory() && action === "copy") { setDraft({ ...value, title: result.data.title, id: result.data.id, updated: result.data.time.updated }); setDirty(false) }
      } else if (action === "delete" && value.id) {
        if (directory !== props.directory()) throw Error("Workspace changed")
        await sdk.api.experimental.artifacts.delete({ artifactID: value.id, location: { directory } })
        if (directory === props.directory()) { setDraft(initial()); setFile("README.md"); setDirty(false) }
      } else if (action === "save" && value.title.trim() && Object.hasOwn(value.files, value.entry)) {
        if (directory !== props.directory()) throw Error("Workspace changed")
        const input = { location: { directory }, title: value.title.trim(), entry: value.entry, files: value.files }
        const result = value.id ? await sdk.api.experimental.artifacts.update({ ...input, artifactID: value.id }) : await sdk.api.experimental.artifacts.create({ ...input, provider: "local" })
        if (directory === props.directory()) { setDraft({ ...value, id: result.data.id, updated: result.data.time.updated }); setDirty(false) }
      }
      setStatus(ar() ? "تم تنفيذ تغيير المكتبة" : "Library change completed")
    } catch { setStatus(ar() ? "تعذر التغيير؛ ربما تغير الملف أو تعطلت الميزة" : "Change failed; artifact may have changed or feature is unavailable") }
    finally { setBusy(false); void refresh() }
  }
  function template(kind: keyof typeof templates) {
    if (dirty() || busy()) return
    const t = templates[kind]
    setDraft({ title: kind, entry: t.entry, files: { [t.entry]: t.text } }); setFile(t.entry); setDirty(true)
  }
  function addFile() {
    const name = newFile().trim()
    if (busy() || !validArtifactPath(name) || Object.hasOwn(draft().files, name) || Object.keys(draft().files).length >= 30) return
    setDraft(v => ({ ...v, files: { ...v.files, [name]: "" } })); setNewFile(""); setFile(name); setDirty(true)
  }
  async function addTextFile(selected: File | undefined) {
    if (!selected || busy() || !validArtifactPath(selected.name) || Object.hasOwn(draft().files, selected.name) || Object.keys(draft().files).length >= 30) return
    const directory = props.directory(), snapshot = draft()
    setBusy(true)
    try {
      if (selected.size > 800000) throw Error("Oversized file")
      const content = new TextDecoder("utf-8", {fatal:true}).decode(await selected.arrayBuffer())
      if (content.length > 200000 || content.includes("\u0000")) throw Error("Not supported text")
      if (directory !== props.directory() || draft() !== snapshot) return
      setDraft({...snapshot,files:{...snapshot.files,[selected.name]:content}}); setFile(selected.name); setDirty(true)
    } catch { setStatus(ar() ? "الملف ليس نص UTF-8 صالحًا أو يتجاوز الحد" : "Invalid UTF-8 text or oversized file") }
    finally { setBusy(false) }
  }
  function downloadText(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }))
    try { const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove() }
    finally { URL.revokeObjectURL(url) }
  }
  function downloadPackage() {
    const content = encodeArtifactPackage(draft())
    if (!content) { setStatus(ar() ? "الحزمة غير صالحة أو تتجاوز الحد" : "Invalid or oversized package"); return }
    downloadText("openchat-artifact.json", content, "application/json")
  }
  async function importPackage(selected: File | undefined) {
    if (!selected || busy() || dirty()) return
    const directory = props.directory()
    setBusy(true); setImportReview(undefined)
    try {
      if (selected.size > MAX_ARTIFACT_PACKAGE) throw Error("Package too large")
      const value = decodeArtifactPackage(await selected.text())
      if (!value) throw Error("Invalid package")
      if (directory === props.directory() && !dirty()) setImportReview(value)
    } catch { setStatus(ar() ? "تعذر استيراد الحزمة" : "Invalid or oversized artifact package") }
    finally { setBusy(false) }
  }
  function updateContent(text: string) {
    const name = file()
    if (busy() || text.length > 200000 || !Object.hasOwn(draft().files, name)) return
    setDraft(value => ({ ...value, files: { ...value.files, [name]: text } }))
    setDirty(true)
  }
  function download() {
    const name = file().split("/").at(-1) ?? "artifact.txt"
    const content = draft().files[file()] ?? ""
    if (name.toLowerCase().endsWith(".csv")) {
      const data = parseGrid(content)
      if (data) downloadText(name, writeGrid(data), "text/csv;charset=utf-8")
      else downloadText(name + ".txt", content, "text/plain;charset=utf-8")
      return
    }
    downloadText(name, content, "application/octet-stream")
  }
  return <details class="rounded-lg border border-v2-border-border-muted p-3">
    <summary class="cursor-pointer text-sm font-medium">Artifacts · Design · Office</summary>
    <div class="mt-2 flex flex-col gap-2">
      <p class="text-xs">{ar() ? "مكتبة ملفات نصية محلية على الخادم، مع قوالب مستندات وجداول وعروض وتصميم SVG ومواقع. تدعم معاينة الصفحات HTML وCSS المحليين." : "Local server text-artifact library with document, CSV, slide, SVG and site templates. Page previews support local HTML and CSS."}</p>
      <div class="flex flex-wrap gap-2"><button class={button} type="button" disabled={busy()} onClick={() => setEnableReview(true)}>{ar() ? "تفعيل مكتبة Artifacts على الخادم" : "Enable server artifact library"}</button><Show when={enableReview()}><p class="text-xs">{ar() ? "سيُحفظ الإعداد لجميع مشاريع هذا الخادم. سيظل اختيار المزود والصلاحيات تحت تحكم المحرك." : "This setting applies to all server projects. Provider choice and permissions remain controlled by the engine."}</p><button class={button} type="button" disabled={busy()} onClick={() => void enableArtifacts()}>{ar() ? "تأكيد التفعيل" : "Confirm enable"}</button><button class={button} type="button" onClick={() => setEnableReview(false)}>{ar() ? "إلغاء" : "Cancel"}</button></Show></div>
      <div class="flex flex-wrap gap-2"><button class={button} type="button" disabled={busy()} onClick={() => void refresh()}>{ar() ? "تحميل المكتبة" : "Load library"}</button><For each={Object.keys(templates) as (keyof typeof templates)[]}>{kind => <button class={button} type="button" disabled={busy() || dirty()} onClick={() => template(kind)}>{kind}</button>}</For></div>
      <div class="flex flex-col gap-2 rounded-lg border border-v2-border-border-muted p-2">
        <button type="button" class={button} disabled={busy() || !draft().title.trim()} onClick={downloadPackage}>{ar() ? "تنزيل المشروع بكل ملفاته" : "Download complete project package"}</button>
        <label class="text-xs">{ar() ? "استيراد حزمة مشروع (JSON)" : "Import project package (JSON)"}<input class={field} type="file" accept=".json,application/json" disabled={busy() || dirty()} onChange={e => { const selected = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void importPackage(selected) }} /></label>
        <Show when={importReview()}>{value => <section class="flex flex-col gap-2 text-xs"><p>{ar() ? "استيراد مسودة مستقلة دون تشغيل الملفات أو الكتابة على الخادم:" : "Import as a separate draft without running files or writing to the server:"} <bdi>{value().title}</bdi> · {Object.keys(value().files).length}</p><button type="button" class={button} disabled={busy() || dirty()} onClick={() => { if (dirty() || busy()) return; setDraft(value()); setFile(value().entry); setDirty(true); setConfirm(undefined); setImportReview(undefined) }}>{ar() ? "تأكيد الاستيراد" : "Confirm import"}</button><button type="button" class={button} onClick={() => setImportReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></section>}</Show>
      </div>
      <input class={field} value={search()} onInput={e => setSearch(e.currentTarget.value)} placeholder={ar() ? "البحث في المكتبة" : "Search library"} /><label class="text-xs flex items-center gap-2"><input type="checkbox" checked={showRevisions()} onChange={e => setShowRevisions(e.currentTarget.checked)} />{ar() ? "عرض الإصدارات المحفوظة" : "Show saved revisions"}</label>
      <For each={items().filter(i => (showRevisions() || !i.title.startsWith("Revision · ")) && i.title.toLowerCase().includes(search().trim().toLowerCase()))}>{item => <button type="button" class={button} disabled={dirty() || busy()} onClick={() => void load(item)}><bdi>{item.title}</bdi></button>}</For>
      <Show when={revisions().length > 0 && !dirty()}>
        <div class="flex flex-col gap-2 rounded border border-v2-border-border-muted p-2 text-xs">
          <label>{ar() ? "استعادة إصدار إلى المسودة" : "Restore a revision to the draft"}
            <select class={field} value={revisionReview()?.id ?? ""} disabled={busy()} onChange={e => { if (e.currentTarget.value) void reviewRevision(e.currentTarget.value) }}>
              <option value="" disabled>{ar() ? "اختر إصدارًا" : "Choose a revision"}</option>
              <For each={revisions()}>{item => <option value={item.id}>{item.title}</option>}</For>
            </select>
          </label>
          <Show when={revisionReview()}>{revision => <div class="flex flex-wrap items-center gap-2">
            <bdi>{revision().entry}</bdi><span>{Object.keys(revision().files).length} {ar() ? "ملفات" : "files"}</span>
            <button type="button" class={button} disabled={busy()} onClick={applyRevision}>{ar() ? "استعادة إلى المسودة" : "Restore to draft"}</button>
            <button type="button" class={button} onClick={() => setRevisionReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button>
          </div>}</Show>
        </div>
      </Show>
      <input disabled={busy()} class={field} maxLength={120} value={draft().title} onInput={e => { setDraft(v => ({ ...v, title: e.currentTarget.value })); setDirty(true) }} placeholder={ar() ? "العنوان" : "Title"} />
      <select class={field} value={file()} onChange={e => setFile(e.currentTarget.value)}><For each={Object.keys(draft().files)}>{name => <option value={name} selected={file() === name}>{name}</option>}</For></select>
      <label class="text-xs">{ar() ? "إرفاق ملف نصي UTF-8 بالمشروع" : "Import UTF-8 text file into project"}<input class={field} type="file" disabled={busy()} onChange={e=>{ const file=e.currentTarget.files?.[0]; e.currentTarget.value=""; void addTextFile(file) }} /></label>
      <div class="flex gap-2"><input class={field} value={newFile()} onInput={e => setNewFile(e.currentTarget.value)} placeholder="file.md" /><button type="button" class={button} onClick={addFile}>{ar() ? "إضافة ملف" : "Add file"}</button></div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class={button} disabled={busy() || file() === draft().entry} onClick={() => { setDraft(v => ({ ...v, entry: file() })); setDirty(true) }}>{ar() ? "تعيين الملف الرئيسي" : "Set entry file"}</button>
        <button type="button" class={button} disabled={busy() || file() === draft().entry} onClick={() => setRemoveFile(file())}>{ar() ? "حذف الملف من المسودة" : "Remove file from draft"}</button>
        <Show when={removeFile()}>{name => <><button type="button" class={button} disabled={busy()} onClick={() => { if (name() !== draft().entry) { const files = { ...draft().files }; delete files[name()]; setDraft(v => ({ ...v, files })); setFile(draft().entry); setDirty(true) } setRemoveFile(undefined) }}>{ar() ? "تأكيد الحذف" : "Confirm removal"} · {name()}</button><button type="button" class={button} onClick={() => setRemoveFile(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></>}</Show>
      </div>
      <Show when={file().split("/").at(-1) === "dashboard.json"}>
        <OpenChatDashboard source={draft().files[file()] ?? ""} />
      </Show>
      <Show keyed when={file().split("/").at(-1) === "flashcards.json" ? file() : undefined}>
        {name => <OpenChatFlashcards content={draft().files[name] ?? ""} disabled={busy()} onChange={updateContent} />}
      </Show>
      <OpenChatOfficeGrid filename={file()} content={draft().files[file()] ?? ""} disabled={busy()} onChange={updateContent} />
      <Show when={file().toLowerCase().endsWith(".svg")}>
        <OpenChatDesignStudio content={draft().files[file()] ?? ""} disabled={busy()} onChange={updateContent} />
      </Show>
      <Show when={/\.html?$/i.test(file())}>
        <OpenChatSitePreview filename={file()} files={draft().files} />
      </Show>
      <textarea disabled={busy()} class={field + " font-mono min-h-40"} dir="auto" maxLength={200000} value={draft().files[file()] ?? ""} onInput={e => { const text = e.currentTarget.value; setDraft(v => ({ ...v, files: { ...v.files, [file()]: text } })); setDirty(true) }} />
      <details><summary class="cursor-pointer text-xs">{ar() ? "معاينة نصية آمنة" : "Safe text preview"}</summary><pre class="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{draft().files[file()]}</pre></details>
      <div class="flex flex-wrap gap-2"><button type="button" class={button} disabled={busy() || !draft().title.trim() || !props.directory()} onClick={() => setConfirm("save")}>{ar() ? "حفظ" : "Save"}</button><button type="button" class={button} disabled={busy() || !draft().title.trim() || !props.directory()} onClick={() => setConfirm("revision")}>{ar() ? "حفظ إصدار مستقل" : "Save separate revision"}</button><button type="button" class={button} disabled={busy() || !draft().title.trim() || !props.directory()} onClick={() => setConfirm("copy")}>{ar() ? "حفظ نسخة جديدة" : "Save as new copy"}</button><button type="button" class={button} onClick={download}>{ar() ? "تنزيل الملف" : "Download file"}</button><button type="button" class={button} disabled={busy() || !draft().id} onClick={() => setConfirm("delete")}>{ar() ? "حذف" : "Delete"}</button><button type="button" class={button} disabled={busy()} onClick={() => setConfirm("reset")}>{ar() ? "مسودة جديدة" : "New draft"}</button></div>
      <Show when={confirm()}><div class="flex gap-2"><button type="button" class={button} disabled={busy()} onClick={() => void commit()}>{ar() ? "تأكيد" : "Confirm"} · {confirm()}</button><button type="button" class={button} onClick={() => setConfirm(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div></Show>
      <p role="status" class="text-xs">{status()}</p>
    </div>
  </details>
}
