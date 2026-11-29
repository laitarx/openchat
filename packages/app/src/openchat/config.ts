/** Keep the upstream interface available for regression checks and power users. */
export function openchatEnabled(value: "0" | "1" | undefined) {
  return value !== "0"
}

export const OPENCHAT_ENABLED = openchatEnabled(import.meta.env.VITE_OPENCHAT_CHAT_HOME)
