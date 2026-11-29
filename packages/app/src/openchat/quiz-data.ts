import { Option, Schema } from "effect"

const Question = Schema.Struct({
  question: Schema.String,
  options: Schema.Array(Schema.String),
  correct: Schema.Int,
  explanation: Schema.optional(Schema.String),
})
const Quiz = Schema.Struct({ title: Schema.String, questions: Schema.Array(Question) })
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Quiz))
export type QuizData = typeof Quiz.Type

export function parseQuiz(source: string): QuizData | undefined {
  if (source.length > 24_000) return
  const quiz = Option.getOrUndefined(decode(source))
  if (!quiz || !quiz.title.trim() || quiz.title.length > 150 || quiz.questions.length < 1 || quiz.questions.length > 10) return
  for (const question of quiz.questions) {
    if (!question.question.trim() || question.question.length > 600 ||
        question.options.length < 2 || question.options.length > 5 ||
        question.options.some(option => !option.trim() || option.length > 400) ||
        new Set(question.options.map(option => option.trim())).size !== question.options.length ||
        question.correct < 0 || question.correct >= question.options.length ||
        (question.explanation?.length ?? 0) > 1200) return
  }
  return quiz
}
export function scoreQuiz(quiz: QuizData, answers: Readonly<Record<number, number>>) {
  if (quiz.questions.some((question, i) => !Number.isInteger(answers[i]) || answers[i]! < 0 || answers[i]! >= question.options.length)) return
  return quiz.questions.reduce((score, question, i) => score + Number(answers[i] === question.correct), 0)
}
