import { createMemo, createSignal, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"

type Card = { question: string; answer: string }

function decode(raw: string): Card[] | undefined {
  if (raw.length > 200000) return
  try {
    const value = JSON.parse(raw)
    if (value?.format !== "openchat-flashcards-v1" || !Array.isArray(value.cards) || value.cards.length > 60) return
    if (!value.cards.every((card: Card) => card && typeof card.question === "string" && typeof card.answer === "string" &&
      card.question.length <= 500 && card.answer.length <= 1500)) return
    return value.cards.map((card: Card) => ({ question: card.question, answer: card.answer }))
  } catch { return }
}

export function OpenChatFlashcards(props: { content: string; disabled: boolean; onChange: (content: string) => void }) {
  const language = useLanguage()
  const tr = (ar: string, en: string) => language.locale() === "ar" ? ar : en
  const cards = createMemo(() => decode(props.content))
  const [index, setIndex] = createSignal(0)
  const [revealed, setRevealed] = createSignal(false)
  const [mode, setMode] = createSignal<"edit" | "study">("edit")
  const [reviewed, setReviewed] = createSignal<Record<number, boolean>>({})
  const position = () => Math.max(0, Math.min(index(), (cards()?.length ?? 0) - 1))
  const current = () => cards()?.[position()]
  const known = () => Object.values(reviewed()).filter(Boolean).length
  const button = "rounded-lg border border-v2-border-border-muted px-2 py-1 text-xs disabled:opacity-50"
  const field = "w-full rounded border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-sm"

  function select(next: number) {
    setRevealed(false)
    setIndex(next)
  }
  function save(next: Card[]) {
    if (props.disabled) return
    const source = JSON.stringify({ format: "openchat-flashcards-v1", cards: next }, null, 2)
    if (source.length > 200000) return
    props.onChange(source)
    setReviewed({})
    setRevealed(false)
  }
  function update(field: keyof Card, value: string) {
    const deck = cards()
    if (!deck || !current()) return
    save(deck.map((card, i) => i === position() ? { ...card, [field]: value } : card))
  }
  return <details class="rounded-lg border border-v2-border-border-muted p-2">
    <summary class="cursor-pointer text-xs">{tr("البطاقات التعليمية", "Flashcards")}</summary>
    <Show when={cards()} fallback={<p class="text-xs">{tr("هذا الملف يحتاج إلى حزمة بطاقات صالحة.", "This file needs a valid flashcard deck.")}</p>}>{deck =>
      <div class="mt-2 flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class={button} aria-pressed={mode() === "edit"} onClick={() => setMode("edit")}>{tr("تحرير", "Edit")}</button>
          <button type="button" class={button} aria-pressed={mode() === "study"} disabled={!deck().length} onClick={() => { setMode("study"); setRevealed(false) }}>{tr("مراجعة", "Study")}</button>
          <Show when={mode() === "edit"}><button type="button" class={button} disabled={props.disabled || deck().length >= 60} onClick={() => {
            const next = deck().length
            save([...deck(), { question: "", answer: "" }])
            select(next)
          }}>{tr("إضافة بطاقة", "Add card")}</button></Show>
        </div>
        <Show when={current()}>{card => <>
          <div class="flex items-center gap-2">
            <button type="button" class={button} disabled={position() <= 0} onClick={() => select(position() - 1)}>{tr("السابق", "Previous")}</button>
            <span class="text-xs">{position() + 1}/{deck().length}</span>
            <button type="button" class={button} disabled={position() + 1 >= deck().length} onClick={() => select(position() + 1)}>{tr("التالي", "Next")}</button>
          </div>
          <Show when={mode() === "edit"} fallback={<div class="flex flex-col gap-2" aria-live="polite">
            <p dir="auto" class="whitespace-pre-wrap break-words text-sm">{card().question}</p>
            <Show when={revealed()} fallback={<button type="button" class={button} onClick={() => setRevealed(true)}>{tr("عرض الإجابة", "Reveal answer")}</button>}>
              <p dir="auto" class="whitespace-pre-wrap break-words text-sm">{card().answer}</p>
              <div class="flex flex-wrap gap-2">
                <button type="button" class={button} aria-pressed={reviewed()[position()] === true} onClick={() => setReviewed(previous => ({ ...previous, [position()]: true }))}>{tr("أعرفها", "Got it")}</button>
                <button type="button" class={button} aria-pressed={reviewed()[position()] === false} onClick={() => setReviewed(previous => ({ ...previous, [position()]: false }))}>{tr("أراجعها لاحقًا", "Review again")}</button>
              </div>
            </Show>
            <output class="text-xs">{tr("إجابات أتقنتها", "Cards known")} {known()}/{deck().length}</output>
          </div>}>
            <label class="text-xs">{tr("السؤال", "Question")}<textarea dir="auto" class={field} disabled={props.disabled} maxLength={500} value={card().question} onChange={e => update("question", e.currentTarget.value)} /></label>
            <label class="text-xs">{tr("الإجابة", "Answer")}<textarea dir="auto" class={field} disabled={props.disabled} maxLength={1500} value={card().answer} onChange={e => update("answer", e.currentTarget.value)} /></label>
            <button type="button" class={button} disabled={props.disabled} onClick={() => save(deck().filter((_, i) => i !== position()))}>{tr("حذف البطاقة", "Remove card")}</button>
          </Show>
        </>}</Show>
      </div>}
    </Show>
  </details>
}
