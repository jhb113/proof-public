import { expect, test } from "@playwright/test";
import { parseReviewAnswers, validateQuestions } from "../src/lib/ideas/questions";
import { validateIdeaInput } from "../src/lib/ideas/types";

const base = {title: "물 줄 때를 알려주는 화분 받침", problem: "출장 다녀오면 화분 잎이 처져 있어요.", solution: "흙이 마르면 불빛으로 알려주는 받침입니다.", category: "홈리빙", visibility: "published"};
const questions = [{text: "전용 화분을 새로 사야 해도 쓰겠어요?", options: ["네", "받침형이면", "아니요"]}, {text: "어디에 두고 쓰겠어요?", options: []}];

test("questions accept 0 or 2-5 trimmed, distinct options", () => {
  expect(validateQuestions([{text: "  전용 화분이어도 쓰겠어요?  ", options: [" 네 ", "아니요"]}]).data)
    .toEqual([{text: "전용 화분이어도 쓰겠어요?", options: ["네", "아니요"]}]);
  expect(validateQuestions(questions).data).toHaveLength(2);
  expect(validateQuestions([{text: "좋아요?", options: []}]).error).toBeTruthy();
  expect(validateQuestions([{text: "전용 화분이어도 쓰겠어요?", options: ["네"]}]).error).toBeTruthy();
  expect(validateQuestions([{text: "전용 화분이어도 쓰겠어요?", options: ["네", "네"]}]).error).toBeTruthy();
  expect(validateQuestions([...questions, ...questions]).error).toBeTruthy();
  expect(validateQuestions([{text: "전용 화분이어도 쓰겠어요?", options: [], extra: 1}]).error).toBeTruthy();
});

test("an idea carries its workaround, questions and method access", () => {
  const result = validateIdeaInput({...base, workaround: "달력 알림을 맞춰 두지만 결국 꺼요.", questions, solution_access: "contributors"});
  expect(result.data).toMatchObject({workaround: "달력 알림을 맞춰 두지만 결국 꺼요.", questions, solution_access: "contributors"});
  expect(validateIdeaInput({...base, workaround: ""}).data?.workaround).toBeNull();
  expect(validateIdeaInput({...base, workaround: "짧아요"}).error).toBeTruthy();
  expect(validateIdeaInput({...base, solution_access: "friends"}).error).toBeTruthy();
  expect(validateIdeaInput(base).data).not.toHaveProperty("questions");
});

test("review answers match the idea's questions", () => {
  expect(parseReviewAnswers({experience: "often", answers: [{question: 0, choice: 1}, {question: 1, note: " 거실 창가 "}]}, questions))
    .toEqual({experience: "often", answers: [{question: 0, choice: 1, note: null}, {question: 1, choice: null, note: "거실 창가"}]});
  expect(parseReviewAnswers({experience: null, answers: []}, questions)).toEqual({experience: null, answers: []});
  expect(parseReviewAnswers({answers: [{question: 0, choice: 3}]}, questions)).toBeNull();
  expect(parseReviewAnswers({answers: [{question: 1, choice: 0}]}, questions)).toBeNull();
  expect(parseReviewAnswers({answers: [{question: 0}]}, questions)).toBeNull();
  expect(parseReviewAnswers({answers: [{question: 0, choice: 0}, {question: 0, choice: 1}]}, questions)).toBeNull();
  expect(parseReviewAnswers({experience: "always", answers: []}, questions)).toBeNull();
});
