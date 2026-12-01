import { createMemo, For, Match, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/runtime/i18n/language"
import { formAnswers, initialFormValues, type FormData, type FormValue } from "./form-data"

export function OpenChatForm(props: { form: FormData }) {
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const [state, setState] = createStore({ values: initialFormValues(props.form), reviewed: false })
  const answers = createMemo(() => formAnswers(props.form, state.values))
  const inputClass = "w-full min-w-0 rounded-lg border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"
  const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-sm disabled:opacity-50 hover:bg-v2-overlay-simple-overlay-hover"

  function change(index: number, value: FormValue) {
    setState("values", index, value)
    setState("reviewed", false)
  }

  return (
    <section aria-label={props.form.title} class="flex min-w-0 flex-col gap-3 rounded-xl border border-v2-border-border-muted p-3">
      <h3 dir="auto" class="text-sm font-medium break-words">{props.form.title}</h3>
      <p class="text-xs text-v2-text-text-muted">{ar() ? "نموذج محلي مؤقت. لا تُرسل الإجابات أو تُحفظ تلقائيًا. لا تدخل أسرارًا." : "Temporary local form. Answers are not automatically saved or sent. Do not enter secrets."}</p>
      <For each={props.form.fields}>{(field, index) => (
        <label class="flex min-w-0 flex-col gap-1 text-sm">
          <span dir="auto" class="break-words">{field.label}{field.required ? " *" : ""}</span>
          <Switch>
            <Match when={field.type === "checkbox"}>
              <input type="checkbox" class="self-start" checked={state.values[index()] === true} aria-required={field.required} onChange={event => change(index(), event.currentTarget.checked)} />
            </Match>
            <Match when={field.type === "choice"}>
              <select class={inputClass} dir="auto" value={String(state.values[index()])} aria-required={field.required} onChange={event => change(index(), event.currentTarget.value)}>
                <option value="">{ar() ? "اختر" : "Choose"}</option>
                <For each={field.options}>{option => <option value={option}>{option}</option>}</For>
              </select>
            </Match>
            <Match when={field.type === "number"}>
              <input type="number" step="any" min={-1e12} max={1e12} dir="ltr" class={inputClass} value={String(state.values[index()])} aria-required={field.required} onInput={event => change(index(), event.currentTarget.value)} />
            </Match>
            <Match when={field.type === "text"}>
              <textarea dir="auto" class={inputClass} rows={2} maxLength={2000} value={String(state.values[index()])} aria-required={field.required} onInput={event => change(index(), event.currentTarget.value)} />
            </Match>
          </Switch>
        </label>
      )}</For>
      <div class="flex flex-wrap gap-2">
        <button type="button" class={button} disabled={!answers()} onClick={() => setState("reviewed", true)}>{ar() ? "مراجعة الإجابات" : "Review answers"}</button>
        <button type="button" class={button} onClick={() => setState({ values: initialFormValues(props.form), reviewed: false })}>{ar() ? "إعادة ضبط" : "Reset form"}</button>
      </div>
      <Show when={state.reviewed && answers()}>
        {value => (
          <label class="flex flex-col gap-1 text-xs">
            {ar() ? "الإجابات بصيغة JSON (انسخها يدويًا)" : "Answers JSON (copy manually)"}
            <textarea readOnly dir="ltr" rows={6} class={inputClass} value={JSON.stringify(value(), null, 2)} />
          </label>
        )}
      </Show>
    </section>
  )
}
