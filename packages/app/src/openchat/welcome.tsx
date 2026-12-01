import { OpenChatPromptLibrary } from "./prompt-library"
import { For, Show } from "solid-js"
import { useDialog } from "@opencode/ui/context/dialog"
import { useCommand } from "@/shell/commands/command"
import { useLanguage } from "@/runtime/i18n/language"
import { DialogSelectModelUnpaid } from "@/providers/models/unpaid"
import type { ComposerModel } from "@/composer/model"

const copy = {
  en: {
    title: "What can I help you with?",
    note: "No OpenChat subscription required. Model providers may have their own costs and limits.",
    free: "Free models",
    connect: "Connect a provider",
    models: "All available models",
    usage: "Usage",
    suggestions: [
      { label: "Create a calculator", prompt: "Create an interactive calculator as a fenced openchat-calculator JSON block with title, optional unit, operation (add, subtract, multiply, divide, percentOf, or percentChange), left and right objects with label and numeric value. Choose the appropriate operation; explain assumptions, do not invent unknown values. Task: " },
      { label: "Visualize data", prompt: "Present the following data using a fenced openchat-chart block containing only JSON with title, optional unit, and data array of {label,value} entries (finite numbers, at most 30). Do not invent data. Data: " },
      { label: "Create a practice quiz", prompt: "Create a practice quiz in a fenced openchat-quiz JSON block with title and questions (1–10), each containing question, options (2–5 distinct strings), correct (zero-based index), and optional explanation. Verify each answer. Topic: " },
      { label: "Create an interactive form", prompt: "Create a local form as a fenced openchat-form JSON block with title and fields (1–12), each with unique ASCII id, label, type (text, number, choice, checkbox), optional required boolean, and options (2–12 distinct strings) for choice only. Do not request secrets. Task: " },
      { label: "Learn something", prompt: "Explain this topic step by step: " },
      { label: "Write an editable draft", prompt: "Write an editable draft for the following task. Return a fenced openchat-writing JSON block with title, format (text or markdown), and text containing the complete draft. Do not invent facts. Task: " },
      { label: "Review code", prompt: "Review the relevant code and suggest improvements. Do not change files yet." },
      { label: "Plan a project", prompt: "Create a practical step-by-step plan for " },
      { label: "Research a topic", prompt: "Research the following topic using available search and browser tools. If the OpenChat research_collect tool is available, prepare 2–4 distinct queries and request approval to collect evidence from multiple sources. Check primary sources and dates, cite exact accessible source URLs, separate fetched evidence from snippets and say if web access is unavailable. Topic: " },
      { label: "Analyze files", prompt: "Analyze the files I provide. Identify the source of each finding, state limitations and ask before modifying anything. Goal: " },
    ],
  },
  ar: {
    title: "كيف أقدر أساعدك اليوم؟",
    note: "لا يتطلب OpenChat اشتراكًا. قد يفرض مزود النموذج تكاليف أو حدودًا خاصة به.",
    free: "النماذج المجانية",
    connect: "ربط مزود نموذج",
    models: "كل النماذج المتاحة",
    usage: "الاستهلاك",
    suggestions: [
      { label: "إنشاء حاسبة", prompt: "أنشئ حاسبة تفاعلية باستخدام كتلة openchat-calculator بصيغة JSON مع title وunit اختياري وoperation من add أو subtract أو multiply أو divide أو percentOf أو percentChange وكائنين left وright لكل منهما label وvalue رقمي. اختر العملية المناسبة ووضح الافتراضات. المطلوب: " },
      { label: "رسم البيانات", prompt: "اعرض البيانات التالية في كتلة كود openchat-chart تحتوي JSON فقط مع title وunit اختياري ومصفوفة data من عناصر label وvalue (أعداد منتهية وبحد أقصى 30 عنصرًا). لا تختلق البيانات. البيانات: " },
      { label: "اختبار تفاعلي", prompt: "أنشئ اختبارًا تدريبيًا في كتلة openchat-quiz بصيغة JSON تحتوي title وquestions (من 1 إلى 10)، لكل سؤال question وoptions (من خيارين إلى خمسة خيارات مختلفة) وcorrect (رقم الخيار يبدأ من الصفر) وexplanation اختياري. تحقق من صحة الإجابات. الموضوع: " },
      { label: "إنشاء نموذج تفاعلي", prompt: "أنشئ نموذجًا محليًا في كتلة openchat-form بصيغة JSON تحتوي title وfields (من 1 إلى 12)، لكل حقل id فريد بالإنجليزية وlabel وtype من text أو number أو choice أو checkbox، وrequired اختياري، وoptions من خيارين إلى 12 لحقل choice فقط. لا تطلب أسرارًا. المطلوب: " },
      { label: "تعلم شيئًا جديدًا", prompt: "اشرح لي هذا الموضوع خطوة بخطوة: " },
      { label: "كتابة مسودة قابلة للتحرير", prompt: "اكتب مسودة قابلة للتحرير للمطلوب التالي. أعد كتلة openchat-writing بصيغة JSON تتضمن title وformat (text أو markdown) وtext بالنص الكامل. لا تختلق الحقائق. المطلوب: " },
      { label: "مراجعة الكود", prompt: "راجع الكود المعني واقترح تحسينات دون تعديل الملفات الآن." },
      { label: "التخطيط لمشروع", prompt: "ضع لي خطة عملية خطوة بخطوة من أجل " },
      { label: "البحث والتحقق", prompt: "ابحث في الموضوع التالي باستخدام أدوات البحث والتصفح المتاحة. إذا توفرت أداة research_collect فجهز استعلامين إلى أربعة واطلب الموافقة على جمع الأدلة من مصادر متعددة. تحقق من المصادر الأولية والتواريخ، وأرفق الروابط، وميّز النصوص المسترجعة عن مقتطفات البحث، وصرّح إن لم يتوفر الإنترنت. الموضوع: " },
      { label: "تحليل الملفات", prompt: "حلل الملفات التي أرفقها، واذكر مصدر كل نتيجة والقيود، ولا تعدّل أي ملف دون إذني. الهدف: " },
    ],
  },
}

export function OpenChatWelcome() {
  const language = useLanguage()
  const content = () => copy[language.locale() === "ar" ? "ar" : "en"]

  return (
    <header data-slot="openchat-welcome" class="flex flex-col items-center gap-3 text-center">
      <span class="text-sm font-medium tracking-wide text-v2-text-text-muted" lang="en" dir="ltr">
        OpenChat
      </span>
      <h1 dir="auto" lang={language.locale() === "ar" ? "ar" : "en"} class="text-[clamp(24px,4cqw,36px)] font-medium leading-[1.25] text-v2-text-text-base">
        {content().title}
      </h1>
    </header>
  )
}

const actionClass =
  "min-h-9 rounded-lg border border-v2-border-border-muted px-3 py-2 text-start text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-base hover:bg-v2-overlay-simple-overlay-hover focus-visible:-outline-offset-2"

export function OpenChatQuickActions(props: { composer: ComposerModel }) {
  const language = useLanguage()
  const command = useCommand()
  const dialog = useDialog()
  const content = () => copy[language.locale() === "ar" ? "ar" : "en"]
  const blank = () =>
    props.composer.mode() === "normal" &&
    !props.composer.value().trim() &&
    props.composer.parts().every((part) => part.type === "text") &&
    props.composer.uploads().length === 0

  function fill(prompt: string) {
    if (!blank()) return
    props.composer.onInput(prompt, [{ type: "text", content: prompt, start: 0, end: prompt.length }], prompt.length)
    props.composer.restoreFocus(prompt.length)
  }

  return (
    <section data-slot="openchat-quick-actions" class="flex flex-col gap-3">
      <Show when={blank()}>
        <div class="grid grid-cols-2 gap-2 @max-[420px]:grid-cols-1">
          <For each={content().suggestions}>
            {(item) => (
              <button type="button" class={actionClass} onClick={() => fill(item.prompt)}>
                {item.label}
              </button>
            )}
          </For>
        </div>
      </Show>
      <div class="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          class={actionClass}
          onClick={() => void dialog.show(() => <DialogSelectModelUnpaid model={props.composer.model.selection} />)}
        >
          {content().free}
        </button>
        <button type="button" class={actionClass} onClick={() => command.trigger("provider.connect")}>
          {content().connect}
        </button>
        <button type="button" class={actionClass} onClick={() => command.trigger("model.choose")}>
          {content().models}
        </button>
        <button type="button" class={actionClass} onClick={() => command.trigger("usage.view")}>
          {content().usage}
        </button>
      </div>
      <OpenChatPromptLibrary composer={props.composer} />
      <p dir="auto" class="text-center text-xs leading-5 text-v2-text-text-muted">{content().note}</p>
    </section>
  )
}
