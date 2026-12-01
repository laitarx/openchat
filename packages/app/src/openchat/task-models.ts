export const taskIDs = ["chat", "research", "code", "files", "data", "browser", "device", "images", "video", "voice", "work", "design", "office", "automation", "skills"] as const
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

/** Only prepare a visible draft. These templates grant no tools and execute nothing by themselves. */
const taskStarters: Record<TaskID, { en: string; ar: string }> = {
  chat: { en: "Help me with: ", ar: "ساعدني في: " },
  research: { en: "Research the following topic, verify accessible sources and cite URLs: ", ar: "ابحث في الموضوع التالي، وتحقق من المصادر المتاحة وأرفق روابطها: " },
  code: { en: "Inspect the project, propose changes and verify them with tests. Ask before destructive changes. Goal: ", ar: "افحص المشروع واقترح التعديلات وتحقق منها بالاختبارات. اطلب الموافقة قبل التغييرات المدمرة. الهدف: " },
  files: { en: "Inspect the supplied files and identify sources. Ask before modifying them. Goal: ", ar: "افحص الملفات المرفقة وحدد المصادر. اطلب الموافقة قبل تعديلها. الهدف: " },
  data: { en: "Analyze the supplied data, validate assumptions, and show reproducible results. Goal: ", ar: "حلل البيانات المرفقة وتحقق من الافتراضات واعرض نتائج قابلة لإعادة الاختبار. الهدف: " },
  browser: { en: "Use the available browser tools, show progress, and ask before sensitive actions. Goal: ", ar: "استخدم أدوات المتصفح المتاحة واعرض التقدم واطلب الموافقة قبل العمليات الحساسة. الهدف: " },
  device: { en: "Use only approved device tools in the configured scope. Ask before every sensitive action. Goal: ", ar: "استخدم أدوات الجهاز المصرح بها ضمن النطاق المحدد واطلب الموافقة قبل كل عملية حساسة. الهدف: " },
  images: { en: "Use a configured image engine if available. Ask before submitting the job. Image: ", ar: "استخدم محرك الصور المهيأ إن توفر واطلب الموافقة قبل التنفيذ. الصورة: " },
  video: { en: "Use a configured video engine if available. Ask before submitting the job. Video: ", ar: "استخدم محرك الفيديو المهيأ إن توفر واطلب الموافقة قبل التنفيذ. الفيديو: " },
  voice: { en: "Use the configured audio tools only with explicit consent. Goal: ", ar: "استخدم أدوات الصوت المهيأة بعد الموافقة الصريحة فقط. الهدف: " },
  work: { en: "Plan and execute this task using the available tools. Report progress, ask before sensitive changes, and verify deliverables. Goal: ", ar: "خطط للمهمة ونفذها بالأدوات المتاحة واعرض التقدم واطلب الموافقة قبل التغييرات الحساسة وتحقق من المخرجات. الهدف: " },
  design: { en: "Prepare a design concept and editable deliverables using available design tools. Goal: ", ar: "جهز تصورًا تصميميًا ومخرجات قابلة للتحرير باستخدام الأدوات المتاحة. الهدف: " },
  office: { en: "Create or revise the requested document, spreadsheet or presentation with available tools. Verify the output. Goal: ", ar: "أنشئ أو راجع المستند أو الجدول أو العرض المطلوب بالأدوات المتاحة وتحقق من المخرجات. الهدف: " },
  automation: { en: "Plan the automation, explain trigger, scope and actions, and ask before scheduling or enabling it. Goal: ", ar: "خطط للأتمتة واشرح المشغّل والنطاق والإجراءات واطلب الموافقة قبل جدولتها أو تفعيلها. الهدف: " },
  skills: { en: "Prepare a reusable Agent Skill with a clear scope, instructions, and tests. Review before installing or running scripts. Goal: ", ar: "جهز مهارة Agent Skill قابلة لإعادة الاستخدام بنطاق وتعليمات واختبارات واضحة. راجعها قبل تثبيتها أو تشغيل سكربتاتها. الهدف: " },
}
export function taskStarter(task: TaskID, locale: "en" | "ar") {
  return taskStarters[task][locale]
}
