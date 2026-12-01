import { createEffect, createSignal, on, onCleanup, type Accessor } from "solid-js"
import type { SessionMessageInfo } from "@opencode/client/promise"
import type { CommandOption } from "@/shell/commands/command"
import { useLanguage } from "@/runtime/i18n/language"
import { showToast } from "@/shell/notifications/toast"
import { latestSpeechText, speechLanguage } from "./speech-text"

export function useOpenChatSpeech(input: {
  messages: Accessor<readonly SessionMessageInfo[]>
  revertID: Accessor<string | undefined>
  sessionKey: Accessor<string>
}) {
  const language = useLanguage()
  const [playing, setPlaying] = createSignal(false)
  let current: SpeechSynthesisUtterance | undefined
  const available = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window
  const message = () => latestSpeechText(input.messages(), input.revertID())
  const ar = () => language.locale() === "ar"

  function stop() {
    if (!current) return
    current = undefined
    window.speechSynthesis.cancel()
    setPlaying(false)
  }

  function read() {
    if (!available()) return
    const text = message()
    if (!text) return
    stop()
    const synth = window.speechSynthesis
    const lang = speechLanguage(text, language.locale())
    const voices = synth.getVoices().filter((voice) => voice.localService)
    const voice = voices.find((item) => item.lang.toLowerCase().split("-")[0] === lang.toLowerCase().split("-")[0])
    if (!voice) {
      showToast({ variant: "error", title: ar() ? "لا يوجد صوت محلي مناسب لهذه اللغة" : "No matching local voice is installed" })
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    current = utterance
    setPlaying(true)
    utterance.onend = () => {
      if (current !== utterance) return
      current = undefined
      setPlaying(false)
    }
    utterance.onerror = () => {
      if (current !== utterance) return
      current = undefined
      setPlaying(false)
      showToast({ variant: "error", title: ar() ? "تعذرت القراءة الصوتية" : "Speech playback failed" })
    }
    try {
      synth.speak(utterance)
    } catch {
      current = undefined
      setPlaying(false)
      showToast({ variant: "error", title: ar() ? "تعذرت القراءة الصوتية" : "Speech playback failed" })
    }
  }

  createEffect(on(input.sessionKey, stop, { defer: true }))
  onCleanup(stop)

  return {
    read,
    stop,
    playing,
    commands: (): CommandOption[] => [
      {
        id: "openchat.readAloud",
        title: ar() ? "قراءة آخر رد صوتيًا" : "Read latest reply aloud",
        category: "OpenChat",
        slash: "read-aloud",
        disabled: !available() || !message() || playing(),
        onSelect: read,
      },
      {
        id: "openchat.stopReading",
        title: ar() ? "إيقاف القراءة الصوتية" : "Stop reading aloud",
        category: "OpenChat",
        disabled: !playing(),
        onSelect: stop,
      },
    ],
  }
}
