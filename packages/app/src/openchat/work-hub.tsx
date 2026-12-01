import { createEffect, createSignal, For, Show, onCleanup, untrack } from "solid-js"
import { Schema } from "effect"
import { Persistence } from "@/runtime/persistence/schema"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { useServerSDK } from "@/runtime/server/client"
import { useServer } from "@/runtime/server/current"
import { useTabs } from "@/shell/tabs/tabs"
import { useLanguage } from "@/runtime/i18n/language"
import { taskIDs, taskModelAvailable, taskModelKey, taskStarter, type TaskID } from "./task-models"

const Entry = Persistence.struct({ task: Schema.Literals(taskIDs), providerID: Schema.String, modelID: Schema.String })
const Presets = Persistence.struct({ items: Persistence.array(Entry) })
const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs disabled:opacity-50"
const field = "w-full rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"
type Job = { id: string; sessionID: string; kind: string; status: string; title?: string }
type Run = { id: string; title: string; outcome?: string; time: { updated: number }; running: boolean; approvals: number; model?: { id: string; providerID: string } }

export function OpenChatWorkHub(props: { directory: () => string | undefined }) {
  const sdk = useServerSDK()
  const server = useServer()
  const tabs = useTabs()
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const [presets, setPresets, , ready] = persisted({ ...Persist.serverGlobal(sdk.scope, "openchat.task-models.v1"), sync: true, syncAcrossViews: true }, Presets, { items: [] })
  const [task, setTask] = createSignal<TaskID>("work")
  const [goal, setGoal] = createSignal("")
  const [open, setOpen] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [status, setStatus] = createSignal("")
  const [runs, setRuns] = createSignal<Run[]>([])
  const [runQuery, setRunQuery] = createSignal("")
  const [runFilter, setRunFilter] = createSignal("all")
  const visibleRuns = () => runs().filter(run => (runFilter() === "all" || (runFilter() === "running" ? run.running : runFilter() === "approval" ? run.approvals > 0 : !run.running)) && (run.title + " " + run.id).toLowerCase().includes(runQuery().trim().toLowerCase())).sort((a,b) => b.time.updated - a.time.updated)
  const [jobs, setJobs] = createSignal<Job[]>([])
  type Choice = { id: string; providerID: string; name: string; capabilities: { tools: boolean; input: string[] }; limit: { context: number }; cost: { input: number; output: number }[] }
  const [choices, setChoices] = createSignal<Choice[]>([])
  async function loadChoices() {
    const directory = props.directory()
    if (!directory || busy()) return
    setBusy(true)
    try {
      const result = await sdk.api.model.list({ location: { directory }, types: ["chat"] })
      if (props.directory() === directory) setChoices(result.data.filter(m => m.enabled))
    } catch { setStatus(ar() ? "تعذر تحميل النماذج" : "Could not load models") }
    finally { setBusy(false) }
  }
  function saveChoice(key: string) {
    if (busy() || !ready()) return
    const model = choices().find(m => taskModelKey({ providerID: m.providerID, modelID: m.id }) === key)
    if (key && !model) return
    const rest = presets.items.filter(item => item.task !== task()).map(item => ({ ...item }))
    setPresets("items", model ? [...rest, { task: task(), providerID: model.providerID, modelID: model.id }] : rest)
    setReview(undefined)
  }
  const [continueRun, setContinueRun] = createSignal<Run>()
  const [followup, setFollowup] = createSignal("")
  const [report, setReport] = createSignal<{ id: string; text: string }>()
  async function readReport(run: Run) {
    const directory = props.directory()
    if (!directory || busy()) return
    setBusy(true)
    try {
      const session = await sdk.api.session.get({ sessionID: run.id })
      if (session.location.directory !== directory || directory !== props.directory()) throw Error("Workspace changed")
      const messages = await sdk.api.message.list({ sessionID: run.id, limit: 20, order: "desc", type: "assistant" })
      if (directory !== props.directory()) return
      const text = messages.data.filter(m => m.type === "assistant").flatMap(m => m.content.filter(p => p.type === "text").map(p => p.text)).join("\n\n").slice(0, 24000)
      setReport({ id: run.id, text })
    } catch { setStatus(ar() ? "تعذر قراءة سجل المهمة" : "Could not read task report") }
    finally { setBusy(false) }
  }
  function downloadReport() {
    const value = report()
    if (!value?.text) return
    const url = URL.createObjectURL(new Blob([value.text], {type:"text/plain;charset=utf-8"}))
    try { const link = document.createElement("a"); link.href=url; link.download="openchat-work-report.txt"; document.body.appendChild(link); link.click(); link.remove() }
    finally { URL.revokeObjectURL(url) }
  }
  async function resume() {
    const run = continueRun(), directory = props.directory(), text = followup().trim()
    if (!run || !directory || !text || !run.model || busy()) return
    setBusy(true)
    try {
      const session = await sdk.api.session.get({ sessionID: run.id })
      if (session.location.directory !== directory || directory !== props.directory() || session.model?.id !== run.model.id || session.model?.providerID !== run.model.providerID) throw Error("Task or model changed")
      const catalog = await sdk.api.model.list({ location: { directory }, types: ["chat"] })
      if (!catalog.data.some(m => m.enabled && m.id === run.model!.id && m.providerID === run.model!.providerID) || directory !== props.directory()) throw Error("Model unavailable")
      await sdk.api.session.prompt({ sessionID: run.id, text, delivery: "queue", resume: true })
      setContinueRun(undefined); setFollowup("")
      setStatus(ar() ? "أُضيفت رسالة الاستئناف إلى المهمة نفسها" : "Continuation queued in the same task")
    } catch { setStatus(ar() ? "تعذر الاستئناف دون تغيير النموذج" : "Could not continue without changing the model") }
    finally { setBusy(false); void refresh() }
  }
  const [review, setReview] = createSignal<{ directory: string; providerID: string; modelID: string; goal: string; task: TaskID }>()
  const [stop, setStop] = createSignal<{ id: string; job: boolean; directory: string | undefined; sessionID: string }>()
  const preferred = () => presets.items.find(item => item.task === task())
  const choiceKey = () => { const item = preferred(); return item ? taskModelKey(item) : "" }
  const choiceInfo = () => choices().find(m => taskModelKey({ providerID: m.providerID, modelID: m.id }) === choiceKey())
  const prefix = "OpenChat Work · "
  let generation = 0
  async function refresh() {
    const directory = props.directory()
    if (!directory || busy()) return
    const token = ++generation
    try {
      const sessions = await sdk.api.session.list({ directory, limit: 100 })
      const found = sessions.data.filter(s => s.location.directory === directory && (s.metadata?.openchatWork === true || s.title?.startsWith(prefix)))
      const [all, active, permissions] = await Promise.all([sdk.api.experimental.job.list(), sdk.api.session.active(), sdk.api.permission.request.list({ location: { directory } })])
      if (generation !== token || props.directory() !== directory) return
      setRuns(found.map(s => ({ id: s.id, title: s.title ?? s.id, outcome: s.outcome, time: s.time, model: s.model, running: !!active[s.id], approvals: permissions.data.filter(p => p.sessionID === s.id).length })))
      setJobs(all.filter(j => found.some(s => s.id === j.sessionID)))
    } catch { if (generation === token) setStatus(ar() ? "تعذر تحديث المهام" : "Could not refresh tasks") }
  }
  createEffect(() => {
    props.directory()
    ++generation
    setRuns([]); setJobs([]); setChoices([]); setReview(undefined); setStop(undefined); setContinueRun(undefined); setReport(undefined)
    if (!open()) return
    untrack(() => void refresh())
    const timer = setInterval(() => void refresh(), 5000)
    onCleanup(() => { clearInterval(timer); ++generation })
  })
  async function launch() {
    const directory = props.directory(), choice = preferred(), text = goal().trim(), kind = task()
    const approved = review()
    if (!directory || !choice || !text || busy() || !approved || approved.directory !== directory || approved.providerID !== choice.providerID || approved.modelID !== choice.modelID || approved.goal !== text || approved.task !== kind) return
    setBusy(true); setReview(undefined)
    let id: string | undefined
    try {
      const catalog = await sdk.api.model.list({ location: { directory }, types: ["chat"] })
      if (!taskModelAvailable(choice, catalog.data.filter(m => m.enabled).map(m => ({ id: m.id, provider: { id: m.providerID } })))) throw Error("Model unavailable")
      if (directory !== props.directory()) throw Error("Workspace changed")
      const model = { providerID: choice.providerID, id: choice.modelID }
      const session = await sdk.api.session.create({ location: { directory }, title: prefix + text.slice(0, 80), model, metadata: { openchatWork: true, task: kind } })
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
    if (!target || !target.directory || target.directory !== props.directory() || busy()) return
    setBusy(true); setStop(undefined)
    try {
      const session = await sdk.api.session.get({ sessionID: target.sessionID })
      if (session.location.directory !== target.directory || props.directory() !== target.directory || !(session.metadata?.openchatWork === true || session.title?.startsWith(prefix))) throw Error("Task scope changed")
      if (target.job) { const current = await sdk.api.experimental.job.list(); if (!current.some(j => j.id === target.id && j.sessionID === target.sessionID && j.status === "running") || props.directory() !== target.directory) throw Error("Job changed") }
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
      <button type="button" class={button} disabled={busy() || !props.directory()} onClick={() => void loadChoices()}>{ar() ? "تحميل نماذج المحادثة المتاحة" : "Load available chat models"}</button>
      <select class={field} disabled={busy() || !ready()} value={choiceKey()} onChange={e => saveChoice(e.currentTarget.value)}>
        <option value="" selected={!choiceKey()}>{ar() ? "دون نموذج مخصص" : "No preset"}</option>
        <Show when={preferred() && !choiceInfo()}><option value={choiceKey()} selected disabled>{preferred()?.providerID} / {preferred()?.modelID}</option></Show>
        <For each={choices()}>{model => <option value={taskModelKey({ providerID: model.providerID, modelID: model.id })} selected={choiceKey() === taskModelKey({ providerID: model.providerID, modelID: model.id })}>{model.providerID} / {model.name}</option>}</For>
      </select>
      <Show when={choiceInfo()}>{m => <div class="text-xs flex flex-col gap-1"><span>{ar() ? "سياق النموذج" : "Context"}: {m().limit.context}</span><span>{ar() ? "دعم الأدوات" : "Tool support"}: {m().capabilities.tools ? (ar() ? "نعم" : "Yes") : (ar() ? "غير معلن" : "Not advertised")}</span><Show when={m().cost.length > 0}><span>{ar() ? "تكلفة معلنة لكل مليون رمز، أول شريحة" : "Catalog price per million tokens, first tier"}: ${m().cost[0].input} / ${m().cost[0].output} USD</span></Show></div>}</Show>
      <p class="text-xs"><bdi>{preferred() ? preferred()!.providerID + " / " + preferred()!.modelID : (ar() ? "لا يوجد نموذج مخصص" : "No task model configured")}</bdi></p>
      <textarea class={field} rows={3} maxLength={16000} value={goal()} onInput={e => { setGoal(e.currentTarget.value); setReview(undefined) }} placeholder={ar() ? "هدف المهمة" : "Task goal"} />
      <button type="button" class={button} disabled={!ready() || !preferred() || !goal().trim() || !props.directory() || busy()} onClick={() => { const directory = props.directory(), choice = preferred(); if (directory && choice) setReview({ directory, providerID: choice.providerID, modelID: choice.modelID, goal: goal().trim(), task: task() }) }}>{ar() ? "مراجعة المهمة" : "Review task"}</button>
      <Show when={review()}>{approved => <><div class="rounded border border-v2-border-border-muted p-2 text-xs"><bdi>{approved().task} · {approved().providerID} / {approved().modelID}</bdi><pre dir="auto" class="max-h-32 overflow-auto whitespace-pre-wrap break-words">{approved().goal}</pre></div><p class="text-xs">{ar() ? "سيُرسل الهدف إلى النموذج المحدد وقد تُحسب تكاليف المزود. تبقى صلاحيات الأدوات بيد المحرك." : "The goal will be sent to the selected model; provider charges may apply. Engine permissions still apply."}</p><div class="flex gap-2"><button type="button" class={button} onClick={() => void launch()}>{ar() ? "ابدأ المهمة" : "Start task"}</button><button type="button" class={button} onClick={() => setReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div></>}</Show>
      <button type="button" class={button} disabled={busy() || !props.directory()} onClick={() => void refresh()}>{ar() ? "تحديث المهام" : "Refresh tasks"}</button>
      <div class="flex flex-wrap gap-2 text-xs"><span>{ar() ? "المهام" : "Tasks"}: {runs().length}</span><span>{ar() ? "تعمل" : "Running"}: {runs().filter(r=>r.running).length}</span><span>{ar() ? "تنتظر موافقة" : "Awaiting approval"}: {runs().filter(r=>r.approvals>0).length}</span></div>
      <input class={field} placeholder={ar() ? "بحث في المهام" : "Search tasks"} value={runQuery()} onInput={e=>setRunQuery(e.currentTarget.value)} />
      <select class={field} value={runFilter()} onChange={e=>setRunFilter(e.currentTarget.value)}><option value="all">{ar()?"الكل":"All"}</option><option value="running">{ar()?"قيد التنفيذ":"Running"}</option><option value="approval">{ar()?"بانتظار الموافقة":"Awaiting approval"}</option><option value="idle">{ar()?"غير نشط":"Not running"}</option></select>
      <For each={visibleRuns()} fallback={<p class="text-xs">{ar() ? "لا توجد مهام ظاهرة" : "No tasks shown"}</p>}>{run => <div class="rounded-lg border border-v2-border-border-muted p-2 text-xs flex flex-col gap-1"><bdi>{run.title}</bdi><bdi>{run.id}</bdi><span>{run.running ? (ar() ? "قيد التنفيذ" : "Running") : run.outcome ?? (ar() ? "خامل أو غير مكتمل" : "Idle or incomplete")}</span>
        <Show when={run.approvals > 0}><span>{ar() ? "طلبات موافقة معلقة" : "Pending approvals"}: {run.approvals}</span></Show>
        <div class="flex flex-wrap gap-2"><button type="button" class={button} onClick={() => tabs.previewSession({ server: server.key, sessionId: run.id })}>{ar() ? "فتح المحادثة والموافقات" : "Open conversation and approvals"}</button><button type="button" class={button} disabled={busy()} onClick={() => void readReport(run)}>{ar() ? "آخر المخرجات" : "Recent output"}</button><button type="button" class={button} disabled={busy() || !run.model} onClick={() => { setContinueRun(run); setFollowup("") }}>{ar() ? "متابعة المهمة" : "Continue task"}</button></div><button type="button" class={button} disabled={busy()} onClick={() => setStop({ id: run.id, job: false, directory: props.directory(), sessionID: run.id })}>{ar() ? "طلب إيقاف المحادثة" : "Request session stop"}</button>
        <For each={jobs().filter(j => j.sessionID === run.id)}>{j => <div class="flex flex-wrap items-center gap-2"><bdi>{j.title ?? j.kind} · {j.status}</bdi><Show when={j.status === "running"}><button type="button" class={button} disabled={busy()} onClick={() => setStop({ id: j.id, job: true, directory: props.directory(), sessionID: run.id })}>{ar() ? "إيقاف العمل" : "Stop job"}</button></Show></div>}</For>
      </div>}</For>
      <Show when={continueRun()}>{run => <section class="rounded-lg border border-v2-border-border-muted p-2 flex flex-col gap-2"><p class="text-xs">{ar() ? "متابعة المحادثة نفسها بالنموذج التالي؛ لا إعادة تشغيل تلقائية للأوامر السابقة." : "Continue the same conversation with this model; no automatic replay of previous commands."} <bdi>{run().model?.providerID} / {run().model?.id}</bdi></p><textarea class={field} rows={3} maxLength={16000} value={followup()} onInput={e => setFollowup(e.currentTarget.value)} /><div class="flex gap-2"><button type="button" class={button} disabled={busy() || !followup().trim()} onClick={() => void resume()}>{ar() ? "تأكيد المتابعة" : "Confirm continuation"}</button><button type="button" class={button} onClick={() => setContinueRun(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div></section>}</Show>
      <Show when={report()}>{value => <section class="rounded-lg border border-v2-border-border-muted p-2 text-xs"><bdi>{value().id}</bdi><pre class="max-h-72 overflow-auto whitespace-pre-wrap break-words" dir="auto">{value().text || (ar() ? "لا توجد مخرجات نصية حديثة" : "No recent text output")}</pre><button type="button" class={button} disabled={!value().text} onClick={downloadReport}>{ar() ? "تنزيل التقرير النصي" : "Download text report"}</button><button type="button" class={button} onClick={() => setReport(undefined)}>{ar() ? "إغلاق" : "Close"}</button></section>}</Show>
      <Show when={stop()}><div class="flex gap-2"><button type="button" class={button} onClick={() => void cancel()}>{ar() ? "تأكيد الإيقاف" : "Confirm stop"}</button><button type="button" class={button} onClick={() => setStop(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div></Show>
      <p role="status" class="text-xs">{status()}</p>
    </div>
  </details>
}
