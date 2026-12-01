import { createMemo, createSignal, For, Show } from "solid-js"
import { useServerSDK } from "@/runtime/server/client"
import { useData } from "@/runtime/server/current"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { showToast } from "@/shell/notifications/toast"
import { integrations, integrationConfig, integrationServerName, customIntegration, type Integration } from "./plugin-catalog"

export function OpenChatPluginDirectory(props: { directory: () => string | undefined; onAdded: () => void }) {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const data = useData()
  const [pending, setPending] = createSignal<string>()
  const [review, setReview] = createSignal<{ item: Integration; directory: string }>()
  const ar = () => language.locale() === "ar"
  const [query, setQuery] = createSignal("")
  const [customName, setCustomName] = createSignal("")
  const [customUrl, setCustomUrl] = createSignal("")
  const custom = createMemo(() => customIntegration(customName(), customUrl()))
  const list = createMemo(() => {
    const term = query().trim().toLowerCase()
    return integrations.filter((item) => !term || [item.name, item.category, item.note.en, item.note.ar].some((value) => value.toLowerCase().includes(term)))
  })
  const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-xs hover:bg-v2-overlay-simple-overlay-hover"
  function copyConfig(item: (typeof integrations)[number]) {
    const config = integrationConfig(item)
    if (!config) return
    const text = JSON.stringify(config, null, 2)
    void (platform.writeClipboardText?.(text) ?? navigator.clipboard.writeText(text)).then(
      () => showToast({ title: ar() ? "نُسخ إعداد معطّل؛ ادمجه مع ملف الإعدادات ثم راجع الأذونات" : "Disabled config copied; merge into configuration and review permissions" }),
      () => showToast({ variant: "error", title: ar() ? "تعذر النسخ" : "Copy failed" }),
    )
  }
  async function addDisabled(persistent = false) {
    const target = review()
    if (!target || pending() || target.directory !== props.directory()) return
    const name = integrationServerName(target.item)
    const config = integrationConfig(target.item)?.mcp.servers[name]
    if (!config) return
    setPending(name)
    try {
      const location = { directory: target.directory }
      data.location.mcp.server.invalidate(location)
      await data.location.mcp.server.sync(location)
      if (target.directory !== props.directory()) throw new Error("Workspace changed")
      const servers = data.location.mcp.server.list(location)
      if (!servers || servers.some((server) => server.name === name)) throw new Error("Existing or unavailable server list")
      if (persistent) {
        await sdk.api.experimental.config.update({ openchat_mcp_add: { name, url: config.url } })
        // Configuration watchers are asynchronous. A successful write is not proof of connection.
        setReview(undefined)
        props.onAdded()
        showToast({ title: ar() ? "حُفظ الإعداد معطّلًا على الخادم؛ حدّث الحالة قبل التفعيل" : "Disabled configuration saved on server; refresh status before enabling" })
        return
      }
      await sdk.api.experimental.mcp.add({ server: name, location, config })
      data.location.mcp.server.invalidate(location)
      await data.location.mcp.server.sync(location)
      if (data.location.mcp.server.list(location)?.find((server) => server.name === name)?.status.status !== "disabled") throw new Error("Disabled registration was not confirmed")
      if (target.directory === props.directory()) props.onAdded()
      setReview(undefined)
      showToast({ title: ar() ? "أُضيفت الإضافة معطّلة مؤقتًا؛ راجع الصلاحيات قبل التفعيل" : "Added disabled for this runtime; review permissions before enabling" })
    } catch {
      showToast({ variant: "error", title: ar() ? "تعذرت الإضافة؛ تحقق من مساحة العمل والإضافات الموجودة" : "Could not add; check workspace and existing integrations" })
    } finally { setPending(undefined) }
  }
  return (
    <details data-slot="openchat-plugin-directory" class="rounded-lg border border-v2-border-border-muted p-3">
      <summary class="cursor-pointer text-sm font-medium">{ar() ? "دليل الإضافات" : "Plugin directory"}</summary>
      <div class="mt-3 flex flex-col gap-2">
        <p class="text-xs leading-5 text-v2-text-text-muted">{ar() ? "اكتشف إضافات معروفة. الإعداد المنسوخ معطّل افتراضيًا، ولا يثبت الإضافة أو يربط حسابك. ادمجه في إعدادات OpenChat دون حذف الإعدادات الحالية، ثم استخدم إدارة MCP للمراجعة والتفعيل وتسجيل الدخول. لا تُرسل مفاتيح API في المحادثة." : "Discover popular integrations. Copied configuration is disabled by default and does not install or link an account. Merge it into OpenChat configuration without replacing existing settings, then use Manage MCP tools to review, enable and sign in. Never send API keys in chat."}</p>
        <Show when={review()}>{(target) => (
          <section class="rounded-lg border border-v2-border-border-muted p-2 text-xs flex flex-col gap-2">
            <p>{ar() ? "مراجعة إضافة مؤقتة معطّلة. لا تُمنح صلاحيات أو يُربط حساب تلقائيًا. الإضافة المؤقتة قد تختفي بعد إعادة التشغيل. الحفظ الدائم يكتب إعداد الخادم لجميع مشاريعه، معطّلًا." : "Review disabled runtime addition. No permissions or account link are granted automatically. Temporary registration may disappear after restart. Global save writes the server's configuration for all its projects, still disabled."}</p>
            <bdi>{target().item.name} — {target().item.url}</bdi>
            <bdi>{target().directory}</bdi>
            <div class="flex flex-wrap gap-2">
              <button type="button" class={button} disabled={!!pending() || target().directory !== props.directory()} onClick={() => void addDisabled()}>{ar() ? "تأكيد الإضافة المعطّلة" : "Confirm disabled addition"}</button>
              <button type="button" class={button} disabled={!!pending() || target().directory !== props.directory()} onClick={() => void addDisabled(true)}>{ar() ? "حفظ معطّل دائمًا على هذا الخادم" : "Save disabled globally on this server"}</button>
              <button type="button" class={button} disabled={!!pending()} onClick={() => setReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button>
            </div>
          </section>
        )}</Show>
        <details class="rounded-lg border border-v2-border-border-muted p-2">
          <summary class="cursor-pointer text-xs font-medium">{ar() ? "إضافة MCP مخصص" : "Add custom MCP"}</summary>
          <div class="mt-2 flex flex-col gap-2">
            <p class="text-xs">{ar() ? "اكتب اسمًا فريدًا بالإنجليزية وعنوان HTTPS من ناشر تثق به. لا تضع رموز الدخول أو الأسرار في الرابط. الإضافة لن تتصل تلقائيًا." : "Enter a unique ASCII name and an HTTPS endpoint from a trusted publisher. Do not include credentials or tokens in the URL. Registration does not connect automatically."}</p>
            <label class="flex flex-col gap-1 text-xs">
              {ar() ? "اسم الخادم" : "Server name"}
              <input class="rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2" dir="ltr" maxLength={40} value={customName()} onInput={(event) => setCustomName(event.currentTarget.value)} />
            </label>
            <label class="flex flex-col gap-1 text-xs">
              {ar() ? "عنوان MCP" : "MCP endpoint"}
              <input class="rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2" dir="ltr" maxLength={500} value={customUrl()} onInput={(event) => setCustomUrl(event.currentTarget.value)} />
            </label>
            <div class="flex flex-wrap gap-2">
              <button type="button" class={button} disabled={!custom() || !props.directory() || !!pending()} onClick={() => { const item = custom(); const directory = props.directory(); if (item && directory) setReview({ item, directory }) }}>{ar() ? "مراجعة الإضافة" : "Review custom server"}</button>
              <button type="button" class={button} disabled={!custom()} onClick={() => { const item = custom(); if (item) copyConfig(item) }}>{ar() ? "نسخ الإعداد المعطّل" : "Copy disabled configuration"}</button>
            </div>
          </div>
        </details>
        <input class="rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm" aria-label={ar() ? "البحث في الإضافات" : "Search integrations"} value={query()} onInput={(event) => setQuery(event.currentTarget.value)} />
        <For each={list()} fallback={<p class="text-xs">{ar() ? "لا توجد نتائج" : "No integrations found"}</p>}>{(item) => (
          <div class="flex flex-col gap-1 rounded-lg border border-v2-border-border-muted p-2">
            <span class="text-sm font-medium" dir="auto">{item.name}</span>
            <p class="text-xs text-v2-text-text-muted">{item.note[ar() ? "ar" : "en"]}</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" class={button} onClick={() => platform.openExternal(item.docs)}>{ar() ? "تعليمات الربط" : "Setup documentation"}</button>
              <Show when={integrationConfig(item)}>
                <button type="button" class={button} disabled={!props.directory() || !!pending()} onClick={() => { const directory = props.directory(); if (directory) setReview({ item, directory }) }}>{ar() ? "إضافة مؤقتة" : "Add for this runtime"}</button>
                <button type="button" class={button} onClick={() => copyConfig(item)}>{ar() ? "نسخ إعداد MCP معطّل" : "Copy disabled MCP config"}</button>
              </Show>
            </div>
          </div>
        )}</For>
      </div>
    </details>
  )
}
