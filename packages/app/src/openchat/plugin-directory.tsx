import { createMemo, createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { showToast } from "@/shell/notifications/toast"
import { integrations, integrationConfig } from "./plugin-catalog"

export function OpenChatPluginDirectory() {
  const language = useLanguage()
  const platform = usePlatform()
  const ar = () => language.locale() === "ar"
  const [query, setQuery] = createSignal("")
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
  return (
    <details data-slot="openchat-plugin-directory" class="rounded-lg border border-v2-border-border-muted p-3">
      <summary class="cursor-pointer text-sm font-medium">{ar() ? "دليل الإضافات" : "Plugin directory"}</summary>
      <div class="mt-3 flex flex-col gap-2">
        <p class="text-xs leading-5 text-v2-text-text-muted">{ar() ? "اكتشف إضافات معروفة. الإعداد المنسوخ معطّل افتراضيًا، ولا يثبت الإضافة أو يربط حسابك. ادمجه في إعدادات OpenChat دون حذف الإعدادات الحالية، ثم استخدم إدارة MCP للمراجعة والتفعيل وتسجيل الدخول. لا تُرسل مفاتيح API في المحادثة." : "Discover popular integrations. Copied configuration is disabled by default and does not install or link an account. Merge it into OpenChat configuration without replacing existing settings, then use Manage MCP tools to review, enable and sign in. Never send API keys in chat."}</p>
        <input class="rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm" aria-label={ar() ? "البحث في الإضافات" : "Search integrations"} value={query()} onInput={(event) => setQuery(event.currentTarget.value)} />
        <For each={list()} fallback={<p class="text-xs">{ar() ? "لا توجد نتائج" : "No integrations found"}</p>}>{(item) => (
          <div class="flex flex-col gap-1 rounded-lg border border-v2-border-border-muted p-2">
            <span class="text-sm font-medium" dir="auto">{item.name}</span>
            <p class="text-xs text-v2-text-text-muted">{item.note[ar() ? "ar" : "en"]}</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" class={button} onClick={() => platform.openExternal(item.docs)}>{ar() ? "تعليمات الربط" : "Setup documentation"}</button>
              <Show when={integrationConfig(item)}>
                <button type="button" class={button} onClick={() => copyConfig(item)}>{ar() ? "نسخ إعداد MCP معطّل" : "Copy disabled MCP config"}</button>
              </Show>
            </div>
          </div>
        )}</For>
      </div>
    </details>
  )
}
