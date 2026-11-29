import { createMemo, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/runtime/i18n/language"
import { calculate, MAX_INPUT, type CalculatorData } from "./calculator-data"

const operators = {
  add: "+", subtract: "−", multiply: "×", divide: "÷", percentOf: "% ×", percentChange: "Δ%",
}
const descriptions = {
  en: { add: "A + B", subtract: "A − B", multiply: "A × B", divide: "A ÷ B", percentOf: "A% of B", percentChange: "(B − A) ÷ |A| × 100" },
  ar: { add: "A + B", subtract: "A − B", multiply: "A × B", divide: "A ÷ B", percentOf: "A% من B", percentChange: "(B − A) ÷ |A| × 100" },
}

export function OpenChatCalculator(props: { calculator: CalculatorData }) {
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const [values, setValues] = createStore({ left: String(props.calculator.left.value), right: String(props.calculator.right.value) })
  const result = createMemo(() => {
    if (!values.left.trim() || !values.right.trim()) return
    return calculate(props.calculator.operation, Number(values.left), Number(values.right))
  })
  const format = (value: number) => new Intl.NumberFormat(ar() ? "ar" : "en", { maximumSignificantDigits: 12 }).format(value)
  const unit = () => props.calculator.operation === "percentChange" ? "%" : props.calculator.unit
  const inputClass = "w-full min-w-0 rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm tabular-nums"
  return (
    <section aria-label={props.calculator.title} class="flex min-w-0 flex-col gap-3 rounded-xl border border-v2-border-border-muted p-3">
      <h3 class="text-sm font-medium break-words">{props.calculator.title}</h3>
      <p dir="ltr" class="text-xs text-v2-text-text-muted">{descriptions[ar() ? "ar" : "en"][props.calculator.operation]}</p>
      <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
        <label class="min-w-0 flex flex-col gap-1 text-xs">
          <span class="break-words">A · {props.calculator.left.label}</span>
          <input dir="ltr" class={inputClass} type="number" step="any" min={-MAX_INPUT} max={MAX_INPUT} value={values.left} onInput={(event) => setValues("left", event.currentTarget.value)} />
        </label>
        <span aria-hidden="true" class="pb-2">{operators[props.calculator.operation]}</span>
        <label class="min-w-0 flex flex-col gap-1 text-xs">
          <span class="break-words">B · {props.calculator.right.label}</span>
          <input dir="ltr" class={inputClass} type="number" step="any" min={-MAX_INPUT} max={MAX_INPUT} value={values.right} onInput={(event) => setValues("right", event.currentTarget.value)} />
        </label>
      </div>
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs text-v2-text-text-muted">{ar() ? "النتيجة" : "Result"}</p>
          <output aria-live="polite" class="break-all text-lg font-medium tabular-nums">
            <Show when={result() !== undefined} fallback={ar() ? "قيمة غير صالحة أو قسمة على صفر" : "Invalid input or division by zero"}>
              {format(result()!)}{unit() ? " " + unit() : ""}
            </Show>
          </output>
        </div>
        <button type="button" class="rounded-md border border-v2-border-border-muted px-2 py-1 text-xs" onClick={() => setValues({ left: String(props.calculator.left.value), right: String(props.calculator.right.value) })}>
          {ar() ? "إعادة ضبط" : "Reset"}
        </button>
      </div>
      <p class="text-xs text-v2-text-text-muted">{ar() ? "الحساب محلي. لا تُرسل القيم للنموذج." : "Calculated locally. Values are not sent to the model."}</p>
    </section>
  )
}
