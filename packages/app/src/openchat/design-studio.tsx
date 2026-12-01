import { createMemo, createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { idleCanvasDrag, transitionCanvasDrag, type CanvasDrag } from "./design-canvas-machine"

type Layer = { kind: "text" | "rect"; x: number; y: number; width: number; height: number; color: string; text: string; centered?: boolean }
type Design = { background: string; layers: Layer[] }
const xml = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const color = (value: unknown) => typeof value === "string" && /^#[a-f\d]{6}$/i.test(value)
const within = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max

function valid(value: Design) {
  return value && color(value.background) && Array.isArray(value.layers) && value.layers.length <= 24 &&
    value.layers.every(layer => layer && (layer.kind === "rect" || layer.kind === "text") &&
      within(layer.x, 0, 800) && within(layer.y, 0, 450) && within(layer.width, 1, 800) &&
      within(layer.height, 1, layer.kind === "text" ? 120 : 450) && color(layer.color) &&
      (layer.centered === undefined || typeof layer.centered === "boolean") && typeof layer.text === "string" && layer.text.length <= 160 && !/[\x00-\x1f]/.test(layer.text))
}

function encode(design: Design) {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">',
    '<metadata>' + xml(JSON.stringify(design)) + '</metadata>',
    '<rect width="800" height="450" fill="' + design.background + '"/>',
    ...design.layers.map(layer => layer.kind === "text"
      ? '<text x="' + layer.x + '" y="' + layer.y + '"' + (layer.centered ? ' text-anchor="middle"' : "") + ' font-size="' + layer.height + '" fill="' + layer.color + '">' + xml(layer.text) + '</text>'
      : '<rect x="' + layer.x + '" y="' + layer.y + '" width="' + layer.width + '" height="' + layer.height + '" fill="' + layer.color + '"/>'),
    '</svg>',
  ].join("\n")
}

function decode(source: string): Design | undefined {
  if (source.length > 32000 || /<!/i.test(source)) return
  const root = new DOMParser().parseFromString(source, "image/svg+xml").documentElement
  if (root.localName !== "svg") return
  const metadata = root.firstElementChild
  if (metadata?.localName === "metadata") {
    try {
      const value = JSON.parse(metadata.textContent ?? "") as Design
      if (valid(value) && encode(value) === source) return value
    } catch { return }
    return
  }
  // The earlier card template had one background and one title.
  const old = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="800" height="450" viewBox="0 0 800 450"><rect width="800" height="450" fill="(#[a-f\d]{6})"\/><text x="(\d+)" y="(\d+)"( text-anchor="middle")? font-size="(\d+)" fill="(#[a-f\d]{6})">[^<]*<\/text><\/svg>$/i.exec(source)
  if (!old) return
  const text = root.lastElementChild?.textContent ?? ""
  const title: Layer = { kind: "text", x: Number(old[2]), y: Number(old[3]), width: 140, height: Number(old[5]), color: old[6], text, centered: !!old[4] }
  const value = { background: old[1], layers: [title] }
  return valid(value) ? value : undefined
}

const button = "rounded border border-v2-border-border-muted px-2 py-1 text-xs disabled:opacity-50"
const field = "rounded border border-v2-border-border-muted bg-v2-background-bg-base p-1 text-xs"

export function OpenChatDesignStudio(props: { content: string; disabled: boolean; onChange: (source: string) => void }) {
  const language = useLanguage()
  const tr = (ar: string, en: string) => language.locale() === "ar" ? ar : en
  const design = createMemo(() => decode(props.content))
  const [selected, setSelected] = createSignal(0)
  const layer = () => design()?.layers[selected()]
  const [zoom, setZoom] = createSignal(100)
  const [drag, setDrag] = createSignal<CanvasDrag>(idleCanvasDrag)
  const dragging = () => drag().status === "dragging"
  let canvas: SVGSVGElement | undefined

  function point(event: PointerEvent) {
    const matrix = canvas?.getScreenCTM()
    if (!matrix) return
    const result = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    if (Number.isFinite(result.x) && Number.isFinite(result.y)) return { x: result.x, y: result.y }
  }
  function startDrag(event: PointerEvent, index: number, item: Layer) {
    if (props.disabled || dragging() || event.button !== 0 || !canvas) return
    const start = point(event)
    if (!start) return
    canvas.setPointerCapture(event.pointerId)
    setSelected(index)
    setDrag(state => transitionCanvasDrag(state, {
      type: "start", pointer: event.pointerId, layer: index, source: props.content, start, original: { x: item.x, y: item.y },
    }))
    event.preventDefault()
  }
  function updateDrag(event: PointerEvent) {
    if (!dragging()) return
    const next = point(event)
    if (next) setDrag(state => transitionCanvasDrag(state, { type: "move", pointer: event.pointerId, point: next }))
  }
  function endDrag(event: PointerEvent, apply: boolean) {
    if (apply) updateDrag(event)
    const state = drag(), current = design()
    setDrag(previous => transitionCanvasDrag(previous, { type: "end", pointer: event.pointerId }))
    if (!apply || state.status !== "dragging" || state.pointer !== event.pointerId ||
      state.source !== props.content || !current || (state.position.x === state.original.x && state.position.y === state.original.y)) return
    write({ ...current, layers: current.layers.map((item, i) => i === state.layer ? { ...item, ...state.position } : item) })
  }
  function position(item: Layer, index: number) {
    const state = drag()
    return state.status === "dragging" && state.layer === index && state.source === props.content ? state.position : item
  }

  function write(next: Design) {
    if (!props.disabled && valid(next)) props.onChange(encode(next))
  }

  function modify(change: Partial<Layer>) {
    const current = design()
    if (!current || !layer()) return
    write({ ...current, layers: current.layers.map((item, i) => i === selected() ? { ...item, ...change } : item) })
  }

  function add(kind: Layer["kind"]) {
    const current = design()
    if (!current || current.layers.length >= 24 || props.disabled) return
    const item: Layer = { kind, x: 40, y: 100, width: 200, height: kind === "text" ? 48 : 120, color: "#4b1d99", text: kind === "text" ? tr("عنوان", "Title") : "" }
    write({ ...current, layers: [...current.layers, item] })
    setSelected(current.layers.length)
  }

  function move(delta: number) {
    const current = design()
    if (!current || !layer() || props.disabled) return
    const index = selected(), destination = index + delta
    if (destination < 0 || destination >= current.layers.length) return
    const layers = [...current.layers]
    const previous = layers[index]
    layers[index] = layers[destination]
    layers[destination] = previous
    write({ ...current, layers })
    setSelected(destination)
  }

  return <details class="rounded-lg border border-v2-border-border-muted p-2">
    <summary class="cursor-pointer text-xs">{tr("استوديو التصميم", "Design Studio")}</summary>
    <Show when={design()} fallback={<p class="text-xs">{tr("يمكن تحرير هذا الملف من محرّر المصدر.", "This file can be edited in the source editor.")}</p>}>{current =>
      <div class="flex flex-col gap-2">
        <label class="text-xs flex items-center gap-2">{tr("تكبير اللوحة", "Canvas zoom")}
          <select class={field} disabled={dragging()} value={zoom()} onChange={e => setZoom(Number(e.currentTarget.value))}>
            <option value={100}>100%</option><option value={150}>150%</option><option value={200}>200%</option>
          </select>
        </label>
        <div class="max-h-96 overflow-auto" dir="ltr">
          <svg ref={canvas} viewBox="0 0 800 450" style={{ width: zoom() + "%" }} class="block max-w-none rounded" role="img" aria-label={tr("معاينة التصميم", "Design preview")}
            onPointerMove={updateDrag} onPointerUp={e => endDrag(e, true)} onPointerCancel={e => endDrag(e, false)} onLostPointerCapture={e => endDrag(e, false)}>
            <rect width="800" height="450" fill={current().background} />
            <For each={current().layers}>{(item, i) => <g class="touch-none cursor-move" onPointerDown={e => startDrag(e, i(), item)}>
              <Show when={item.kind === "text"} fallback={
                <rect x={position(item, i()).x} y={position(item, i()).y} width={item.width} height={item.height} fill={item.color} />
              }><text x={position(item, i()).x} y={position(item, i()).y} font-size={item.height} text-anchor={item.centered ? "middle" : undefined} fill={item.color}>{item.text}</text></Show>
            </g>}</For>
          </svg>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <label class="text-xs">{tr("الخلفية", "Background")} <input type="color" disabled={props.disabled || dragging()} value={current().background} onInput={e => write({ ...current(), background: e.currentTarget.value })} /></label>
          <button type="button" class={button} disabled={props.disabled || dragging() || current().layers.length >= 24} onClick={() => add("text")}>{tr("إضافة نص", "Add text")}</button>
          <button type="button" class={button} disabled={props.disabled || dragging() || current().layers.length >= 24} onClick={() => add("rect")}>{tr("إضافة مستطيل", "Add rectangle")}</button>
        </div>
        <label class="text-xs flex gap-2 items-center">{tr("الطبقة", "Layer")}
          <select class={field} value={layer() ? String(selected()) : ""} onChange={e => setSelected(Number(e.currentTarget.value))}>
            <option value="" disabled>{tr("اختر طبقة", "Select layer")}</option>
            <For each={current().layers}>{(item, index) => <option value={index()}>{index() + 1} · {item.kind === "text" ? item.text || tr("نص", "Text") : tr("مستطيل", "Rectangle")}</option>}</For>
          </select>
        </label>
        <Show when={layer()}>{item => <fieldset disabled={props.disabled || dragging()} class="flex flex-col gap-2">
          <Show when={item().kind === "text"}><input class={field} aria-label={tr("النص", "Text")} dir="auto" maxLength={160} value={item().text} onInput={e => modify({ text: e.currentTarget.value })} /></Show>
          <label class="text-xs">{tr("اللون", "Color")} <input type="color" value={item().color} onInput={e => modify({ color: e.currentTarget.value })} /></label>
          <label class="text-xs">X <input type="range" min="0" max="800" value={item().x} onInput={e => modify({ x: e.currentTarget.valueAsNumber })} /></label>
          <label class="text-xs">Y <input type="range" min="0" max="450" value={item().y} onInput={e => modify({ y: e.currentTarget.valueAsNumber })} /></label>
          <Show when={item().kind === "rect"}><label class="text-xs">{tr("العرض", "Width")} <input type="range" min="1" max="800" value={item().width} onInput={e => modify({ width: e.currentTarget.valueAsNumber })} /></label></Show>
          <label class="text-xs">{item().kind === "text" ? tr("حجم الخط", "Font size") : tr("الارتفاع", "Height")} <input type="range" min="1" max={item().kind === "text" ? 120 : 450} value={item().height} onInput={e => modify({ height: e.currentTarget.valueAsNumber })} /></label>
          <div class="flex flex-wrap gap-2">
            <button type="button" class={button} disabled={selected() >= current().layers.length - 1} onClick={() => move(1)}>{tr("للأمام", "Bring forward")}</button>
            <button type="button" class={button} disabled={selected() === 0} onClick={() => move(-1)}>{tr("للخلف", "Send backward")}</button>
            <button type="button" class={button} onClick={() => { write({ ...current(), layers: current().layers.filter((_, i) => i !== selected()) }); setSelected(0) }}>{tr("حذف الطبقة", "Remove layer")}</button>
          </div>
        </fieldset>}</Show>
      </div>}
    </Show>
  </details>
}
