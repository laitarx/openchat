import { expect, test } from "bun:test"
import { parseQuiz, scoreQuiz } from "./quiz-data"

const example = { title: "Quiz", questions: [
  { question: "Two plus two?", options: ["3", "4"], correct: 1, explanation: "2 + 2 = 4" },
  { question: "Capital of Saudi Arabia?", options: ["Riyadh", "Jeddah"], correct: 0 },
] }
test("quiz parsing and grading validate all options and bounds", () => {
  const quiz = parseQuiz(JSON.stringify(example))!
  expect(quiz).toBeDefined()
  expect(scoreQuiz(quiz, {0: 1, 1: 0})).toBe(2)
  expect(scoreQuiz(quiz, {0: 0, 1: 0})).toBe(1)
  expect(scoreQuiz(quiz, {0: 1})).toBeUndefined()
  expect(parseQuiz(JSON.stringify({...example, questions: [{...example.questions[0], correct: 2}]}))).toBeUndefined()
  expect(parseQuiz(JSON.stringify({...example, questions: [{...example.questions[0], options: ["4", "4"]}]}))).toBeUndefined()
})
