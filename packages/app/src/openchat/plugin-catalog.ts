export type Integration = {
  id: string
  name: string
  category: "work" | "developer" | "creative" | "local"
  docs: string
  url?: string
  note: { en: string; ar: string }
}

export const integrations: readonly Integration[] = [
  { id: "github", name: "GitHub", category: "developer", docs: "https://github.com/github/github-mcp-server", url: "https://api.githubcopilot.com/mcp/", note: { en: "Repositories, issues and pull requests", ar: "المستودعات والمشكلات وطلبات الدمج" } },
  { id: "notion", name: "Notion", category: "work", docs: "https://developers.notion.com/docs/mcp", url: "https://mcp.notion.com/mcp", note: { en: "Workspace pages and notes", ar: "صفحات العمل والملاحظات" } },
  { id: "linear", name: "Linear", category: "work", docs: "https://linear.app/docs/mcp", url: "https://mcp.linear.app/mcp", note: { en: "Project issues and planning", ar: "مهام المشاريع والتخطيط" } },
  { id: "atlassian", name: "Jira & Confluence", category: "work", docs: "https://atlassian.github.io/atlassian-mcp-server/", url: "https://mcp.atlassian.com/v2/mcp", note: { en: "Project and knowledge management; follow current provider setup", ar: "إدارة المشاريع والمعرفة؛ اتبع إعدادات المزود الحالية" } },
  { id: "slack", name: "Slack", category: "work", docs: "https://docs.slack.dev/ai/slack-mcp-server/", note: { en: "Workspace communication; app approval may be required", ar: "تواصل الفريق؛ قد يلزم اعتماد التطبيق" } },
  { id: "google_workspace", name: "Google Workspace", category: "work", docs: "https://developers.google.com/workspace/guides/configure-mcp-servers", note: { en: "Drive, Gmail, Docs, Sheets, Calendar; configure authorized connector", ar: "Drive وGmail والمستندات والجداول والتقويم؛ يتطلب موصلًا مصرحًا" } },
  { id: "microsoft365", name: "Microsoft 365", category: "work", docs: "https://learn.microsoft.com/en-us/microsoft-365/", note: { en: "Outlook, OneDrive, Teams and Office; configure authorized connector", ar: "Outlook وOneDrive وTeams وOffice؛ يتطلب موصلًا مصرحًا" } },
  { id: "supabase", name: "Supabase", category: "developer", docs: "https://supabase.com/docs/guides/ai-tools/mcp", url: "https://mcp.supabase.com/mcp?read_only=true", note: { en: "Database tools; start read-only, scope to a project", ar: "أدوات قواعد البيانات؛ ابدأ بالقراءة فقط وحدد المشروع" } },
  { id: "vercel", name: "Vercel", category: "developer", docs: "https://vercel.com/docs/agent-resources/vercel-mcp", url: "https://mcp.vercel.com", note: { en: "Deployments and projects", ar: "المشاريع وعمليات النشر" } },
  { id: "cloudflare", name: "Cloudflare", category: "developer", docs: "https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/", url: "https://mcp.cloudflare.com/mcp", note: { en: "Cloud, DNS and developer tools; choose a scoped server", ar: "السحابة وDNS وأدوات التطوير؛ اختر خادمًا محدد الصلاحيات" } },
  { id: "stripe", name: "Stripe", category: "work", docs: "https://github.com/stripe/ai/blob/main/tools/modelcontextprotocol/README.md", url: "https://mcp.stripe.com", note: { en: "Payments; use test mode and review financial permissions", ar: "المدفوعات؛ استخدم الوضع التجريبي وراجع الصلاحيات المالية" } },
  { id: "figma", name: "Figma", category: "creative", docs: "https://developers.figma.com/docs/figma-mcp-server/", url: "https://mcp.figma.com/mcp", note: { en: "Designs and design-to-code", ar: "التصاميم وتحويلها إلى كود" } },
  { id: "canva", name: "Canva", category: "creative", docs: "https://www.canva.dev/docs/apps/mcp/access/", url: "https://api.canva.com/connect/v1/mcp", note: { en: "Designs; provider app registration may be required", ar: "التصاميم؛ قد يلزم تسجيل تطبيق لدى المزود" } },
  { id: "playwright", name: "Playwright", category: "local", docs: "https://playwright.dev/mcp/installation", note: { en: "Browser automation; use the reviewed local browser setup", ar: "التحكم بالمتصفح؛ استخدم إعداد المتصفح المحلي المراجع" } },
  { id: "filesystem", name: "Filesystem MCP", category: "local", docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem", note: { en: "Restricted file roots; native workspace tools also available", ar: "مسارات ملفات محددة؛ تتوفر أيضًا أدوات مساحة العمل الأصلية" } },
  { id: "sentry", name: "Sentry", category: "developer", docs: "https://mcp.sentry.dev/", url: "https://mcp.sentry.dev/mcp", note: { en: "Errors and project monitoring", ar: "الأخطاء ومراقبة المشاريع" } },
  { id: "context7", name: "Context7", category: "developer", docs: "https://context7.com/docs/installation", url: "https://mcp.context7.com/mcp", note: { en: "Current library documentation; provider auth may be required", ar: "توثيق المكتبات؛ قد تلزم مصادقة المزود" } },
  { id: "huggingface", name: "Hugging Face", category: "developer", docs: "https://huggingface.co/docs/hub/agents-mcp", url: "https://huggingface.co/mcp", note: { en: "Models, datasets and papers", ar: "النماذج والبيانات والأبحاث" } },
  { id: "asana", name: "Asana", category: "work", docs: "https://developers.asana.com/docs/connecting-mcp-clients-to-asanas-v2-server", note: { en: "Project tasks; registered OAuth client required", ar: "مهام المشاريع؛ يلزم عميل OAuth مسجل" } },
  { id: "google_drive", name: "Google Drive", category: "work", docs: "https://developers.google.com/workspace/drive/api/guides/configure-mcp-server", note: { en: "Drive files; set up Google OAuth client first", ar: "ملفات Drive؛ أعد عميل Google OAuth أولًا" } },
  { id: "elevenlabs_agents", name: "ElevenLabs Agents", category: "creative", docs: "https://elevenlabs.io/docs/eleven-agents/operate/hosted-mcp", url: "https://api.elevenlabs.io/v1/mcp", note: { en: "Agent management; authorize the correct account and review costs", ar: "إدارة الوكلاء الصوتيين؛ اربط الحساب الصحيح وراجع التكاليف" } },
  { id: "heygen", name: "HeyGen", category: "creative", docs: "https://www.heygen.com/model-context-protocol", url: "https://mcp.heygen.com/mcp/v1", note: { en: "Avatar video; provider sign-in and credits may be required", ar: "فيديو الشخصيات؛ قد يلزم تسجيل الدخول والرصيد" } },
  { id: "runway", name: "Runway", category: "creative", docs: "https://help.runwayml.com/hc/en-us/articles/51931843164691-Connecting-to-Runway-MCP", url: "https://mcp.runwayml.com/mcp", note: { en: "Image and video generation uses account credits", ar: "توليد الصور والفيديو باستخدام رصيد الحساب" } },
  { id: "higgsfield", name: "Higgsfield", category: "creative", docs: "https://higgsfield.ai/creator-hub/help-center/integrations/how-do-i-connect-higgsfield-to-ai-agent", url: "https://mcp.higgsfield.ai/mcp", note: { en: "Creative media; current OAuth/CIMD client requirements must be supported", ar: "الوسائط الإبداعية؛ يلزم توافق المصادقة مع متطلبات المزود الحالية" } },
  { id: "meshy", name: "Meshy", category: "creative", docs: "https://docs.meshy.ai/en/api/ai", note: { en: "3D generation through the official local MCP package; API credentials required", ar: "توليد نماذج ثلاثية الأبعاد عبر الحزمة المحلية؛ يتطلب بيانات اعتماد API" } },
  { id: "adobe_express", name: "Adobe Express Developer", category: "creative", docs: "https://developer.adobe.com/express/add-ons/docs/guides/getting-started/local-development/mcp-server", note: { en: "Developer documentation and add-on tooling, not the Adobe creative editing connector", ar: "توثيق المطورين وأدوات الإضافات، وليس موصل التحرير الإبداعي" } },
  { id: "adobe_analytics", name: "Adobe Analytics", category: "work", docs: "https://developer.adobe.com/analytics-mcp/docs/guides/chatgpt", url: "https://aa-mcp.adobe.io/mcp", note: { en: "Analytics with provider-specific access and account configuration", ar: "تحليلات بإعدادات حساب وصلاحيات خاصة بالمزود" } },
  { id: "gmail", name: "Gmail", category: "work", docs: "https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server", note: { en: "Official server requires Google Cloud OAuth setup; review mail permissions", ar: "يتطلب الخادم الرسمي إعداد OAuth في Google Cloud؛ راجع صلاحيات البريد" } },
  { id: "google_calendar", name: "Google Calendar", category: "work", docs: "https://developers.google.com/workspace/guides/configure-mcp-servers", note: { en: "Calendar tools require authorized Google Cloud setup", ar: "أدوات التقويم تتطلب إعداد Google Cloud مصرحًا" } },
  { id: "google_docs", name: "Google Docs", category: "work", docs: "https://developers.google.com/workspace/guides/configure-mcp-servers", note: { en: "Document tools require authorized Google Cloud setup", ar: "أدوات المستندات تتطلب إعداد Google Cloud مصرحًا" } },
  { id: "google_sheets", name: "Google Sheets", category: "work", docs: "https://developers.google.com/workspace/guides/configure-mcp-servers", note: { en: "Spreadsheet tools require authorized Google Cloud setup", ar: "أدوات الجداول تتطلب إعداد Google Cloud مصرحًا" } },
  { id: "google_slides", name: "Google Slides", category: "work", docs: "https://developers.google.com/workspace/guides/configure-mcp-servers", note: { en: "Presentation tools require authorized Google Cloud setup", ar: "أدوات العروض تتطلب إعداد Google Cloud مصرحًا" } },
  { id: "mcp_registry", name: "MCP Registry", category: "local", docs: "https://registry.modelcontextprotocol.io/", note: { en: "Discover additional servers; review source, permissions and publisher before installing", ar: "اكتشف إضافات أخرى؛ راجع المصدر والناشر والصلاحيات قبل التثبيت" } },
]

/** A disabled native config fragment, not an installation, authentication or permission grant. */
export function integrationConfig(item: Integration) {
  if (!item.url || !/^[a-z][a-z0-9_]*$/.test(item.id)) return
  const url = new URL(item.url)
  if (url.protocol !== "https:" || url.username || url.password) return
  return { mcp: { servers: { ["openchat_" + item.id]: { type: "remote" as const, url: item.url, disabled: true, protocol: "auto" as const } } } }
}

/** Keep the runtime name deterministic; never replace an existing server from the directory. */
export function integrationServerName(item: Integration) {
  return "openchat_" + item.id
}

/** A human-entered remote endpoint, never a model-supplied URL or credential. */
export function customIntegration(name: string, endpoint: string): Integration | undefined {
  const id = name.trim().toLowerCase()
  if (!/^[a-z][a-z0-9_]{0,39}$/.test(id) || endpoint.length > 500) return
  try {
    const url = new URL(endpoint.trim())
    if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search) return
    return {
      id: "custom_" + id, name: id, category: "local",
      docs: url.origin, url: url.href,
      note: { en: "User-configured remote server; review the publisher and permission scope", ar: "خادم يحدده المستخدم؛ راجع الناشر ونطاق الصلاحيات" },
    }
  } catch { return }
}

/** Only show the exact credential-free remote registration shape created by the directory. */
export function managedRemoteRegistration(name: string, config: unknown): { name: string; url: string; disabled: boolean } | undefined {
  if (!/^openchat_[a-z][a-z0-9_]{0,79}$/.test(name) || !config || typeof config !== "object" || Array.isArray(config)) return
  const value = config as Record<string, unknown>
  if (Object.keys(value).length !== 4 || value.type !== "remote" || value.protocol !== "auto" ||
      typeof value.url !== "string" || typeof value.disabled !== "boolean" || value.url.length > 500 || /[{}\s]/u.test(value.url)) return
  try {
    const url = new URL(value.url)
    if (url.protocol !== "https:" || url.username || url.password || url.hash ||
        (url.search && url.href !== "https://mcp.supabase.com/mcp?read_only=true")) return
    return { name, url: value.url, disabled: value.disabled }
  } catch { return }
}
