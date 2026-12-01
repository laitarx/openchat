export const taskIDs = ["chat", "research", "code", "files", "data", "browser", "device", "images", "video", "voice"] as const
export type TaskID = (typeof taskIDs)[number]
export type TaskModel = { providerID: string; modelID: string }

export function taskModelAvailable(saved: TaskModel, models: readonly { id: string; provider: { id: string } }[]) {
  return models.some((model) => model.id === saved.modelID && model.provider.id === saved.providerID)
}

export function taskModelKey(model: TaskModel) {
  return JSON.stringify([model.providerID, model.modelID])
}

export function taskModelChoice(key: string, models: readonly { id: string; provider: { id: string } }[]): TaskModel | undefined {
  const model = models.find((item) => taskModelKey({ providerID: item.provider.id, modelID: item.id }) === key)
  return model && { providerID: model.provider.id, modelID: model.id }
}
