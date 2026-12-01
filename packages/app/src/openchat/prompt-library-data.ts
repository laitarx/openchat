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
