import { createMemo, createSignal, For, Show } from "solid-js"
import { Schema } from "effect"
import { Persistence } from "@/runtime/persistence/schema"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { useServerSDK } from "@/runtime/server/client"
import { useLanguage } from "@/runtime/i18n/language"
import type { ComposerModel } from "@/composer/model"
import { taskIDs, taskModelAvailable, taskModelChoice, taskModelKey, taskStarter, type TaskID, type TaskModel } from "./task-models"

const Entry = Persistence.struct({ task: Schema.Literals(taskIDs), providerID: Schema.String, modelID: Schema.String })
const Presets = Persistence.struct({ items: Persistence.array(Entry) })
const labels = {
  en: { title: "Models by task", task: "Task", model: "Preferred model", none: "No preset", use: "Use task model", start: "Prepare task with this model", save: "Save preference", unavailable: "Saved model is unavailable. Connect its provider or choose another model.", help: "Choose a connected model for each task. Use task model changes the visible composer model; it does not send a message or grant tools. Image, video and speech engines are configured separately. No automatic paid-model fallback.", applied: "Model selection requested; check the composer model.", names: { chat: "Chat", research: "Research", code: "Coding", files: "Files & documents", data: "Data analysis", browser: "Browser", device: "Device tasks", images: "Image requests", video: "Video requests", voice: "Voice requests", work: "Work", design: "Design", office: "Office", automation: "Automation", skills: "Skills" } },
  ar: { title: "النماذج حسب المهمة", task: "المهمة", model: "النموذج المفضل", none: "دون تخصيص", use: "استخدام نموذج المهمة", start: "تجهيز المهمة بهذا النموذج", save: "حفظ التفضيل", unavailable: "النموذج المحفوظ غير متاح. اربط مزوده أو اختر نموذجًا آخر.", help: "حدد نموذجًا متصلًا لكل مهمة. زر الاستخدام يغيّر النموذج الظاهر دون إرسال رسالة أو منح صلاحيات. تُضبط محركات الصور والفيديو والصوت بشكل مستقل. لا استبدال تلقائي بنموذج مدفوع.", applied: "تم طلب تغيير النموذج؛ تحقق من محدد النموذج.", names: { chat: "المحادثة", research: "البحث", code: "البرمجة", files: "الملفات والمستندات", data: "تحليل البيانات", browser: "المتصفح", device: "مهام الجهاز", images: "طلبات الصور", video: "طلبات الفيديو", voice: "طلبات الصوت", work: "العمل", design: "التصميم", office: "أوفيس", automation: "الأتمتة", skills: "المهارات" } },
}
const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"
const field = "w-full rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"

export function OpenChatTaskModels(props: { composer: ComposerModel }) {
  const sdk = useServerSDK()
  const language = useLanguage()
  const copy = () => labels[language.locale() === "ar" ? "ar" : "en"]
  const [presets, setPresets, , ready] = persisted({ ...Persist.serverGlobal(sdk.scope, "openchat.task-models.v1"), sync: true, syncAcrossViews: true }, Presets, { items: [] })
  const [task, setTask] = createSignal<TaskID>("chat")
  const [applied, setApplied] = createSignal(false)
  const selection = () => props.composer.model.selection
  const models = createMemo(() => selection().list())
  const saved = () => presets.items.find((item) => item.task === task())
  const available = () => {
    const item = saved()
    return !!item && taskModelAvailable(item, models())
  }
  const selected = () => {
    const item = saved()
    return item ? taskModelKey(item) : ""
  }
  function save(value: string) {
    if (!ready() || props.composer.model.loading) return
    const model = value ? taskModelChoice(value, models()) : undefined
    if (value && !model) return
    const rest = presets.items.filter((item) => item.task !== task()).map((item) => ({ ...item }))
    setPresets("items", model ? [...rest, { task: task(), ...model }] : rest)
    setApplied(false)
  }
  const empty = () => !props.composer.value().trim() && props.composer.parts().every((part) => part.type === "text") && !props.composer.uploads().length
  function apply() {
    const item: TaskModel | undefined = saved()
    if (!ready() || !available() || !item || props.composer.model.loading || props.composer.mode() !== "normal") return
    selection().set({ providerID: item.providerID, modelID: item.modelID }, { recent: true })
    setApplied(true)
  }
  function start() {
    if (!empty() || !ready() || !available() || props.composer.model.loading || props.composer.mode() !== "normal") return
    apply()
    const text = taskStarter(task(), language.locale() === "ar" ? "ar" : "en")
    props.composer.onInput(text, [{ type: "text", content: text, start: 0, end: text.length }], text.length)
    props.composer.restoreFocus(text.length)
  }
  return (
    <details data-slot="openchat-task-models" class="rounded-lg border border-v2-border-border-muted p-2 text-sm">
      <summary class="cursor-pointer text-xs font-medium">{copy().title}</summary>
      <section aria-label={copy().title} class="mt-2 flex flex-col gap-2">
        <p class="text-xs leading-5 text-v2-text-text-muted">{copy().help}</p>
        <details class="rounded-lg border border-v2-border-border-muted p-2">
          <summary class="cursor-pointer text-xs">{language.locale() === "ar" ? "خريطة النماذج لجميع المهام" : "All task model mappings"} · {presets.items.length}/{taskIDs.length}</summary>
          <For each={taskIDs}>{id => {
            const mapping = () => presets.items.find(item => item.task === id)
            return <button type="button" class={button + " w-full text-start mt-1"} onClick={() => { setTask(id); setApplied(false) }}>
              {copy().names[id]} · <bdi>{mapping() ? mapping()!.providerID + " / " + mapping()!.modelID : copy().none}</bdi>
              <Show when={mapping() && !taskModelAvailable(mapping()!, models())}> · {copy().unavailable}</Show>
            </button>
          }}</For>
        </details>
        <label class="flex flex-col gap-1 text-xs">
          {copy().task}
          <select class={field} value={task()} onChange={(event) => {
            const next = taskIDs.find((id) => id === event.currentTarget.value)
            if (next) { setTask(next); setApplied(false) }
          }}>
            <For each={taskIDs}>{(id) => <option value={id}>{copy().names[id]}</option>}</For>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-xs">
          {copy().model}
          <select class={field} dir="auto" value={selected()} disabled={!ready() || props.composer.model.loading} onChange={(event) => save(event.currentTarget.value)}>
            <option value="" selected={!selected()}>{copy().none}</option>
            <Show when={saved() && !available()}>
              <option value={selected()} selected disabled>{saved()?.providerID} / {saved()?.modelID}</option>
            </Show>
            <For each={models()}>{(model) => <option selected={selected() === taskModelKey({ providerID: model.provider.id, modelID: model.id })} value={taskModelKey({ providerID: model.provider.id, modelID: model.id })}>{model.provider.name} / {model.name}</option>}</For>
          </select>
        </label>
        <Show when={saved() && !available()}><p role="status" class="text-xs">{copy().unavailable}</p></Show>
        <button type="button" class={button} disabled={!ready() || !available() || props.composer.model.loading || props.composer.mode() !== "normal"} onClick={apply}>{copy().use}</button>
        <button type="button" class={button} disabled={!empty() || !ready() || !available() || props.composer.model.loading || props.composer.mode() !== "normal"} onClick={start}>{copy().start}</button>
        <Show when={applied()}><p role="status" class="text-xs">{copy().applied}</p></Show>
      </section>
    </details>
  )
}
