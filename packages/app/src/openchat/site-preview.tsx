import { createMemo, createSignal, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { validArtifactPath } from "./artifact-package"

const tags = new Set("a abbr article aside b blockquote br caption code dd div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i kbd li main mark nav ol p pre q s section small span strong sub sup table tbody td th thead time tr u ul".split(" "))
const attributes = ["class", "dir", "id", "lang", "role", "style", "title", "colspan", "rowspan"] as const
const policy = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"

function staticPage(path: string, files: Record<string, string>) {
  const source = files[path]
  if (!source || source.length > 200000 || !validArtifactPath(path)) return
  const template = document.createElement("template")
  template.innerHTML = source
  const doc = document.implementation.createHTMLDocument("")
  doc.documentElement.lang = "en"
  const csp = doc.createElement("meta")
  csp.httpEquiv = "Content-Security-Policy"
  csp.content = policy
  doc.head.prepend(csp)
  const viewport = doc.createElement("meta")
  viewport.name = "viewport"
  viewport.content = "width=device-width, initial-scale=1"
  doc.head.append(viewport)

  let styleBudget = 100000
  for (const element of template.content.querySelectorAll("style, link[rel=stylesheet]")) {
    let css = element.localName === "style" ? element.textContent : undefined
    const href = element.getAttribute("href")
    if (href && /^[a-zA-Z0-9_./-]+\.css$/i.test(href) && !href.startsWith("//")) {
      const resolved = new URL(href, "https://openchat.invalid/" + path).pathname.slice(1)
      if (validArtifactPath(resolved) && Object.hasOwn(files, resolved)) css = files[resolved]
    }
    if (!css || css.length > styleBudget) continue
    styleBudget -= css.length
    const style = doc.createElement("style")
    // HTML raw-text serialization must never produce a literal closing style tag.
    style.textContent = css.replaceAll("<", "\\3c ")
    doc.head.append(style)
  }

  let remaining = 5000
  function copy(node: Node, parent: HTMLElement, depth: number) {
    if (--remaining < 0 || depth > 64) return
    if (node.nodeType === Node.TEXT_NODE) {
      parent.append(doc.createTextNode(node.textContent ?? ""))
      return
    }
    if (!(node instanceof Element) || node.namespaceURI !== "http://www.w3.org/1999/xhtml") return
    if (!tags.has(node.localName)) return
    const safe = doc.createElement(node.localName)
    for (const name of attributes) {
      const value = node.getAttribute(name)
      if (value !== null) safe.setAttribute(name, value)
    }
    const href = node.getAttribute("href")
    if (node.localName === "a" && href && /^#[a-zA-Z0-9_-]+$/.test(href)) safe.setAttribute("href", href)
    parent.append(safe)
    for (const child of node.childNodes) {
      if (remaining < 0) break
      copy(child, safe, depth + 1)
    }
  }
  for (const node of template.content.childNodes) {
    if (remaining < 0) break
    copy(node, doc.body, 0)
  }
  return "<!doctype html>\n" + doc.documentElement.outerHTML
}

export function OpenChatSitePreview(props: { filename: string; files: Record<string, string> }) {
  const language = useLanguage()
  const tr = (ar: string, en: string) => language.locale() === "ar" ? ar : en
  const [open, setOpen] = createSignal(false)
  const [width, setWidth] = createSignal("full")
  const source = createMemo(() => open() ? staticPage(props.filename, props.files) : undefined)
  const title = () => tr("معاينة الصفحة", "Page preview")
  return <details class="rounded-lg border border-v2-border-border-muted p-2" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary class="cursor-pointer text-xs">{title()}</summary>
    <Show when={open()}>
      <p class="my-2 text-xs">{tr("معاينة HTML وCSS من ملفات المشروع. السكربتات والاتصالات الخارجية معطّلة.", "Preview HTML and CSS from project files. Scripts and external requests are disabled.")}</p>
      <label class="flex items-center gap-2 pb-2 text-xs">{tr("عرض الشاشة", "Viewport")}
        <select class="rounded border border-v2-border-border-muted p-1" value={width()} onChange={e => setWidth(e.currentTarget.value)}>
          <option value="full">{tr("متجاوب", "Responsive")}</option>
          <option value="390">{tr("هاتف", "Phone")}</option>
          <option value="768">{tr("جهاز لوحي", "Tablet")}</option>
        </select>
      </label>
      <Show when={source()} fallback={<p class="text-xs">{tr("احفظ محتوى HTML في هذا الملف للمعاينة.", "Add HTML to this file to preview it.")}</p>}>{html =>
        <div class="mx-auto w-full" style={{ "max-width": width() === "full" ? undefined : width() + "px" }}>
          <iframe title={title()} sandbox="" referrerpolicy="no-referrer" srcdoc={html()} class="h-96 w-full rounded border border-v2-border-border-muted bg-white" />
        </div>
      }</Show>
    </Show>
  </details>
}
