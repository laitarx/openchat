import { createMemo, createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { barPosition, type OpenChatChartData } from "./chart-data"

export function OpenChatChart(props: { chart: OpenChatChartData }) {
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const [table, setTable] = createSignal(false)
  const [sorted, setSorted] = createSignal(false)
  const rows = createMemo(() => sorted() ? props.chart.data.toSorted((a, b) => b.value - a.value) : props.chart.data)
  const range = createMemo(() => ({
    min: Math.min(0, ...props.chart.data.map((item) => item.value)),
    max: Math.max(0, ...props.chart.data.map((item) => item.value)),
  }))
  const format = (value: number) => new Intl.NumberFormat(ar() ? "ar" : "en", { maximumFractionDigits: 4 }).format(value)
  const button = "rounded-md border border-v2-border-border-muted px-2 py-1 text-xs hover:bg-v2-overlay-simple-overlay-hover focus-visible:-outline-offset-2"

  return (
    <section aria-label={props.chart.title} class="flex min-w-0 flex-col gap-3 rounded-xl border border-v2-border-border-muted p-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-medium break-words">{props.chart.title}</h3>
        <div class="flex flex-wrap gap-2">
          <button type="button" class={button} aria-pressed={table()} onClick={() => setTable((value) => !value)}>
            {table() ? ar() ? "الرسم" : "Chart" : ar() ? "الجدول" : "Table"}
          </button>
          <button type="button" class={button} aria-pressed={sorted()} onClick={() => setSorted((value) => !value)}>
            {sorted() ? ar() ? "الترتيب الأصلي" : "Original order" : ar() ? "ترتيب حسب القيمة" : "Sort by value"}
          </button>
        </div>
      </div>
      <Show when={props.chart.unit}><p class="text-xs text-v2-text-text-muted">{props.chart.unit}</p></Show>
      <Show when={!table()} fallback={
        <table class="w-full text-sm">
          <thead><tr><th scope="col" class="text-start">{ar() ? "الفئة" : "Category"}</th><th scope="col" class="text-end">{ar() ? "القيمة" : "Value"}</th></tr></thead>
          <tbody>
            <For each={rows()}>{(item) => <tr><th scope="row" class="text-start font-normal break-words">{item.label}</th><td class="text-end tabular-nums">{format(item.value)}</td></tr>}</For>
          </tbody>
        </table>
      }>
        <div class="flex flex-col gap-2">
          <For each={rows()}>
            {(item) => {
              const position = () => barPosition(item.value, range().min, range().max)
              return (
                <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-3">
                  <div class="min-w-0 flex flex-col">
                    <span class="break-words text-xs">{item.label}</span>
                    <span class="text-xs tabular-nums text-v2-text-text-muted">{format(item.value)}</span>
                  </div>
                  <div aria-hidden="true" dir="ltr" class="relative h-5 rounded bg-v2-background-bg-layer-02">
                    <div class="absolute inset-y-0 w-px bg-v2-border-border-strong" style={{ left: position().zero + "%" }} />
                    <div class="absolute inset-y-0.5 rounded bg-v2-text-text-muted" style={{ left: position().left + "%", width: position().width + "%" }} />
                  </div>
                </div>
              )
            }}
          </For>
        </div>
      </Show>
    </section>
  )
}
