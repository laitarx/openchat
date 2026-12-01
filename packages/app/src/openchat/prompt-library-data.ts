export const MAX_TEMPLATES = 50
export const MAX_TEMPLATE_TEXT = 8000
export type PromptTemplate = { id: string; title: string; text: string }

export function validTemplate(items: readonly PromptTemplate[], draft: PromptTemplate) {
  const title = draft.title.trim()
  return !!title && title.length <= 100 && !!draft.text.trim() && draft.text.length <= MAX_TEMPLATE_TEXT &&
    (items.some((item) => item.id === draft.id) || items.length < MAX_TEMPLATES) &&
    !items.some((item) => item.id !== draft.id && item.title.trim().toLocaleLowerCase() === title.toLocaleLowerCase())
}

export function saveTemplate(items: readonly PromptTemplate[], draft: PromptTemplate): PromptTemplate[] | undefined {
  if (!draft.id || !validTemplate(items, draft)) return
  const item = { id: draft.id, title: draft.title.trim(), text: draft.text.trim() }
  return items.some((old) => old.id === item.id) ? items.map((old) => old.id === item.id ? item : { ...old }) : [...items.map((old) => ({ ...old })), item]
}

export function searchTemplates(items: readonly PromptTemplate[], query: string) {
  const term = query.trim().toLocaleLowerCase()
  return items.filter((item) => !term || (item.title + "\n" + item.text).toLocaleLowerCase().includes(term))
}

/** Portable library backup, no server identities or automatic submission. */
export function exportTemplates(items: readonly PromptTemplate[]) {
  return JSON.stringify({ format: "openchat-prompts-v1", prompts: items.map(({title,text})=>({title,text})) }, null, 2)
}
export function importTemplates(raw: string, current: readonly PromptTemplate[], makeID: () => string): PromptTemplate[] | undefined {
  if (raw.length > 500000 || new TextEncoder().encode(raw).length > 1500000) return
  try {
    const data = JSON.parse(raw)
    if (data?.format !== "openchat-prompts-v1" || !Array.isArray(data.prompts) || data.prompts.length > MAX_TEMPLATES) return
    let next = current.map(item => ({...item}))
    for (const p of data.prompts) {
      if (!p || typeof p.title !== "string" || typeof p.text !== "string") return
      if (next.some(item => item.title.trim().toLocaleLowerCase() === p.title.trim().toLocaleLowerCase())) return
      const id = makeID()
      if (!id || next.some(item => item.id === id)) return
      const saved = saveTemplate(next, { id, title: p.title, text: p.text })
      if (!saved) return
      next = saved
    }
    return next
  } catch { return }
}
export function promptVariables(text: string) {
  return [...new Set(Array.from(text.matchAll(/\{\{([a-zA-Z][a-zA-Z0-9_]{0,39})\}\}/g), match => match[1]))]
}
export function expandPrompt(text: string, values: Record<string,string>): string | undefined {
  const variables = promptVariables(text)
  if (variables.some(name => !Object.hasOwn(values,name) || !values[name].trim())) return
  const result = text.replace(/\{\{([a-zA-Z][a-zA-Z0-9_]{0,39})\}\}/g, (_,name: string)=>values[name])
  return result.length <= MAX_TEMPLATE_TEXT ? result : undefined
}
