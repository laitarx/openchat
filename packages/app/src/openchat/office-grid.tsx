import { createMemo, createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"

// Bounded RFC-style CSV reader. Invalid or irregular data stays in the source editor.
export function parseGrid(text: string): string[][] | undefined {
  if (text.length > 100000) return
  const rows: string[][] = [], row: string[] = []
  let cell = "", quoted = false, closed = false
  function endCell() { row.push(cell); cell = ""; closed = false }
  function endRow() { endCell(); rows.push(row.splice(0)) }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i+1] === '"') { cell += '"'; i++ }
        else { quoted = false; closed = true }
      } else cell += ch
    } else if (ch === ",") endCell()
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i+1] === "\n") i++
      endRow()
    } else if (closed) return
    else if (ch === '"' && !cell) quoted = true
    else if (ch === '"') return
    else cell += ch
    if (rows.length > 100 || row.length > 20 || cell.length > 5000) return
  }
  if (quoted) return
  if (row.length || cell || closed || !rows.length) endRow()
  const width = rows[0]?.length ?? 0
  return width && width <= 20 && rows.length <= 100 && rows.every(r => r.length === width) ? rows : undefined
}
export function writeGrid(rows: string[][], protectFormulas = true) {
  return rows.map(row => row.map(cell => {
    const safe = protectFormulas && /^[\s]*[=+\-@]/.test(cell) ? "'" + cell : cell
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(",")).join("\r\n") + "\r\n"
}
const field = "rounded border border-v2-border-border-muted bg-v2-background-bg-base p-1 text-xs"
const button = field + " disabled:opacity-50"
export function OpenChatOfficeGrid(props: { filename: string; content: string; disabled: boolean; onChange: (text: string) => void }) {
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const rows = createMemo(() => props.filename.toLowerCase().endsWith(".csv") ? parseGrid(props.content) : undefined)
  const slideParts = createMemo(() => props.filename.split("/").at(-1)?.toLowerCase() === "slides.md" ? props.content.split(/(^---[ \t]*\r?$)/m) : [])
  const slides = createMemo(() => slideParts().filter((_, index) => index % 2 === 0))
  const [slide, setSlide] = createSignal(0)
  const [column, setColumn] = createSignal(0)
  const [row, setRow] = createSignal(0)
  const [paragraph, setParagraph] = createSignal(0)
  const paragraphParts = createMemo(() => /^document\.md$/i.test(props.filename.split("/").at(-1) ?? "")
    ? props.content.split(/(\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*)/) : [])
  const paragraphs = createMemo(() => paragraphParts().filter((_, index) => index % 2 === 0))
  const activeSlide = () => Math.min(slide(), Math.max(0, slides().length - 1))
  const activeParagraph = () => Math.min(paragraph(), Math.max(0, paragraphs().length - 1))
  const selectedRow = () => Math.min(row(), Math.max(0, (rows()?.length ?? 1) - 1))
  const selectedColumn = () => Math.min(column(), Math.max(0, (rows()?.[0]?.length ?? 1) - 1))
  const tr = (arabic: string, english: string) => ar() ? arabic : english
  function updateGrid(next: string[][]) {
    if (props.disabled) return
    const encoded = writeGrid(next, false)
    if (parseGrid(encoded)) props.onChange(encoded)
  }
  function updatePart(parts: string[], index: number, text: string) {
    if (props.disabled) return
    const next = [...parts]
    next[index * 2] = text
    props.onChange(next.join(""))
  }
  function removePart(parts: string[], index: number) {
    if (props.disabled || parts.length <= 1) return
    const next = [...parts]
    next.splice(index === 0 ? 0 : index * 2 - 1, 2)
    props.onChange(next.join(""))
  }
  function updateCell(i: number, j: number, value: string) {
    const data = rows()?.map(row => [...row])
    if (!data || props.disabled || !data[i] || j >= data[i].length) return
    data[i][j] = value
    updateGrid(data)
  }
  return <>
    <Show when={rows()}>{data => <details class="rounded-lg border border-v2-border-border-muted p-2"><summary class="cursor-pointer text-xs">{ar() ? "محرر الجدول المرئي" : "Visual CSV grid"}</summary>
      <p class="text-xs">{ar() ? "قيم نصية فقط؛ تُحمى الخلايا التي تبدأ بصيغة من التنفيذ عند التصدير." : "Text values only; formula-like cells are escaped when exporting."}</p>
      <div class="max-h-80 overflow-auto"><table class="border-collapse"><tbody><For each={data()}>{(row,i) => <tr><For each={row}>{(cell,j) => <td class="border border-v2-border-border-muted"><input class={field + " w-28"} disabled={props.disabled} aria-label={String(i()+1) + ":" + String(j()+1)} maxLength={5000} value={cell} onChange={e => updateCell(i(),j(),e.currentTarget.value)} /></td>}</For></tr>}</For></tbody></table></div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class={button} disabled={props.disabled || data().length >= 100} onClick={() => updateGrid([...data(), data()[0].map(() => "")])}>{tr("إضافة صف", "Add row")}</button>
        <button type="button" class={button} disabled={props.disabled || data()[0].length >= 20} onClick={() => updateGrid(data().map(r => [...r, ""]))}>{tr("إضافة عمود", "Add column")}</button>
        <label class="text-xs">{tr("الصف", "Row")} <select class={field} value={selectedRow()} onChange={e => setRow(Number(e.currentTarget.value))}><For each={data()}>{(_, i) => <option value={i()}>{i() + 1}</option>}</For></select></label>
        <button type="button" class={button} disabled={props.disabled || data().length <= 1} onClick={() => updateGrid(data().filter((_, i) => i !== selectedRow()))}>{tr("حذف الصف", "Remove row")}</button>
        <label class="text-xs">{tr("العمود", "Column")} <select class={field} value={selectedColumn()} onChange={e => setColumn(Number(e.currentTarget.value))}><For each={data()[0]}>{(_, i) => <option value={i()}>{i() + 1}</option>}</For></select></label>
        <button type="button" class={button} disabled={props.disabled || data()[0].length <= 1} onClick={() => updateGrid(data().map(r => r.filter((_, i) => i !== selectedColumn())))}>{tr("حذف العمود", "Remove column")}</button>
      </div>
    </details>}</Show>
    <Show when={paragraphs().length > 0 && paragraphs().length <= 100}>
      <details class="rounded-lg border border-v2-border-border-muted p-2">
        <summary class="cursor-pointer text-xs">{tr("محرر فقرات المستند", "Document paragraph editor")}</summary>
        <label class="text-xs">{tr("الفقرة", "Paragraph")} <select class={field} value={activeParagraph()} onChange={e => setParagraph(Number(e.currentTarget.value))}>
          <For each={paragraphs()}>{(_, i) => <option value={i()}>{i() + 1}</option>}</For>
        </select></label>
        <textarea class={field + " w-full min-h-24"} dir="auto" aria-label={tr("نص الفقرة", "Paragraph text")} disabled={props.disabled} value={paragraphs()[activeParagraph()]} onChange={e => {
          const index = activeParagraph()
          updatePart(paragraphParts(), index, e.currentTarget.value)
        }} />
        <div class="flex gap-2">
          <button type="button" class={button} disabled={props.disabled || paragraphs().length >= 100} onClick={() => {
            const items = paragraphs()
            setParagraph(items.length)
            props.onChange(props.content + "\n\n" + tr("فقرة جديدة", "New paragraph"))
          }}>{tr("إضافة فقرة", "Add paragraph")}</button>
          <button type="button" class={button} disabled={props.disabled || paragraphs().length <= 1} onClick={() => removePart(paragraphParts(), activeParagraph())}>{tr("حذف الفقرة", "Remove paragraph")}</button>
        </div>
      </details>
    </Show>
    <Show when={slides().length > 0 && slides().length <= 30}>
      <details class="rounded-lg border border-v2-border-border-muted p-2">
        <summary class="cursor-pointer text-xs">{tr("محرر الشرائح", "Slide editor")}</summary>
        <div class="flex flex-wrap gap-1"><For each={slides()}>{(_, i) => <button type="button" class={button} aria-pressed={i() === activeSlide()} onClick={() => setSlide(i())}>{i() + 1}</button>}</For></div>
        <div class="aspect-video border border-v2-border-border-muted p-3 whitespace-pre-wrap overflow-auto text-sm">{slides()[activeSlide()]?.trim()}</div>
        <textarea class={field + " w-full min-h-24"} dir="auto" aria-label={tr("نص الشريحة", "Slide text")} disabled={props.disabled} value={slides()[activeSlide()]?.trim() ?? ""} onChange={e => {
          const text = e.currentTarget.value.replace(/^---[ \t]*$/gm, "—")
          const index = activeSlide()
          updatePart(slideParts(), index, (index > 0 ? "\n" : "") + text.trim() + (index + 1 < slides().length ? "\n" : ""))
        }} />
        <div class="flex gap-2">
          <button type="button" class={button} disabled={props.disabled || slides().length >= 30} onClick={() => {
            const index = slides().length
            props.onChange(props.content + "\n\n---\n\n" + tr("# شريحة جديدة", "# New slide"))
            setSlide(index)
          }}>{tr("إضافة شريحة", "Add slide")}</button>
          <button type="button" class={button} disabled={props.disabled || slides().length <= 1} onClick={() => removePart(slideParts(), activeSlide())}>{tr("حذف الشريحة", "Remove slide")}</button>
        </div>
      </details>
    </Show>
  </>
}
