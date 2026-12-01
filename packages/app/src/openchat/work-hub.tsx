import { createEffect, createSignal, For, Show, onCleanup } from "solid-js"
import { Schema } from "effect"
import { Persistence } from "@/runtime/persistence/schema"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { useServerSDK } from "@/runtime/server/client"
import { useLanguage } from "@/runtime/i18n/language"
import { taskIDs, taskModelAvailable, taskStarter, type TaskID } from "./task-models"

const Entry = Persistence.struct({ task: Schema.Literals(taskIDs), providerID: Schema.String, modelID: Schema.String })
const Presets = Persistence.struct({ items: Persistence.array(Entry) })
const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"
const field = "w-full rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"
type Job = { id: string; sessionID: string; kind: string; status: string; title?: string }
type Run = { id: string; title: string; outcome?: string; time: { updated: number } }

export function OpenChatWorkHub(props: { directory: () => string | undefined }) {
  const sdk = useServerSDK()
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const [presets, , , ready] = persisted({ ...Persist.serverGlobal(sdk.scope, "openchat.task-models.v1"), sync: true, syncAcrossViews: true }, Presets, { items: [] })
  const [task, setTask] = createSignal<TaskID>("work")
  const [goal, setGoal] = createSignal("")
  const [open, setOpen] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [status, setStatus] = createSignal("")
  const [runs, setRuns] = createSignal<Run[]>([])
  const [jobs, setJobs] = createSignal<Job[]>([])
  const [review, setReview] = createSignal<{ directory: string; providerID: string; modelID: string }>()
  const [stop, setStop] = createSignal<{ id: string; job: boolean }>()
  const preferred = () => presets.items.find(item => item.task === task())
  const prefix = "OpenChat Work · "
  let generation = 0
  async function refresh() {
    const directory = props.directory()
    if (!directory || busy()) return
    const token = ++generation
    try {
      const sessions = await sdk.api.session.list({ directory, limit: 100 })
      const found = sessions.data.filter(s => s.title?.startsWith(prefix))
      const all = await sdk.api.experimental.job.list()
      if (generation !== token || props.directory() !== directory) return
      setRuns(found.map(s => ({ id: s.id, title: s.title ?? s.id, outcome: s.outcome, time: s.time })))
      setJobs(all.filter(j => found.some(s => s.id === j.sessionID)))
    } catch { if (generation === token) setStatus(ar() ? "تعذر تحديث المهام" : "Could not refresh tasks") }
  }
  createEffect(() => {
    props.directory()
    ++generation
    setRuns([]); setJobs([]); setReview(undefined); setStop(undefined)
    if (!open()) return
    void refresh()
    const timer = setInterval(() => void refresh(), 5000)
    onCleanup(() => { clearInterval(timer); ++generation })
  })
  async function launch() {
    const directory = props.directory(), choice = preferred(), text = goal().trim(), kind = task()
    const approved = review()
    if (!directory || !choice || !text || busy() || !approved || approved.directory !== directory || approved.providerID !== choice.providerID || approved.modelID !== choice.modelID) return
    setBusy(true); setReview(undefined)
    let id: string | undefined
    try {
      const catalog = await sdk.api.model.list({ location: { directory }, types: ["chat"] })
      if (!taskModelAvailable(choice, catalog.data.filter(m => m.enabled).map(m => ({ id: m.id, provider: { id: m.providerID } })))) throw Error("Model unavailable")
      if (directory !== props.directory()) throw Error("Workspace changed")
      const model = { providerID: choice.providerID, id: choice.modelID }
      const session = await sdk.api.session.create({ location: { directory }, title: prefix + text.slice(0, 80), model })
      id = session.id
      if (session.model?.id !== model.id || session.model?.providerID !== model.providerID || directory !== props.directory()) throw Error("Model not confirmed")
      await sdk.api.session.prompt({ sessionID: session.id, text: taskStarter(kind, ar() ? "ar" : "en") + text })
      setGoal("")
      setStatus((ar() ? "أُرسلت المهمة إلى المحرك: " : "Task admitted by engine: ") + session.id)
    } catch { setStatus((ar() ? "تعذر بدء المهمة أو تأكيد النموذج" : "Task start or model confirmation failed") + (id ? " — " + id : "")) }
    finally { setBusy(false); void refresh() }
  }
  async function cancel() {
    const target = stop()
    if (!target || busy()) return
    setBusy(true); setStop(undefined)
    try {
      if (target.job) await sdk.api.experimental.job.cancel({ id: target.id })
      else await sdk.api.session.interrupt({ sessionID: target.id })
      setStatus(ar() ? "طُلب الإيقاف من المحرك" : "Stop requested from engine")
    } catch { setStatus(ar() ? "تعذر الإيقاف" : "Stop failed") }
    finally { setBusy(false); void refresh() }
  }
  return <details class="rounded-lg border border-v2-border-border-muted p-3" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary class="cursor-pointer text-sm font-medium">Work · {ar() ? "مركز المهام" : "Task center"}</summary>
    <div class="mt-2 flex flex-col gap-2">
      <p class="text-xs">{ar() ? "مهام حقيقية في محادثات مستقلة على الخادم. اضبط نموذج المهمة أولًا في النماذج حسب المهمة؛ لا يوجد بديل مدفوع تلقائي. راجع الصلاحيات في المحادثة الأصلية." : "Real tasks in independent server sessions. Set a task model first; no paid fallback. Review permissions in the original conversation."}</p>
      <select class={field} value={task()} onChange={e => { const next = taskIDs.find(t => t === e.currentTarget.value); if (next) { setTask(next); setReview(undefined) } }}><For each={taskIDs}>{t => <option value={t}>{t}</option>}</For></select>
      <p class="text-xs"><bdi>{preferred() ? preferred()!.providerID + " / " + preferred()!.modelID : (ar() ? "لا يوجد نموذج مخصص" : "No task model configured")}</bdi></p>
      <textarea class={field} rows={3} maxLength={16000} value={goal()} onInput={e => { setGoal(e.currentTarget.value); setReview(undefined) }} placeholder={ar() ? "هدف المهمة" : "Task goal"} />
      <button type="button" class={button} disabled={!ready() || !preferred() || !goal().trim() || !props.directory() || busy()} onClick={() => { const directory = props.directory(), choice = preferred(); if (directory && choice) setReview({ directory, providerID: choice.providerID, modelID: choice.modelID }) }}>{ar() ? "مراجعة المهمة" : "Review task"}</button>
      <Show when={review()}><p class="text-xs">{ar() ? "سيُرسل الهدف إلى النموذج المحدد وقد تُحسب تكاليف المزود. تبقى صلاحيات الأدوات بيد المحرك." : "The goal will be sent to the selected model; provider charges may apply. Engine permissions still apply."}</p><div class="flex gap-2"><button type="button" class={button} onClick={() => void launch()}>{ar() ? "ابدأ المهمة" : "Start task"}</button><button type="button" class={button} onClick={() => setReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div></Show>
      <button type="button" class={button} disabled={busy() || !props.directory()} onClick={() => void refresh()}>{ar() ? "تحديث المهام" : "Refresh tasks"}</button>
      <For each={runs()} fallback={<p class="text-xs">{ar() ? "لا توجد مهام ظاهرة" : "No tasks shown"}</p>}>{run => <div class="rounded-lg border border-v2-border-border-muted p-2 text-xs flex flex-col gap-1"><bdi>{run.title}</bdi><bdi>{run.id}</bdi><span>{run.outcome ?? (ar() ? "راجع المحادثة للحالة" : "See conversation for status")}</span><button type="button" class={button} disabled={busy()} onClick={() => setStop({ id: run.id, job: false })}>{ar() ? "طلب إيقاف المحادثة" : "Request session stop"}</button>
        <For each={jobs().filter(j => j.sessionID === run.id)}>{j => <div class="flex flex-wrap items-center gap-2"><bdi>{j.title ?? j.kind} · {j.status}</bdi><Show when={j.status === "running"}><button type="button" class={button} disabled={busy()} onClick={() => setStop({ id: j.id, job: true })}>{ar() ? "إيقاف العمل" : "Stop job"}</button></Show></div>}</For>
      </div>}</For>
      <Show when={stop()}><div class="flex gap-2"><button type="button" class={button} onClick={() => void cancel()}>{ar() ? "تأكيد الإيقاف" : "Confirm stop"}</button><button type="button" class={button} onClick={() => setStop(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div></Show>
      <p role="status" class="text-xs">{status()}</p>
    </div>
  </details>
}
