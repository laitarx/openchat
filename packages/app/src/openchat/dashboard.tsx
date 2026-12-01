import { createMemo, For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { parseOpenChatChart, type OpenChatChartData } from "./chart-data"
import { OpenChatChart } from "./chart"

function decode(source: string): OpenChatChartData[] | undefined {
  if (source.length > 100000) return
  try {
    const value = JSON.parse(source)
    if (value?.format !== "openchat-dashboard-v1" || !Array.isArray(value.charts) || value.charts.length > 8) return
    const charts: OpenChatChartData[] = []
    for (const raw of value.charts) {
      const chart = parseOpenChatChart(JSON.stringify(raw))
      if (!chart) return
      charts.push(chart)
    }
    return charts
  } catch { return }
}

export function OpenChatDashboard(props: { source: string }) {
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const charts = createMemo(() => decode(props.source))
  return <details class="rounded-lg border border-v2-border-border-muted p-2">
    <summary class="cursor-pointer text-xs">{ar() ? "معاينة لوحة البيانات" : "Dashboard preview"}</summary>
    <Show when={charts()?.length} fallback={<p class="mt-2 text-xs">{ar() ? "أضف من رسم واحد إلى ثمانية رسوم إلى حقل charts." : "Add one to eight charts to the charts field."}</p>}>
      <div class="mt-2 grid gap-2"><For each={charts()}>{chart => <OpenChatChart chart={chart} />}</For></div>
    </Show>
  </details>
}
