import { createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { Schema } from "effect"
import { uuid } from "@opencode/util/uuid"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { Persistence } from "@/runtime/persistence/schema"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import type { ComposerModel } from "@/composer/model"
import { MAX_TEMPLATES, MAX_TEMPLATE_TEXT, saveTemplate, searchTemplates, validTemplate, exportTemplates, importTemplates, promptVariables, expandPrompt, type PromptTemplate } from "./prompt-library-data"

import { decryptPromptBackup, encryptPromptBackup, MAX_PROMPT_BACKUP, supportsEncryptedBackup } from "./prompt-backup"

const Template = Persistence.struct({ id: Schema.String, title: Schema.String, text: Schema.String })
const Library = Persistence.struct({ items: Persistence.array(Template) })
const labels = {
  en: { title: "Prompt library", help: "Save reusable prompts on this client for this server. Never store credentials. Insert only into an empty normal draft; nothing is sent automatically.", search: "Search prompts", choose: "Saved prompt", fresh: "New prompt", name: "Prompt name", text: "Prompt text", save: "Save prompt", remove: "Delete prompt", insert: "Insert into draft", loading: "Loading prompts…", empty: "No matching prompts", discard: "Discard unsaved edits", limit: "Unique names; maximum 50 prompts", conflict: "Saved prompt changed elsewhere. Reload before editing.", reload: "Reload saved prompt" },
  ar: { title: "مكتبة الأوامر", help: "احفظ الأوامر القابلة لإعادة الاستخدام محليًا لهذا الخادم. لا تحفظ بيانات الدخول. الإدراج في مسودة عادية فارغة فقط؛ لا يُرسل شيء تلقائيًا.", search: "البحث في الأوامر", choose: "الأمر المحفوظ", fresh: "أمر جديد", name: "اسم الأمر", text: "نص الأمر", save: "حفظ الأمر", remove: "حذف الأمر", insert: "إدراج في المسودة", loading: "جارٍ تحميل الأوامر…", empty: "لا توجد أوامر مطابقة", discard: "تجاهل التعديلات غير المحفوظة", limit: "أسماء فريدة؛ الحد 50 أمرًا", conflict: "تغيّر الأمر المحفوظ في نافذة أخرى. أعد تحميله قبل التعديل.", reload: "إعادة تحميل الأمر" },
}
const field = "w-full rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"
const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"

export function OpenChatPromptLibrary(props: { composer: ComposerModel }) {
  const language = useLanguage()
  const sdk = useServerSDK()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const [library, setLibrary, , ready] = persisted({ ...Persist.serverGlobal(sdk.scope, "openchat.prompt-library.v1"), sync: true, syncAcrossViews: true }, Library, { items: [] })
  const [draft, setDraft] = createStore<PromptTemplate>({ id: "", title: "", text: "" })
  const [base, setBase] = createSignal("")
  const [query, setQuery] = createSignal("")
  const [remove, setRemove] = createSignal(false)
  const [backup, setBackup] = createSignal("")
  const [backupStatus, setBackupStatus] = createSignal("")
  const [backupPassword, setBackupPassword] = createSignal("")
  const [backupOperation, setBackupOperation] = createSignal<"idle" | "encrypting" | "decrypting" | "disposed">("idle")
  onCleanup(() => setBackupOperation("disposed"))
  const [variables, setVariables] = createSignal<Record<string,string>>({})
  const [variableReview, setVariableReview] = createSignal<string>()
  const ar = () => language.locale() === "ar"
  const chosen = () => library.items.find((item) => item.id === draft.id)
  const stamp = (item: PromptTemplate | undefined) => item ? JSON.stringify([item.id, item.title, item.text]) : ""
  const conflict = () => !!draft.id && stamp(chosen()) !== base()
  const dirty = () => draft.id ? stamp(draft) !== base() : !!draft.title || !!draft.text
  const results = createMemo(() => searchTemplates(library.items, query()))
  const empty = () => props.composer.mode() === "normal" && !props.composer.value().trim() && props.composer.parts().every((part) => part.type === "text") && !props.composer.uploads().length
  function choose(id: string) {
    const item = library.items.find((entry) => entry.id === id)
    setDraft(item ? { ...item } : { id: "", title: "", text: "" })
    setBase(stamp(item))
    setRemove(false); setVariables({}); setVariableReview(undefined)
  }
  function save() {
    if (!ready() || conflict() || !validTemplate(library.items, draft)) return
    const id = draft.id || uuid()
    const next = saveTemplate(library.items, { ...draft, id })
    if (!next) return
    setLibrary("items", next)
    choose(id)
  }
  function insert() {
    if (!empty() || conflict() || dirty()) return
    const item = chosen()
    if (!item) return
    if (promptVariables(item.text).length) { setVariables({}); setVariableReview(stamp(item)); return }
    insertText(item.text)
  }
  function insertText(text: string) {
    if (!empty()) return
    props.composer.onInput(text, [{ type: "text", content: text, start: 0, end: text.length }], text.length)
    props.composer.restoreFocus(text.length)
    setVariableReview(undefined)
  }
  function fill() {
    const item = chosen()
    if (!item || dirty() || conflict() || variableReview() !== stamp(item)) return
    const text = expandPrompt(item.text, variables())
    if (text !== undefined) insertText(text)
  }
  function mergeBackup(raw: string) {
    if (!ready() || dirty()) return
    const next = importTemplates(raw, library.items, uuid)
    if (!next) { setBackupStatus(ar() ? "حزمة غير صالحة أو أسماء مكررة أو تجاوز الحد" : "Invalid backup, duplicate names or capacity exceeded"); return }
    setLibrary("items", next); setBackup(""); setBackupStatus(ar() ? "تم دمج الأوامر دون استبدال" : "Prompts merged without overwrite")
  }
  async function transferBackup(operation: "encrypting" | "decrypting") {
    if (!supportsEncryptedBackup() || backupOperation() !== "idle" || backupPassword().length < 12) return
    const password = backupPassword()
    const raw = operation === "encrypting" ? exportTemplates(library.items) : backup()
    setBackupOperation(operation)
    setBackupPassword("")
    setBackupStatus("")
    try {
      const result = operation === "encrypting" ? await encryptPromptBackup(raw, password) : await decryptPromptBackup(raw, password)
      if (backupOperation() !== operation) return
      if (operation === "encrypting") {
        setBackup(result)
        setBackupStatus(ar() ? "النسخة المشفّرة جاهزة للنسخ." : "Encrypted backup ready to copy.")
      } else if (dirty()) {
        setBackupStatus(ar() ? "احفظ المسودة قبل الدمج." : "Save the draft before merging.")
      } else mergeBackup(result)
    } catch {
      if (backupOperation() === operation) setBackupStatus(ar() ? "تعذّر معالجة النسخة المشفّرة." : "Could not process the encrypted backup.")
    } finally {
      if (backupOperation() === operation) setBackupOperation("idle")
    }
  }
  function erase() {
    if (!remove() || conflict() || !chosen()) return
    setLibrary("items", library.items.filter((item) => item.id !== draft.id).map((item) => ({ ...item })))
    choose("")
  }
  return (
    <details data-slot="openchat-prompt-library" class="rounded-lg border border-v2-border-border-muted p-3">
      <summary class="cursor-pointer text-sm font-medium">{copy().title}</summary>
      <Show when={ready()} fallback={<p role="status">{copy().loading}</p>}>
        <section aria-label={copy().title} class="mt-2 flex flex-col gap-2">
          <p class="text-xs text-v2-text-text-muted">{copy().help}</p>
          <input class={field} aria-label={copy().search} value={query()} onInput={(event) => setQuery(event.currentTarget.value)} />
          <label class="flex flex-col gap-1 text-xs">
            {copy().choose}
            <select class={field} value={draft.id} disabled={dirty()} onChange={(event) => choose(event.currentTarget.value)}>
              <option value="" selected={!draft.id}>{copy().fresh}</option>
              <Show when={chosen() && !results().some((item) => item.id === draft.id)}><option value={draft.id} selected>{chosen()?.title}</option></Show>
              <For each={results()}>{(item) => <option value={item.id} selected={draft.id === item.id}>{item.title}</option>}</For>
            </select>
          </label>
          <Show when={!results().length && query()}><p class="text-xs">{copy().empty}</p></Show>
          <label class="flex flex-col gap-1 text-xs">{copy().name}<input class={field} dir="auto" maxLength={100} value={draft.title} onInput={(event) => setDraft("title", event.currentTarget.value)} /></label>
          <label class="flex flex-col gap-1 text-xs">{copy().text}<textarea class={field + " min-h-28 resize-y"} dir="auto" maxLength={MAX_TEMPLATE_TEXT} value={draft.text} onInput={(event) => setDraft("text", event.currentTarget.value)} /></label>
          <Show when={conflict()}><p role="alert" class="text-xs">{copy().conflict}</p></Show>
          <div class="flex flex-wrap gap-2">
            <button class={button} type="button" disabled={!dirty() || conflict() || !validTemplate(library.items, draft)} onClick={save}>{copy().save}</button>
            <button class={button} type="button" disabled={!dirty() && !conflict()} onClick={() => choose(draft.id)}>{conflict() ? copy().reload : copy().discard}</button>
            <button class={button} type="button" disabled={!chosen() || dirty() || conflict() || !empty()} onClick={insert}>{copy().insert}</button>
            <button class={button} type="button" disabled={!chosen() || conflict() || dirty()} onClick={() => setRemove(true)}>{copy().remove}</button>
          </div>
          <Show when={remove()}><div class="flex gap-2 text-xs"><button class={button} type="button" onClick={erase}>{copy().remove} — {draft.title}</button><button class={button} type="button" onClick={() => setRemove(false)}>{language.locale() === "ar" ? "إلغاء" : "Cancel"}</button></div></Show>
          <Show when={variableReview() && chosen() && !dirty() && !conflict()}>
            <section class="flex flex-col gap-2 rounded-lg border border-v2-border-border-muted p-2">
              <p class="text-xs">{ar() ? "املأ المتغيرات قبل الإدراج" : "Fill variables before insertion"}</p>
              <For each={promptVariables(chosen()?.text ?? "")}>{name => <label class="text-xs">{name}<input class={field} value={variables()[name] ?? ""} maxLength={2000} onInput={e => setVariables(v => ({...v,[name]:e.currentTarget.value}))} /></label>}</For>
              <button type="button" class={button} disabled={!empty() || expandPrompt(chosen()?.text ?? "", variables()) === undefined} onClick={fill}>{copy().insert}</button>
              <button type="button" class={button} onClick={() => setVariableReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button>
            </section>
          </Show>
          <details class="rounded-lg border border-v2-border-border-muted p-2"><summary class="cursor-pointer text-xs">{ar() ? "نسخ واستيراد المكتبة" : "Library backup and import"}</summary>
            <p class="text-xs">{ar() ? "استخدم {{topic}} في نص الأمر لإدخال متغير. النسخة تشمل نصوص الأوامر؛ لا تشارك أسرارًا." : "Use {{topic}} in a prompt for a variable. Backup includes prompt text; do not share secrets."}</p>
            <button type="button" class={button} disabled={backupOperation() !== "idle"} onClick={() => setBackup(exportTemplates(library.items))}>{ar() ? "إعداد نسخة JSON" : "Prepare JSON backup"}</button>
            <textarea class={field} rows={4} disabled={backupOperation() !== "idle"} maxLength={MAX_PROMPT_BACKUP} value={backup()} onInput={e => setBackup(e.currentTarget.value)} />
            <button type="button" class={button} disabled={backupOperation() !== "idle" || dirty() || !backup().trim()} onClick={() => mergeBackup(backup())}>{ar() ? "دمج دون استبدال" : "Merge without overwrite"}</button>
            <Show when={supportsEncryptedBackup()}>
              <label class="flex flex-col gap-1 text-xs">{ar() ? "كلمة مرور النسخة المشفّرة (12 حرفًا على الأقل)" : "Encrypted backup password (12 characters minimum)"}
                <input type="password" autocomplete="new-password" class={field} maxLength={256} disabled={backupOperation() !== "idle"} value={backupPassword()} onInput={e => setBackupPassword(e.currentTarget.value)} />
              </label>
              <div class="flex flex-wrap gap-2">
                <button type="button" class={button} disabled={backupOperation() !== "idle" || backupPassword().length < 12} onClick={() => void transferBackup("encrypting")}>{ar() ? "تشفير نسخة" : "Encrypt backup"}</button>
                <button type="button" class={button} disabled={backupOperation() !== "idle" || backupPassword().length < 12 || dirty() || !backup().trim()} onClick={() => void transferBackup("decrypting")}>{ar() ? "فك التشفير والدمج" : "Decrypt and merge"}</button>
              </div>
            </Show>
            <p role="status" class="text-xs">{backupStatus()}</p>
          </details>
          <p class="text-xs text-v2-text-text-muted">{copy().limit} · {library.items.length}/{MAX_TEMPLATES}</p>
        </section>
      </Show>
    </details>
  )
}
