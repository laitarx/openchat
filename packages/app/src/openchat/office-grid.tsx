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
export function writeGrid(rows: string[][]) {
  return rows.map(row => row.map(cell => {
    const safe = /^[\s]*[=+\-@]/.test(cell) ? "'" + cell : cell
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(",")).join("\r\n") + "\r\n"
}
const field = "rounded border border-v2-border-border-muted bg-v2-background-bg-base p-1 text-xs"
const button = field + " disabled:opacity-50"
export function OpenChatOfficeGrid(props: { filename: string; content: string; disabled: boolean; onChange: (text: string) => void }) {
  const language = useLanguage()
  const ar = () => language.locale() === "ar"
  const rows = createMemo(() => props.filename.endsWith(".csv") ? parseGrid(props.content) : undefined)
  const slides = createMemo(() => props.filename === "slides.md" ? props.content.split(/^---\s*$/m).map(s => s.trim()) : [])
  const [slide, setSlide] = createSignal(0)
  function updateCell(i: number, j: number, value: string) {
    const data = rows()?.map(row => [...row])
    if (!data || props.disabled || !data[i] || j >= data[i].length) return
    data[i][j] = value; props.onChange(writeGrid(data))
  }
  return <>
    <Show when={rows()}>{data => <details class="rounded-lg border border-v2-border-border-muted p-2"><summary class="cursor-pointer text-xs">{ar() ? "محرر الجدول المرئي" : "Visual CSV grid"}</summary>
      <p class="text-xs">{ar() ? "قيم نصية فقط؛ تُحمى الخلايا التي تبدأ بصيغة من التنفيذ عند التصدير." : "Text values only; formula-like cells are escaped when exporting."}</p>
      <div class="max-h-80 overflow-auto"><table class="border-collapse"><tbody><For each={data()}>{(row,i) => <tr><For each={row}>{(cell,j) => <td class="border border-v2-border-border-muted"><input class={field + " w-28"} disabled={props.disabled} aria-label={String(i()+1) + ":" + String(j()+1)} maxLength={5000} value={cell} onChange={e => updateCell(i(),j(),e.currentTarget.value)} /></td>}</For></tr>}</For></tbody></table></div>
      <div class="flex flex-wrap gap-2"><button type="button" class={button} disabled={props.disabled || data().length >= 100} onClick={() => props.onChange(writeGrid([...data(), data()[0].map(() => "")]))}>{ar() ? "إضافة صف" : "Add row"}</button><button type="button" class={button} disabled={props.disabled || data()[0].length >= 20} onClick={() => props.onChange(writeGrid(data().map(r => [...r,""])))}>{ar() ? "إضافة عمود" : "Add column"}</button></div>
    </details>}</Show>
    <Show when={slides().length > 0 && slides().length <= 30}><details class="rounded-lg border border-v2-border-border-muted p-2"><summary class="cursor-pointer text-xs">{ar() ? "محرر شرائح نصية" : "Text slide editor"}</summary>
      <div class="flex flex-wrap gap-1"><For each={slides()}>{(_, i) => <button type="button" class={button} onClick={() => setSlide(i())}>{i()+1}</button>}</For></div>
      <div class="aspect-video border border-v2-border-border-muted p-3 whitespace-pre-wrap overflow-auto text-sm">{slides()[Math.min(slide(),slides().length-1)]}</div>
      <textarea class={field + " w-full min-h-24"} disabled={props.disabled} value={slides()[Math.min(slide(),slides().length-1)] ?? ""} onChange={e => { const next = [...slides()]; next[Math.min(slide(),next.length-1)] = e.currentTarget.value.replace(/^---\s*$/gm, "—"); props.onChange(next.join("\n\n---\n\n")) }} />
      <button type="button" class={button} disabled={props.disabled || slides().length >= 30} onClick={() => { props.onChange([...slides(),"# New slide"].join("\n\n---\n\n")); setSlide(slides().length-1) }}>{ar() ? "إضافة شريحة" : "Add slide"}</button>
    </details></Show>
  </>
}
