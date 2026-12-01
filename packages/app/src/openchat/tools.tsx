import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { useData } from "@/runtime/server/current"
import { usePluginHost } from "@/runtime/plugin/host"
import { BuiltinCommand } from "@opencode/plugin/gui/builtin"
import { DialogMcp } from "@/providers/connect/mcp-dialog"
import type { ComposerModel } from "@/composer/model"
import { OpenChatDictation } from "./dictation"
import { OpenChatRecordAudio } from "./record-audio"
import { OpenChatPluginDirectory } from "./plugin-directory"
import { OpenChatSkillAuthor } from "./skill-author"
import { OpenChatWorkHub } from "./work-hub"
import { OpenChatArtifactStudio } from "./artifact-studio"
import { OpenChatMediaModels } from "./media-models"
import { OpenChatUtilities } from "./utilities"
import { OpenChatVoiceTurns } from "./voice-turns"

const catalog = [
  { name: "openchat_documents", aliases: ["documents"], en: "Documents & data", ar: "المستندات والبيانات" },
  { name: "openchat_search", aliases: ["search"], en: "Search & research", ar: "البحث والمصادر" },
  { name: "openchat_comfyui", aliases: ["comfyui"], en: "Images & video", ar: "الصور والفيديو" },
  { name: "openchat_python", aliases: [], en: "Python execution", ar: "تنفيذ Python" },
  { name: "openchat_speech", aliases: [], en: "Local transcription", ar: "تفريغ الصوت محليًا" },
  { name: "openchat_browser", aliases: [], en: "Browser", ar: "المتصفح" },
  { name: "openchat_device", aliases: [], en: "Windows device control", ar: "التحكم بجهاز Windows" },
]
const copy = {
  en: { title: "Tools & integrations", help: "Live status of configured tools for this workspace. Install optional tools using the project instructions. Connected does not guarantee the model can use a tool. Approvals remain controlled by the engine.", connected: "Connected", disabled: "Disabled", pending: "Connecting", failed: "Failed", needs_auth: "Sign-in required", missing: "Not configured", loading: "Loading tool status", error: "Could not retrieve tool status", manage: "Manage MCP tools", refresh: "Refresh status", noWorkspace: "Select an existing workspace first.", other: "Other configured tools" },
  ar: { title: "الأدوات والتكاملات", help: "حالة الأدوات المُعدّة لهذا المشروع. ثبّت الأدوات الاختيارية وفق تعليمات المشروع. الاتصال لا يضمن دعم النموذج للأداة. تبقى الموافقات تحت تحكم المحرك.", connected: "متصل", disabled: "معطّل", pending: "جارٍ الاتصال", failed: "فشل الاتصال", needs_auth: "يتطلب تسجيل دخول", missing: "غير مُعدّ", loading: "جارٍ تحميل حالة الأدوات", error: "تعذر تحميل حالة الأدوات", manage: "إدارة أدوات MCP", refresh: "تحديث الحالة", noWorkspace: "اختر مساحة عمل موجودة أولًا.", other: "أدوات أخرى مُعدّة" },
}
const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs hover:bg-v2-overlay-simple-overlay-hover disabled:opacity-50 focus-visible:-outline-offset-2"

export function OpenChatTools(props: { directory: () => string | undefined; composer?: ComposerModel }) {
  const language = useLanguage()
  const dialog = useDialog()
  const data = useData()
  const host = usePluginHost()
  const nativeCommand = (plugin: string, id: string) => host.items(BuiltinCommand).find(item => item.plugin === plugin && item.value.id === id && item.value.enabled !== false)?.value
  const ar = () => language.locale() === "ar"
  const labels = () => copy[language.locale() === "ar" ? "ar" : "en"]
  const [opened, setOpened] = createSignal(false)
  const [state, setState] = createSignal<"idle" | "loading" | "error" | "ready">("idle")
  let request = 0

  function refresh(directory: string) {
    const id = ++request
    setState("loading")
    data.location.mcp.server.invalidate({ directory })
    void data.location.mcp.server.sync({ directory }).then(
      () => { if (id === request && props.directory() === directory) setState("ready") },
      () => { if (id === request && props.directory() === directory) setState("error") },
    )
  }

  createEffect(() => {
    const directory = props.directory()
    if (opened() && directory) refresh(directory)
  })

  const servers = createMemo(() => {
    const directory = props.directory()
    return directory ? data.location.mcp.server.list({ directory }) : undefined
  })
  const rows = createMemo(() => catalog.map((item) => ({
    ...item,
    server: servers()?.find((server) => server.name === item.name) ??
      servers()?.find((server) => item.aliases.includes(server.name)),
  })))
  const other = () => (servers() ?? []).filter((server) => !catalog.some((item) => item.name === server.name || item.aliases.includes(server.name)))
  function manage() {
    const directory = props.directory()
    if (directory) void dialog.show(() => <DialogMcp directory={directory} />)
  }
  const status = (value: keyof ReturnType<typeof labels>) => labels()[value]

  return (
    <details data-slot="openchat-tools" class="rounded-lg border border-v2-border-border-muted p-3" onToggle={(event) => setOpened(event.currentTarget.open)}>
      <summary class="cursor-pointer text-sm font-medium">{labels().title}</summary>
      <section aria-label={labels().title} class="mt-3 flex flex-col gap-3">
        <p class="text-xs leading-5 text-v2-text-text-muted">{labels().help}</p>
        <div class="flex flex-wrap gap-2"><button type="button" class={button} onClick={() => void dialog.push(() => <OpenChatRecordAudio />)}>{language.locale() === "ar" ? "تسجيل الصوت محليًا" : "Record audio locally"}</button><Show when={props.composer}>{composer => <button type="button" class={button} onClick={() => void dialog.push(() => <OpenChatDictation composer={composer()} />)}>{ar() ? "إملاء محلي" : "On-device dictation"}</button>}</Show></div>
        <button type="button" class={button + " self-start"} disabled={!props.directory()} onClick={() => void dialog.push(() => <OpenChatVoiceTurns directory={props.directory} />)}>
          {ar() ? "محادثة صوتية بالتناوب" : "Turn-based voice chat"}
        </button>
        <section class="rounded-lg border border-v2-border-border-muted p-3 flex flex-col gap-2">
          <span class="text-sm font-medium">{ar() ? "المتصفح والملفات الأصلية" : "Native browser and files"}</span>
          <p class="text-xs">{ar() ? "استخدم متصفح OpenCode المدمج في تطبيق سطح المكتب، وعارض ملفات Word وExcel وPowerPoint من مستعرض الملفات. افتح محادثة أولًا؛ متصفح Playwright MCP اختياري ومنفصل." : "Use OpenCode's native desktop browser and the Word, Excel and PowerPoint viewers in its file browser. Open a conversation first; optional Playwright MCP is separate."}</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" class={button} disabled={!nativeCommand("browser", "open")} onClick={() => nativeCommand("browser", "open")?.run()}>{ar() ? "فتح المتصفح المدمج" : "Open native browser"}</button>
            <button type="button" class={button} disabled={!nativeCommand("file", "browse")} onClick={() => nativeCommand("file", "browse")?.run()}>{ar() ? "فتح ملفات Office ومساحة العمل" : "Open Office and workspace files"}</button>
          </div>
        </section>
        <OpenChatUtilities />
        <OpenChatSkillAuthor directory={props.directory} />
        <OpenChatWorkHub directory={props.directory} />
        <OpenChatArtifactStudio directory={props.directory} />
        <OpenChatMediaModels directory={props.directory} />
        <OpenChatPluginDirectory directory={props.directory} onAdded={() => { const directory = props.directory(); if (directory) refresh(directory) }} />
        <Show when={props.directory()} fallback={<p class="text-xs">{labels().noWorkspace}</p>}>
          <div class="flex flex-wrap gap-2">
            <button type="button" class={button} onClick={manage}>{labels().manage}</button>
            <button type="button" class={button} disabled={state() === "loading"} onClick={() => { const directory = props.directory(); if (directory) refresh(directory) }}>{labels().refresh}</button>
          </div>
          <Show when={state() === "error"}><p role="alert" class="text-xs">{labels().error}</p></Show>
          <Show when={state() === "loading" || state() === "idle"}><p role="status" class="text-xs">{labels().loading}</p></Show>
          <Show when={state() === "ready" && servers() !== undefined}>
            <div class="grid grid-cols-1 @min-[500px]:grid-cols-2 gap-2">
              <For each={rows()}>{(item) => (
                <div class="flex min-w-0 flex-col gap-1 rounded-lg border border-v2-border-border-muted p-2">
                  <span class="text-xs font-medium">{language.locale() === "ar" ? item.ar : item.en}</span>
                  <span dir="ltr" class="break-all text-xs text-v2-text-text-muted">{item.server?.name ?? item.name}</span>
                  <span class="text-xs">{status(item.server?.status.status ?? "missing")}</span>
                </div>
              )}</For>
            </div>
            <Show when={other().length > 0}>
              <p class="text-xs font-medium">{labels().other}</p>
              <For each={other()}>{(server) => <div class="flex justify-between gap-2 text-xs"><span dir="auto">{server.name}</span><span>{status(server.status.status)}</span></div>}</For>
            </Show>
          </Show>
        </Show>
      </section>
    </details>
  )
}
