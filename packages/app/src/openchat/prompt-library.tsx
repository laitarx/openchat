import { createMemo, createSignal, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { Schema } from "effect"
import { uuid } from "@opencode/util/uuid"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { Persistence } from "@/runtime/persistence/schema"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import type { ComposerModel } from "@/composer/model"
import { MAX_TEMPLATES, MAX_TEMPLATE_TEXT, saveTemplate, searchTemplates, validTemplate, type PromptTemplate } from "./prompt-library-data"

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
    setRemove(false)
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
    props.composer.onInput(item.text, [{ type: "text", content: item.text, start: 0, end: item.text.length }], item.text.length)
    props.composer.restoreFocus(item.text.length)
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
          <p class="text-xs text-v2-text-text-muted">{copy().limit} · {library.items.length}/{MAX_TEMPLATES}</p>
        </section>
      </Show>
    </details>
  )
}
