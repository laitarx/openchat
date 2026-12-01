import { createSignal, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { Schema } from "effect"
import { uuid } from "@opencode/util/uuid"
import { useLanguage } from "@/runtime/i18n/language"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { Persistence } from "@/runtime/persistence/schema"
import { promptLength } from "@/composer/prompt-parts"
import type { ComposerModel } from "@/composer/model"
import { insertNote, MAX_NOTE_LENGTH } from "./context"

const Profile = Persistence.struct({ id: Schema.String, name: Schema.String, instructions: Schema.String })
const Profiles = Persistence.struct({ items: Persistence.array(Profile) })
const MAX_PROFILES = 20
const profileFormat = "openchat-assistant-v1"
const styleTemplates = {
  clear: {
    ar: { name: "أسلوب واضح ومختصر", instructions: "ابدأ بالجواب العملي. استخدم لغة واضحة وفقرات قصيرة واذكر الافتراضات التي تؤثر على النتيجة." },
    en: { name: "Clear and concise", instructions: "Start with the practical answer. Use clear language and short paragraphs. Name assumptions that affect the result." },
  },
  editor: {
    ar: { name: "محرر يحافظ على صوت الكاتب", instructions: "حافظ على صوت الكاتب ومعنى النص. عدّل فقط ما يحتاج إلى تحسين ووضّح التغييرات المؤثرة." },
    en: { name: "Voice-preserving editor", instructions: "Preserve the author's voice and meaning. Edit what needs improvement and explain material changes." },
  },
}
const labels = {
  en: { title: "Custom assistants", help: "Project-local instruction presets. Selecting or saving an assistant does not send a request, change tools, or grant permissions.", choose: "Choose assistant", fresh: "New assistant", name: "Assistant name", instructions: "Assistant instructions", save: "Save assistant", remove: "Delete assistant", insert: "Insert assistant into draft", limit: "Use a unique name and nonempty instructions; up to 20 assistants.", loading: "Loading assistants…" },
  ar: { title: "المساعدون المخصصون", help: "تعليمات محفوظة لهذا المشروع فقط. اختيار المساعد أو حفظه لا يرسل طلبًا ولا يغيّر الأدوات أو يمنح صلاحيات.", choose: "اختر مساعدًا", fresh: "مساعد جديد", name: "اسم المساعد", instructions: "تعليمات المساعد", save: "حفظ المساعد", remove: "حذف المساعد", insert: "إدراج المساعد في المسودة", limit: "استخدم اسمًا فريدًا وتعليمات غير فارغة؛ الحد 20 مساعدًا.", loading: "جارٍ تحميل المساعدين…" },
}
const button = "min-h-9 rounded-lg border border-v2-border-border-muted px-3 py-2 text-[13px] leading-4 hover:bg-v2-overlay-simple-overlay-hover disabled:opacity-50 focus-visible:-outline-offset-2"
const field = "w-full rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"

export function OpenChatProfiles(props: {
  target: ReturnType<typeof Persist.global>
  composer: ComposerModel
  allowed?: () => boolean
  onInserted?: () => void
}) {
  const language = useLanguage()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const [profiles, setProfiles, , ready] = persisted(props.target, Profiles, { items: [] })
  const [draft, setDraft] = createStore({ id: "", name: "", instructions: "" })
  const [transfer, setTransfer] = createSignal("")
  const [transferStatus, setTransferStatus] = createSignal("")
  const ar = () => language.locale() === "ar"
  const tr = (arabic: string, english: string) => ar() ? arabic : english
  const draftEmpty = () => !draft.id && !draft.name && !draft.instructions
  const selected = () => profiles.items.find((item) => item.id === draft.id)
  const valid = () =>
    !!draft.name.trim() && draft.name.trim().length <= 80 && !!draft.instructions.trim() &&
    draft.instructions.length <= MAX_NOTE_LENGTH &&
    (selected() !== undefined || profiles.items.length < MAX_PROFILES) &&
    !profiles.items.some((item) => item.id !== draft.id && item.name.toLocaleLowerCase() === draft.name.trim().toLocaleLowerCase())
  const changed = () => selected()?.name !== draft.name || selected()?.instructions !== draft.instructions
  const canInsert = () => !!selected()?.instructions.trim() && props.allowed?.() !== false && props.composer.mode() === "normal" && !props.composer.uploads().length

  function choose(id: string) {
    const profile = profiles.items.find((item) => item.id === id)
    setDraft(profile ? { id: profile.id, name: profile.name, instructions: profile.instructions } : { id: "", name: "", instructions: "" })
  }
  function save() {
    if (!ready() || !valid()) return
    const id = selected()?.id ?? uuid()
    const item = { id, name: draft.name.trim(), instructions: draft.instructions.trim() }
    setProfiles("items", selected() ? profiles.items.map((old) => old.id === id ? item : { ...old }) : [...profiles.items.map((old) => ({ ...old })), item])
    choose(id)
  }
  function remove() {
    const item = selected()
    if (!ready() || !item) return
    setProfiles("items", profiles.items.filter((old) => old.id !== item.id).map((old) => ({ ...old })))
    choose("")
  }
  function exportProfile() {
    const profile = selected()
    if (!profile) return
    setTransfer(JSON.stringify({ format: profileFormat, name: profile.name, instructions: profile.instructions }, null, 2))
    setTransferStatus(tr("النسخة جاهزة للنسخ.", "The export is ready to copy."))
  }
  function importProfile() {
    if (!draftEmpty()) return
    const source = transfer()
    if (source.length > MAX_NOTE_LENGTH * 6 + 256) return
    try {
      const value = JSON.parse(source)
      if (value?.format !== profileFormat || typeof value.name !== "string" || !value.name.trim() ||
        value.name.length > 80 || typeof value.instructions !== "string" || !value.instructions.trim() ||
        value.instructions.length > MAX_NOTE_LENGTH) throw Error("Invalid profile")
      setDraft({ id: "", name: value.name.trim(), instructions: value.instructions })
      setTransferStatus(tr("راجع المسودة ثم احفظها.", "Review the draft and save it."))
    } catch { setTransferStatus(tr("ملف المساعد غير صالح.", "Invalid assistant export.")) }
  }
  function chooseStyle(style: keyof typeof styleTemplates) {
    if (draftEmpty()) setDraft({ id: "", ...styleTemplates[style][ar() ? "ar" : "en"] })
  }
  function insert() {
    const item = selected()
    if (!item || !canInsert()) return
    const prompt = insertNote(props.composer.parts(), item.instructions, item.name)
    const value = prompt.map((part) => "content" in part ? part.content : "").join("")
    props.composer.onInput(value, prompt, promptLength(prompt))
    props.onInserted?.()
    props.composer.restoreFocus(promptLength(prompt))
  }
  return (
    <details class="rounded-lg border border-v2-border-border-muted p-3">
      <summary class="cursor-pointer text-sm font-medium">{copy().title}</summary>
      <div role="group" aria-label={copy().title} class="mt-3 flex flex-col gap-3">
        <p class="text-xs leading-5 text-v2-text-text-muted">{copy().help}</p>
        <Show when={ready()} fallback={<p role="status" class="text-xs">{copy().loading}</p>}>
          <label class="flex flex-col gap-1 text-xs">
            {copy().choose}
            <select class={field} value={draft.id} onChange={(event) => choose(event.currentTarget.value)}>
              <option value="">{copy().fresh}</option>
              <For each={profiles.items}>{(item) => <option value={item.id}>{item.name}</option>}</For>
            </select>
          </label>
          <label class="flex flex-col gap-1 text-xs">
            {copy().name}
            <input type="text" class={field} dir="auto" maxLength={80} value={draft.name} onInput={(event) => setDraft("name", event.currentTarget.value)} />
          </label>
          <label class="flex flex-col gap-1 text-xs">
            {copy().instructions}
            <textarea class={field + " min-h-24 resize-y"} dir="auto" maxLength={MAX_NOTE_LENGTH} value={draft.instructions} onInput={(event) => setDraft("instructions", event.currentTarget.value)} />
          </label>
          <div class="flex flex-wrap gap-2">
            <button type="button" class={button} disabled={!valid() || !changed()} onClick={save}>{copy().save}</button>
            <button type="button" class={button} disabled={!selected()} onClick={remove}>{copy().remove}</button>
            <button type="button" class={button} disabled={!canInsert()} onClick={insert}>{copy().insert}</button>
          </div>
          <details class="rounded border border-v2-border-border-muted p-2">
            <summary class="cursor-pointer text-xs">{tr("قوالب الأسلوب ونقل المساعد", "Writing styles and assistant transfer")}</summary>
            <div class="mt-2 flex flex-col gap-2">
              <div class="flex flex-wrap gap-2">
                <button type="button" class={button} disabled={!draftEmpty()} onClick={() => chooseStyle("clear")}>{tr("واضح ومختصر", "Clear and concise")}</button>
                <button type="button" class={button} disabled={!draftEmpty()} onClick={() => chooseStyle("editor")}>{tr("تحرير يحافظ على الأسلوب", "Preserve the author's voice")}</button>
              </div>
              <textarea dir="auto" class={field} rows={4} maxLength={MAX_NOTE_LENGTH * 6 + 256}
                aria-label={tr("حزمة المساعد", "Assistant export")} value={transfer()} onInput={e => setTransfer(e.currentTarget.value)} />
              <div class="flex flex-wrap gap-2">
                <button type="button" class={button} disabled={!selected()} onClick={exportProfile}>{tr("تصدير المساعد", "Export assistant")}</button>
                <button type="button" class={button} disabled={!draftEmpty() || !transfer().trim()} onClick={importProfile}>{tr("استيراد إلى مسودة", "Import into draft")}</button>
              </div>
              <p class="text-xs" role="status">{transferStatus()}</p>
            </div>
          </details>
          <p class="text-xs text-v2-text-text-muted">{copy().limit} · {profiles.items.length}/{MAX_PROFILES}</p>
        </Show>
      </div>
    </details>
  )
}
