import { createMemo, createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"

type Unit = { id: string; scale: number; offset?: number }
const groups: { ar: string; en: string; units: Unit[] }[] = [
  { ar: "الطول", en: "Length", units: [{ id: "mm", scale: 0.001 }, { id: "cm", scale: 0.01 }, { id: "m", scale: 1 }, { id: "km", scale: 1000 }, { id: "in", scale: 0.0254 }, { id: "ft", scale: 0.3048 }, { id: "mi", scale: 1609.344 }] },
  { ar: "الكتلة", en: "Mass", units: [{ id: "g", scale: 0.001 }, { id: "kg", scale: 1 }, { id: "oz", scale: 0.028349523125 }, { id: "lb", scale: 0.45359237 }] },
  { ar: "الحرارة", en: "Temperature", units: [{ id: "°C", scale: 1 }, { id: "°F", scale: 5 / 9, offset: -32 }, { id: "K", scale: 1, offset: -273.15 }] },
  { ar: "الحجم", en: "Volume", units: [{ id: "mL", scale: 0.001 }, { id: "L", scale: 1 }, { id: "m³", scale: 1000 }, { id: "US gal", scale: 3.785411784 }] },
  { ar: "المدة", en: "Duration", units: [{ id: "s", scale: 1 }, { id: "min", scale: 60 }, { id: "h", scale: 3600 }, { id: "d", scale: 86400 }] },
]
const zones = ["UTC", "Asia/Riyadh", "Asia/Dubai", "Asia/Kolkata", "Asia/Tokyo", "Africa/Cairo", "Europe/London", "Europe/Paris", "America/New_York", "America/Los_Angeles"]
const field = "rounded border border-v2-border-border-muted bg-v2-background-bg-base p-1 text-xs"

function dateValue(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return
  const instant = new Date(value + "T00:00:00Z")
  if (!Number.isFinite(instant.valueOf()) || instant.toISOString().slice(0, 10) !== value) return
  return instant.valueOf()
}

export function OpenChatUtilities() {
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const tr = (arabic: string, english: string) => ar() ? arabic : english
  const [group, setGroup] = createSignal(0)
  const [from, setFrom] = createSignal(0)
  const [to, setTo] = createSignal(1)
  const [amount, setAmount] = createSignal("")
  const [instant, setInstant] = createSignal("")
  const [zone, setZone] = createSignal("Asia/Riyadh")
  const [dateA, setDateA] = createSignal("")
  const [dateB, setDateB] = createSignal("")
  const units = () => groups[group()].units
  const result = createMemo(() => {
    const text = amount().trim()
    if (!text) return
    const value = Number(text)
    const a = units()[from()], b = units()[to()]
    const converted = (value + (a.offset ?? 0)) * a.scale / b.scale - (b.offset ?? 0)
    if (Number.isFinite(converted)) return new Intl.NumberFormat(ar() ? "ar" : "en", { maximumSignificantDigits: 11 }).format(converted)
  })
  const convertedTime = createMemo(() => {
    const source = instant()
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(source) || dateValue(source.slice(0, 10)) === undefined) return
    const date = new Date(source + "Z")
    if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 16) !== source) return
    return new Intl.DateTimeFormat(ar() ? "ar" : "en", { timeZone: zone(), dateStyle: "medium", timeStyle: "short" }).format(date)
  })
  const days = createMemo(() => {
    const start = dateValue(dateA()), end = dateValue(dateB())
    if (start !== undefined && end !== undefined) return (end - start) / 86400000
  })

  return <details class="rounded-lg border border-v2-border-border-muted p-2">
    <summary class="cursor-pointer text-xs">{tr("تحويل الوحدات والوقت", "Units and time")}</summary>
    <div class="mt-2 grid gap-3">
      <fieldset class="flex flex-wrap gap-2 rounded border border-v2-border-border-muted p-2">
        <legend class="text-xs">{tr("الوحدات", "Units")}</legend>
        <select class={field} aria-label={tr("نوع الوحدة", "Unit category")} value={group()} onChange={e => { setFrom(0); setTo(1); setGroup(Number(e.currentTarget.value)) }}>
          <For each={groups}>{(item, i) => <option value={i()}>{ar() ? item.ar : item.en}</option>}</For>
        </select>
        <input class={field} type="number" step="any" dir="ltr" aria-label={tr("القيمة", "Value")} value={amount()} onInput={e => setAmount(e.currentTarget.value)} />
        <select dir="ltr" class={field} aria-label={tr("من وحدة", "From unit")} value={from()} onChange={e => setFrom(Number(e.currentTarget.value))}><For each={units()}>{(item, i) => <option value={i()}>{item.id}</option>}</For></select>
        <select dir="ltr" class={field} aria-label={tr("إلى وحدة", "To unit")} value={to()} onChange={e => setTo(Number(e.currentTarget.value))}><For each={units()}>{(item, i) => <option value={i()}>{item.id}</option>}</For></select>
        <Show when={result()}><output aria-live="polite" class="text-sm self-center" dir="ltr">{result()} {units()[to()].id}</output></Show>
      </fieldset>
      <fieldset class="flex flex-wrap gap-2 rounded border border-v2-border-border-muted p-2">
        <legend class="text-xs">{tr("الوقت من UTC إلى منطقة زمنية", "Time from UTC to a time zone")}</legend>
        <input class={field} type="datetime-local" aria-label={tr("التاريخ والوقت بتوقيت UTC", "UTC date and time")} value={instant()} onInput={e => setInstant(e.currentTarget.value)} />
        <select dir="ltr" class={field} aria-label={tr("المنطقة الزمنية", "Time zone")} value={zone()} onChange={e => setZone(e.currentTarget.value)}><For each={zones}>{item => <option value={item}>{item}</option>}</For></select>
        <Show when={convertedTime()}><output aria-live="polite" class="text-sm self-center">{convertedTime()}</output></Show>
      </fieldset>
      <fieldset class="flex flex-wrap gap-2 rounded border border-v2-border-border-muted p-2">
        <legend class="text-xs">{tr("الفرق بين تاريخين", "Difference between dates")}</legend>
        <input class={field} type="date" aria-label={tr("تاريخ البداية", "Start date")} value={dateA()} onInput={e => setDateA(e.currentTarget.value)} />
        <input class={field} type="date" aria-label={tr("تاريخ النهاية", "End date")} value={dateB()} onInput={e => setDateB(e.currentTarget.value)} />
        <Show when={days() !== undefined}><output aria-live="polite" class="text-sm self-center">{days()} {tr("يوم", "days")}</output></Show>
      </fieldset>
    </div>
  </details>
}
