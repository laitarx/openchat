import { createEffect, createMemo, For, Show } from "solid-js"
import { relevantMemory } from "./memory-relevance"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import { usePlatform } from "@/runtime/platform/platform"
import { Persist } from "@/runtime/persistence/storage"
import { useSavedMemoryNote } from "./memory-store"
import { writeClipboard } from "@opencode/session-ui/copy"
import { showToast } from "@/shell/notifications/toast"
import { promptLength } from "@/composer/prompt-parts"
import type { ComposerModel } from "@/composer/model"
import { insertNote, MAX_NOTE_LENGTH } from "./context"
import { OpenChatProfiles } from "./profiles"
import { encodeNoteBackup, parseNoteBackup } from "./note-backup"
import { appendCandidate, mergeImportedMemory, memoryEntries, removeMemoryEntry, reconcileNoteDraft } from "./memory-capture"

const labels = {
  en: {
    title: "Memory & project instructions",
    help: "Saved on this client. Nothing is added to a request automatically. Insert only what you want to share with the selected model. Do not store passwords or API keys.",
    personal: "Personal memory",
    project: "Project instructions",
    save: "Save locally",
    clear: "Clear saved note",
    insert: "Insert saved note into draft",
    copy: "Copy saved note",
    copied: "Note copied",
    failed: "Could not copy note",
    saved: "Saved note",
    changed: "Unsaved changes",
    loading: "Loading notes…",
    suggest: "Suggest relevant saved paragraphs locally",
    matches: "Relevant memory (review before inserting)",
    insertMatch: "Insert this excerpt",
    noMatch: "No relevant saved paragraph found.",
    backup: "Backup & restore note",
    backupHelp: "Copy a plaintext backup and keep it private. Paste a compatible backup to preview it in this note editor; nothing is saved until Save locally. The relevance preference is not imported.",
    exportBackup: "Copy backup JSON",
    backupInput: "Backup JSON to restore",
    previewBackup: "Preview restored note",
    invalidBackup: "Invalid backup or wrong note type.",
    candidate: "Memory request from your last visible message",
    candidateHelp: "Review this explicit remember request. It is not saved until you edit and save the note; avoid storing secrets.",
    addCandidate: "Add to note for review",
    entries: "Review individual saved paragraphs",
    removeEntry: "Remove from draft",
    conflict: "The saved note changed in another open view. Copy your unsaved edits if needed, then reload the saved note before saving again.",
    reload: "Reload saved note",
    copyDraft: "Copy unsaved note",
    import: "Import memory from another assistant",
    importHelp: "Paste only the preferences or memories you want to keep, not a full chat export. Review the merged draft, remove sensitive information, then save. Nothing is transmitted.",
    importText: "Memory text to import",
    importPreview: "Merge into unsaved draft",
    importInvalid: "Import is empty, invalid or exceeds the note limit.",
  },
  ar: {
    title: "الذاكرة وتعليمات المشروع",
    help: "تُحفظ الملاحظات في هذا التطبيق محليًا. لا تُرسل تلقائيًا. أدرج فقط ما تريد مشاركته مع النموذج المختار. لا تحفظ كلمات المرور أو مفاتيح API هنا.",
    personal: "الذاكرة الشخصية",
    project: "تعليمات المشروع",
    save: "حفظ محلي",
    clear: "مسح الملاحظة المحفوظة",
    insert: "إدراج الملاحظة في المسودة",
    copy: "نسخ الملاحظة المحفوظة",
    copied: "تم نسخ الملاحظة",
    failed: "تعذر نسخ الملاحظة",
    saved: "الملاحظة المحفوظة",
    changed: "تغييرات غير محفوظة",
    loading: "جارٍ تحميل الملاحظات…",
    suggest: "اقتراح الملاحظات ذات الصلة محليًا",
    matches: "ذاكرة ذات صلة (راجعها قبل الإدراج)",
    insertMatch: "إدراج هذه الملاحظة",
    noMatch: "لا توجد ملاحظة ذات صلة.",
    backup: "نسخ الملاحظة واستعادتها",
    backupHelp: "انسخ نسخة نصية واحتفظ بها بخصوصية. الصق نسخة متوافقة لمعاينتها في محرر الملاحظة؛ لا تُحفظ حتى تضغط حفظ محلي. لا يُستورد إعداد الاقتراحات.",
    exportBackup: "نسخ JSON الاحتياطي",
    backupInput: "JSON النسخة المراد استعادتها",
    previewBackup: "معاينة الملاحظة المستعادة",
    invalidBackup: "نسخة غير صالحة أو نوع الملاحظة مختلف.",
    candidate: "طلب تذكّر من رسالتك الأخيرة الظاهرة",
    candidateHelp: "راجع طلب التذكر الصريح. لن يُحفظ حتى تعدّل الملاحظة وتحفظها. لا تحفظ معلومات سرية.",
    addCandidate: "إضافة للملاحظة للمراجعة",
    entries: "مراجعة فقرات الذاكرة",
    removeEntry: "إزالة من المسودة",
    conflict: "تغيّرت الملاحظة المحفوظة في نافذة أخرى. انسخ تعديلاتك إن احتجت إليها ثم أعد تحميل الملاحظة قبل الحفظ.",
    reload: "إعادة تحميل الملاحظة المحفوظة",
    copyDraft: "نسخ الملاحظة غير المحفوظة",
    import: "استيراد الذاكرة من مساعد آخر",
    importHelp: "الصق التفضيلات أو الذكريات التي تريد الاحتفاظ بها فقط، لا سجل المحادثات كاملًا. راجع المسودة المدمجة واحذف المعلومات الحساسة ثم احفظها. لن يُرسل شيء.",
    importText: "نص الذاكرة المراد استيرادها",
    importPreview: "دمج في المسودة غير المحفوظة",
    importInvalid: "النص فارغ أو غير صالح أو يتجاوز الحد.",
  },
}
const buttonClass = "min-h-9 rounded-lg border border-v2-border-border-muted px-3 py-2 text-[13px] leading-4 hover:bg-v2-overlay-simple-overlay-hover disabled:opacity-50 focus-visible:-outline-offset-2"

type MemoryActions = { composer: ComposerModel; allowed?: () => boolean; onInserted?: () => void }

export function OpenChatMemory(props: MemoryActions & { directory: () => string; expanded?: boolean; candidate?: string }) {
  const language = useLanguage()
  const sdk = useServerSDK()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const project = createMemo(() => {
    const directory = props.directory()
    return directory ? { directory, scope: sdk.scope } : undefined
  })

  return (
    <details open={props.expanded} data-slot="openchat-memory" class="rounded-xl border border-v2-border-border-muted p-3 text-v2-text-text-base">
      <summary class="cursor-pointer text-sm font-medium">{copy().title}</summary>
      <p class="my-3 text-xs leading-5 text-v2-text-text-muted">{copy().help}</p>
      <div class="flex flex-col gap-4">
        <StoredNote target={Persist.global("openchat.personal-note.v1")} label={copy().personal} candidate={props.candidate} composer={props.composer} allowed={props.allowed} onInserted={props.onInserted} />
        <Show when={project()} keyed>
          {(target) => (
            <>
              <StoredNote
                target={Persist.serverWorkspace(target.scope, target.directory, "openchat.project-note.v1")}
                label={copy().project}
                directory={target.directory}
                composer={props.composer}
                allowed={props.allowed}
                onInserted={props.onInserted}
              />
              <OpenChatProfiles
                target={Persist.serverWorkspace(target.scope, target.directory, "openchat.profiles.v1")}
                composer={props.composer}
                allowed={props.allowed}
                onInserted={props.onInserted}
              />
            </>
          )}
        </Show>
      </div>
    </details>
  )
}

function StoredNote(props: MemoryActions & { target: ReturnType<typeof Persist.global>; label: string; directory?: string; candidate?: string }) {
  const [note, setNote, , ready] = useSavedMemoryNote(props.target)
  const language = useLanguage()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]

  return (
    <Show when={ready()} fallback={<p role="status" class="text-xs">{copy().loading}</p>}>
      <NoteEditor label={props.label} directory={props.directory} candidate={props.candidate} value={() => note.text} save={(text) => setNote("text", text)} suggest={() => note.suggest} setSuggest={(value) => setNote("suggest", value)} composer={props.composer} allowed={props.allowed} onInserted={props.onInserted} />
    </Show>
  )
}

function NoteEditor(props: MemoryActions & { label: string; directory?: string; candidate?: string; value: () => string; save: (text: string) => void; suggest: () => boolean; setSuggest: (value: boolean) => void }) {
  const language = useLanguage()
  const platform = usePlatform()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const [draft, setDraft] = createStore({ text: props.value(), base: props.value(), backup: "", imported: "" })
  const conflict = () => props.value() !== draft.base && draft.text !== props.value()
  createEffect(() => {
    const next = reconcileNoteDraft({ text: draft.text, base: draft.base }, props.value())
    if (next.text !== draft.text || next.base !== draft.base) setDraft(next)
  })
  const kind = () => props.directory ? "project" as const : "personal" as const
  const restored = createMemo(() => parseNoteBackup(draft.backup, kind()))
  const imported = createMemo(() => mergeImportedMemory(draft.text, draft.imported))
  const canInsert = () =>
    props.allowed?.() !== false && !!props.value().trim() && props.composer.mode() === "normal" && !props.composer.uploads().length

  const matches = createMemo(() => props.suggest() && props.composer.mode() === "normal" ? relevantMemory(props.value(), props.composer.value()) : [])

  function insert(excerpt = props.value()) {
    if (!canInsert()) return
    const prompt = insertNote(props.composer.parts(), excerpt, props.label)
    const value = prompt.map((part) => "content" in part ? part.content : "").join("")
    props.composer.onInput(value, prompt, promptLength(prompt))
    props.onInserted?.()
    props.composer.restoreFocus(promptLength(prompt))
  }

  function copyNote(text = props.value()) {
    const result = platform.writeClipboardText
      ? platform.writeClipboardText(text).then(() => true)
      : writeClipboard(text)
    void result.then(
      (ok) => showToast({ variant: ok ? "success" : "error", title: ok ? copy().copied : copy().failed }),
      () => showToast({ variant: "error", title: copy().failed }),
    )
  }

  return (
    <div role="group" aria-label={props.label} class="flex flex-col gap-2">
      <Show when={props.candidate}>
        {(candidate) => (
          <section aria-label={copy().candidate} class="flex flex-col gap-2 rounded-lg border border-v2-border-border-muted p-2">
            <p class="text-xs font-medium">{copy().candidate}</p>
            <p dir="auto" class="whitespace-pre-wrap break-words text-sm">{candidate()}</p>
            <p class="text-xs text-v2-text-text-muted">{copy().candidateHelp}</p>
            <button type="button" class={buttonClass} disabled={appendCandidate(draft.text, candidate()) === undefined} onClick={() => {
              const next = appendCandidate(draft.text, candidate())
              if (next !== undefined) setDraft("text", next)
            }}>{copy().addCandidate}</button>
          </section>
        )}
      </Show>
      <label class="flex flex-col gap-2">
        <span class="text-sm font-medium">{props.label}</span>
        <Show when={props.directory}>
          <bdi class="break-all text-xs text-v2-text-text-muted">{props.directory}</bdi>
        </Show>
        <textarea
          class="min-h-24 w-full resize-y rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-3 text-sm leading-5"
          dir="auto"
          maxLength={MAX_NOTE_LENGTH}
          value={draft.text}
          onInput={(event) => setDraft("text", event.currentTarget.value)}
        />
      </label>
      <div class="flex flex-wrap gap-2">
        <button type="button" class={buttonClass} disabled={conflict() || draft.text === props.value()} onClick={() => {
          if (conflict()) return
          props.save(draft.text)
          setDraft("base", draft.text)
        }}>{copy().save}</button>
        <button type="button" class={buttonClass} disabled={conflict() || !props.value()} onClick={() => { if (!conflict()) { props.save(""); setDraft({ text: "", base: "" }) } }}>{copy().clear}</button>
        <button type="button" class={buttonClass} disabled={!canInsert()} onClick={() => insert()}>{copy().insert}</button>
        <button type="button" class={buttonClass} disabled={!props.value()} onClick={() => copyNote()}>{copy().copy}</button>
      </div>
      <p class="text-xs text-v2-text-text-muted">{draft.text !== props.value() ? copy().changed : copy().saved} · {draft.text.length}/{MAX_NOTE_LENGTH}</p>
      <Show when={conflict()}>
        <div role="alert" class="flex flex-col gap-2 rounded-lg border border-v2-border-border-muted p-2 text-xs">
          <p>{copy().conflict}</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" class={buttonClass} onClick={() => copyNote(draft.text)}>{copy().copyDraft}</button>
            <button type="button" class={buttonClass} onClick={() => setDraft({ text: props.value(), base: props.value() })}>{copy().reload}</button>
          </div>
        </div>
      </Show>
      <Show when={memoryEntries(draft.text).length > 0}>
        <details class="rounded-lg border border-v2-border-border-muted p-2">
          <summary class="cursor-pointer text-xs font-medium">{copy().entries}</summary>
          <div class="mt-2 flex flex-col gap-2">
            <For each={memoryEntries(draft.text)}>{(entry) => (
              <div class="flex flex-col gap-1">
                <p dir="auto" class="whitespace-pre-wrap break-words text-xs">{entry}</p>
                <button type="button" class={buttonClass} onClick={() => setDraft("text", removeMemoryEntry(draft.text, entry))}>{copy().removeEntry}</button>
              </div>
            )}</For>
          </div>
        </details>
      </Show>
      <label class="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={props.suggest()} onChange={(event) => props.setSuggest(event.currentTarget.checked)} />
        {copy().suggest}
      </label>
      <details class="rounded-lg border border-v2-border-border-muted p-2">
        <summary class="cursor-pointer text-xs font-medium">{copy().backup}</summary>
        <div class="mt-2 flex flex-col gap-2">
          <p class="text-xs leading-5 text-v2-text-text-muted">{copy().backupHelp}</p>
          <button type="button" class={buttonClass} onClick={() => copyNote(encodeNoteBackup(kind(), props.value()))}>{copy().exportBackup}</button>
          <label class="flex flex-col gap-1 text-xs">
            {copy().backupInput}
            <textarea dir="ltr" class="w-full min-h-20 resize-y rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-xs" maxLength={30000} value={draft.backup} onInput={(event) => setDraft("backup", event.currentTarget.value)} />
          </label>
          <Show when={draft.backup.trim() && restored() === undefined}>
            <p role="status" class="text-xs text-v2-text-text-muted">{copy().invalidBackup}</p>
          </Show>
          <button type="button" class={buttonClass} disabled={restored() === undefined} onClick={() => {
            const text = restored()
            if (text === undefined) return
            setDraft({ text, backup: "" })
          }}>{copy().previewBackup}</button>
        </div>
      </details>
      <details class="rounded-lg border border-v2-border-border-muted p-2">
        <summary class="cursor-pointer text-xs font-medium">{copy().import}</summary>
        <div class="mt-2 flex flex-col gap-2">
          <p class="text-xs leading-5 text-v2-text-text-muted">{copy().importHelp}</p>
          <label class="flex flex-col gap-1 text-xs">
            {copy().importText}
            <textarea dir="auto" class="w-full min-h-20 resize-y rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-xs" maxLength={MAX_NOTE_LENGTH} value={draft.imported} onInput={(event) => setDraft("imported", event.currentTarget.value)} />
          </label>
          <Show when={draft.imported && imported() === undefined}><p role="status" class="text-xs">{copy().importInvalid}</p></Show>
          <button type="button" class={buttonClass} disabled={imported() === undefined || conflict()} onClick={() => {
            const text = imported()
            if (text !== undefined && !conflict()) setDraft({ text, imported: "" })
          }}>{copy().importPreview}</button>
        </div>
      </details>
      <Show when={props.suggest() && props.composer.value().trim()}>
        <section aria-label={copy().matches} class="flex flex-col gap-2 rounded-lg border border-v2-border-border-muted p-2">
          <p class="text-xs font-medium">{copy().matches}</p>
          <For each={matches()} fallback={<p class="text-xs text-v2-text-text-muted">{copy().noMatch}</p>}>
            {(match) => (
              <div class="flex flex-col gap-1">
                <p dir="auto" class="whitespace-pre-wrap break-words text-xs">{match.text}</p>
                <button type="button" class={buttonClass} disabled={!canInsert()} onClick={() => insert(match.text)}>{copy().insertMatch}</button>
              </div>
            )}
          </For>
        </section>
      </Show>
    </div>
  )
}
