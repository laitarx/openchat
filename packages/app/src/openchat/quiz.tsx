import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { scoreQuiz, type QuizData } from "./quiz-data"

export function OpenChatQuiz(props: { quiz: QuizData }) {
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const id = createUniqueId()
  const [answers, setAnswers] = createSignal<Record<number, number>>({})
  const [submitted, setSubmitted] = createSignal(false)
  const score = createMemo(() => scoreQuiz(props.quiz, answers()))
  const button = "rounded-lg border border-v2-border-border-muted px-3 py-2 text-sm disabled:opacity-50 hover:bg-v2-overlay-simple-overlay-hover"
  return (
    <section aria-label={props.quiz.title} class="flex min-w-0 flex-col gap-3 rounded-xl border border-v2-border-border-muted p-3">
      <h3 class="text-sm font-medium break-words">{props.quiz.title}</h3>
      <p class="text-xs text-v2-text-text-muted">{ar() ? "اختر إجابة واحدة لكل سؤال. التصحيح محلي ولا تُرسل الإجابات إلى النموذج." : "Choose one answer per question. Grading is local; your answers are not sent to the model."}</p>
      <For each={props.quiz.questions}>{(question, index) => (
        <fieldset class="min-w-0 rounded-lg border border-v2-border-border-muted p-2" disabled={submitted()}>
          <legend dir="auto" class="px-1 text-sm font-medium break-words">{index() + 1}. {question.question}</legend>
          <div class="flex flex-col gap-2">
            <For each={question.options}>{(option, optionIndex) => (
              <label class="flex items-start gap-2 text-sm cursor-pointer">
                <input type="radio" name={id + "-" + index()} checked={answers()[index()] === optionIndex()} onChange={() => setAnswers(previous => ({...previous, [index()]: optionIndex()}))} />
                <span dir="auto" class="break-words">{option}</span>
              </label>
            )}</For>
          </div>
          <Show when={submitted()}>
            <p class="mt-2 text-sm">{answers()[index()] === question.correct ? (ar() ? "إجابة صحيحة" : "Correct") : (ar() ? "الإجابة الصحيحة: " : "Correct answer: ") + question.options[question.correct]}</p>
            <Show when={question.explanation}><p dir="auto" class="text-xs text-v2-text-text-muted whitespace-pre-wrap break-words">{question.explanation}</p></Show>
          </Show>
        </fieldset>
      )}</For>
      <div class="flex flex-wrap items-center gap-2">
        <button class={button} type="button" disabled={score() === undefined || submitted()} onClick={() => setSubmitted(true)}>{ar() ? "تصحيح الاختبار" : "Grade quiz"}</button>
        <button class={button} type="button" onClick={() => { setAnswers({}); setSubmitted(false) }}>{ar() ? "إعادة المحاولة" : "Try again"}</button>
        <Show when={submitted()}><output aria-live="polite" class="text-sm font-medium">{ar() ? "النتيجة: " : "Score: "}{score()}/{props.quiz.questions.length}</output></Show>
      </div>
    </section>
  )
}
