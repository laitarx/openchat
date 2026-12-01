import { createMemo, createSignal, For, Show } from "solid-js"
import { useServerSDK } from "@/runtime/server/client"
import { useData } from "@/runtime/server/current"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { showToast } from "@/shell/notifications/toast"
import { integrations, integrationConfig, integrationServerName, customIntegration, managedRemoteRegistration, type Integration } from "./plugin-catalog"

export function OpenChatPluginDirectory(props: { directory: () => string | undefined; onAdded: () => void }) {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const data = useData()
  const [pending, setPending] = createSignal<string>()
  const [review, setReview] = createSignal<{ item: Integration; directory: string }>()
  const ar = () => language.locale() === "ar"
  type Saved = { name: string; url: string; path: string; disabled: boolean }
  const [saved, setSaved] = createSignal<Saved[]>([])
  const [savedDirectory, setSavedDirectory] = createSignal<string>()
  const [manageReview, setManageReview] = createSignal<{ item: Saved; action: "enable" | "disable" | "remove" }>()
  async function loadSaved() {
    const directory = props.directory()
    if (!directory || pending()) return
    setPending("saved-list")
    setSaved([])
    setSavedDirectory(undefined)
    setManageReview(undefined)
    try {
      const entries = await sdk.api.config.get({ location: { directory } })
      const result: Saved[] = []
      for (const entry of entries) {
        if (entry.type !== "document" || !entry.path) continue
        for (const [name, config] of Object.entries(entry.info.mcp?.servers ?? {})) {
          const managed = managedRemoteRegistration(name, config)
          if (managed) result.push({ ...managed, path: entry.path })
        }
      }
      if (directory !== props.directory()) return
      setSaved(result)
      setSavedDirectory(directory)
    } catch {
      showToast({ variant: "error", title: ar() ? "تعذر قراءة الإعدادات" : "Could not read saved configuration" })
    } finally { setPending(undefined) }
  }
  async function manageSaved() {
    const target = manageReview()
    if (!target || pending() || savedDirectory() !== props.directory()) return
    setPending(target.item.name)
    try {
      await sdk.api.experimental.config.update({ openchat_mcp_manage: { ...target.item, action: target.action } })
      setManageReview(undefined)
      showToast({ title: ar() ? "حُفظ تغيير الإعداد؛ حدّث حالة الاتصال. لا يُلغى تفويض الحساب تلقائيًا." : "Configuration change saved; refresh connection status. Account authorization is not automatically revoked." })
      props.onAdded()
    } catch {
      showToast({ variant: "error", title: ar() ? "تعذر التغيير؛ الإعداد ليس عامًا أو تغير منذ المراجعة" : "Change refused; configuration is not global or changed since review" })
    } finally { setPending(undefined); await loadSaved() }
  }
  type Account = { id: string; integrationID: string; integration: string; label: string; method: string }
  const [accounts, setAccounts] = createSignal<Account[]>([])
  const [accountDirectory, setAccountDirectory] = createSignal<string>()
  const [revoke, setRevoke] = createSignal<Account>()
  async function loadAccounts() {
    const directory = props.directory()
    if (!directory || pending()) return
    setPending("accounts"); setAccounts([]); setRevoke(undefined); setAccountDirectory(undefined)
    try {
      const servers = await sdk.api.mcp.list({ location: { directory } })
      const ids = new Set(servers.data.map(s => s.integrationID).filter(Boolean))
      const list = await sdk.api.integration.list({ location: { directory } })
      if (directory !== props.directory()) return
      setAccounts(list.data.filter(i => ids.has(i.id)).flatMap(i => i.connections.flatMap(c => c.type === "credential" ? [{ id: c.id, integrationID: i.id, integration: i.name, label: c.label, method: c.method }] : [])))
      setAccountDirectory(directory)
    } catch { showToast({ variant: "error", title: ar() ? "تعذر تحميل الحسابات" : "Could not load accounts" }) }
    finally { setPending(undefined) }
  }
  async function removeAccount() {
    const target = revoke(), directory = props.directory()
    if (!target || !directory || directory !== accountDirectory() || pending()) return
    setPending(target.id)
    try {
      const integration = await sdk.api.integration.get({ integrationID: target.integrationID, location: { directory } })
      if (directory !== props.directory() || !integration.data.connections.some(c => c.type === "credential" && c.id === target.id && c.label === target.label)) throw Error("Connection changed")
      await sdk.api.credential.remove({ credentialID: target.id })
      setRevoke(undefined)
      showToast({ title: ar() ? "طُلب فصل الحساب عبر المحرك؛ تحقق أيضًا من تفويض المزود" : "Account removal requested through engine; also check provider authorization" })
      props.onAdded()
    } catch { showToast({ variant: "error", title: ar() ? "تعذر فصل الحساب" : "Could not remove account" }) }
    finally { setPending(undefined); await loadAccounts() }
  }
  const [runtime, setRuntime] = createSignal<{name:string; status:string}[]>([])
  const [runtimeDirectory, setRuntimeDirectory] = createSignal<string>()
  async function loadRuntime() {
    const directory = props.directory()
    if (!directory || pending()) return
    setPending("runtime"); setRuntime([]); setRuntimeDirectory(undefined)
    try {
      const location = {directory}
      data.location.mcp.server.invalidate(location)
      await data.location.mcp.server.sync(location)
      if (directory !== props.directory()) return
      const list = data.location.mcp.server.list(location)
      if (!list) throw Error("Unavailable")
      setRuntime(list.map(item => ({ name: item.name, status: item.status.status })))
      setRuntimeDirectory(directory)
    } catch { showToast({ variant: "error", title: ar() ? "تعذر تحميل حالة الاتصال" : "Could not load connection status" }) }
    finally { setPending(undefined) }
  }
  const [query, setQuery] = createSignal("")
  const [category, setCategory] = createSignal("all")
  const [customName, setCustomName] = createSignal("")
  const [customUrl, setCustomUrl] = createSignal("")
  const custom = createMemo(() => customIntegration(customName(), customUrl()))
  const list = createMemo(() => {
    const term = query().trim().toLowerCase()
    return integrations.filter((item) => (category() === "all" || item.category === category()) && (!term || [item.name, item.category, item.note.en, item.note.ar].some((value) => value.toLowerCase().includes(term))))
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
        <details class="rounded-lg border border-v2-border-border-muted p-2"><summary class="cursor-pointer text-xs font-medium">{ar() ? "حالة الإضافات الفعلية" : "Live integration status"}</summary><button type="button" class={button} disabled={!!pending() || !props.directory()} onClick={() => void loadRuntime()}>{ar() ? "تحديث من المحرك" : "Refresh from engine"}</button><Show when={runtimeDirectory() && runtimeDirectory() === props.directory()}><For each={runtime()} fallback={<p class="text-xs">{ar() ? "لا توجد إضافات" : "No registered servers"}</p>}>{item => <p class="text-xs"><bdi>{item.name}</bdi> · {item.status}</p>}</For></Show></details>
        <details class="rounded-lg border border-v2-border-border-muted p-2">
          <summary class="cursor-pointer text-xs font-medium">{ar() ? "إدارة الإعدادات الدائمة" : "Manage saved registrations"}</summary>
          <div class="mt-2 flex flex-col gap-2">
            <p class="text-xs">{ar() ? "تغيير الإعداد العام يؤثر في جميع مشاريع الخادم. الإعدادات الأخرى محمية. الحذف لا يلغي تفويض الحساب لدى المزود." : "Global changes affect every project on this server. Other configurations are protected. Removal does not revoke provider account authorization."}</p>
            <button type="button" class={button} disabled={!props.directory() || !!pending()} onClick={() => void loadSaved()}>{ar() ? "تحميل الإعدادات المحفوظة" : "Load saved registrations"}</button>
            <Show when={savedDirectory() && savedDirectory() === props.directory()}>
              <For each={saved()} fallback={<p class="text-xs">{ar() ? "لا توجد تسجيلات مطابقة" : "No matching registrations"}</p>}>{(item) => (
                <div class="flex flex-col gap-1 rounded-lg border border-v2-border-border-muted p-2 text-xs">
                  <bdi>{item.name}</bdi><bdi class="break-all">{item.path}</bdi>
                  <span>{item.disabled ? (ar() ? "معطّل في الإعداد" : "Disabled in config") : (ar() ? "مفعّل في الإعداد" : "Enabled in config")}</span>
                  <div class="flex flex-wrap gap-2">
                    <button type="button" class={button} disabled={!!pending()} onClick={() => setManageReview({ item, action: item.disabled ? "enable" : "disable" })}>{item.disabled ? (ar() ? "تفعيل دائم" : "Enable persistently") : (ar() ? "تعطيل دائم" : "Disable persistently")}</button>
                    <button type="button" class={button} disabled={!!pending() || !item.disabled} onClick={() => setManageReview({ item, action: "remove" })}>{ar() ? "حذف الإعداد" : "Remove registration"}</button>
                  </div>
                </div>
              )}</For>
              <Show when={manageReview()}>{(target) => (
                <section class="rounded-lg border border-v2-border-border-muted p-2 text-xs flex flex-col gap-2">
                  <bdi>{target().item.name} — {target().action}</bdi>
                  <bdi class="break-all">{target().item.url}</bdi>
                  <p>{ar() ? "راجع التغيير الدائم لجميع المشاريع قبل التأكيد. قد يبدأ الاتصال عند التفعيل." : "Review the persistent change for all projects before confirming. Enabling may start a connection."}</p>
                  <div class="flex gap-2"><button type="button" class={button} disabled={!!pending()} onClick={() => void manageSaved()}>{ar() ? "تأكيد التغيير الدائم" : "Confirm persistent change"}</button>
                  <button type="button" class={button} disabled={!!pending()} onClick={() => setManageReview(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div>
                </section>
              )}</Show>
            </Show>
          </div>
        </details>
        <details class="rounded-lg border border-v2-border-border-muted p-2"><summary class="cursor-pointer text-xs font-medium">{ar() ? "حسابات الإضافات وتفويضاتها" : "Plugin accounts and authorizations"}</summary>
          <div class="mt-2 flex flex-col gap-2 text-xs"><p>{ar() ? "يعرض أسماء الحسابات فقط؛ فصل الحساب قد يؤثر في جميع مشاريع الخادم. لا يعرض مفاتيح الدخول." : "Only account labels are shown. Removing an account may affect all server projects. Secrets are not displayed."}</p>
            <button type="button" class={button} disabled={!!pending() || !props.directory()} onClick={() => void loadAccounts()}>{ar() ? "تحميل الحسابات المرتبطة" : "Load connected accounts"}</button>
            <Show when={accountDirectory() && accountDirectory() === props.directory()}>
              <For each={accounts()} fallback={<p>{ar() ? "لا توجد حسابات محفوظة ظاهرة" : "No saved accounts shown"}</p>}>{account => <div class="flex flex-wrap gap-2 items-center"><bdi>{account.integration} · {account.label} · {account.method}</bdi><button type="button" class={button} disabled={!!pending()} onClick={() => setRevoke(account)}>{ar() ? "فصل الحساب" : "Remove account"}</button></div>}</For>
              <Show when={revoke()}>{target => <div class="rounded-lg border border-v2-border-border-muted p-2"><p>{ar() ? "تأكيد حذف بيانات الاعتماد لهذا الحساب من الخادم. راجع المزود لإلغاء التفويض المتبقي." : "Confirm removal of this account credential from the server. Check the provider for remaining authorization."} <bdi>{target().integration} / {target().label}</bdi></p><div class="flex gap-2"><button type="button" class={button} disabled={!!pending()} onClick={() => void removeAccount()}>{ar() ? "تأكيد الفصل" : "Confirm removal"}</button><button type="button" class={button} onClick={() => setRevoke(undefined)}>{ar() ? "إلغاء" : "Cancel"}</button></div></div>}</Show>
            </Show>
          </div></details>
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
        <select class="rounded-lg border border-v2-border-border-muted p-2 text-xs" value={category()} onChange={e => setCategory(e.currentTarget.value)}><option value="all">{ar() ? "كل الفئات" : "All categories"}</option><For each={[...new Set(integrations.map(item => item.category))]}>{item => <option value={item}>{item}</option>}</For></select>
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
