import { expect, test } from "@playwright/test";
import { parseReviewAnswers, validateQuestions } from "../src/lib/ideas/questions";
import { validateIdeaInput } from "../src/lib/ideas/types";
import { writingChecks } from "../src/lib/ideas/writing-checks";
import { installBackendFixture } from "./helpers/backend-fixture";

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

test("the writing check follows what has been written", () => {
  const empty = writingChecks({problem: "", workaround: "", solution: "", questions: []});
  expect(empty.every(check => !check.done)).toBe(true);
  const written = writingChecks({
    problem: "지난주 출장 다녀왔더니 몬스테라 잎이 다 처져 있었어요. 달력 알림은 출장 중이라 무시했고요.",
    workaround: "달력 알림을 맞춰 두지만 결국 꺼요.",
    solution: "흙이 마르면 불빛으로 알려주는 받침입니다.",
    questions: [{text: "2만 원대라면 몇 개를 사겠어요?", options: []}],
  });
  expect(written.every(check => check.done)).toBe(true);
  const closed = writingChecks({problem: "", workaround: "", solution: "", questions: [{text: "이 아이디어 좋은가요?", options: []}]});
  expect(closed.find(check => check.key === "questions")?.done).toBe(true);
  expect(closed.find(check => check.key === "open")?.done).toBe(false);
});

test("an idea is written in thinking order and its method can be held back (UI fixture)", async ({page}) => {
  const state = await installBackendFixture(page);
  await page.goto("/ideas/new");
  await page.getByLabel("아이디어 이름").fill(base.title);
  await page.getByLabel("한 줄 소개").fill("물 줄 때를 불빛으로 알려주는 받침");
  await page.getByLabel("대상 사용자").fill("식물을 처음 키우는 1인 가구");
  const check = page.getByRole("complementary", {name: "글 점검"});
  await expect(check).toContainText("0/5");
  await page.getByLabel("이 문제를 마지막으로 겪은 장면").fill("지난주 출장 다녀왔더니 몬스테라 잎이 다 처져 있었어요. 달력 알림은 출장 중이라 무시했고요.");
  await page.getByLabel("지금은 어떻게 버티고 있나요").fill("달력 알림을 맞춰 두지만 식물 상태와 상관없이 울려서 결국 꺼요.");
  await page.getByLabel("내가 생각한 방법").fill(base.solution);
  await page.getByRole("button", {name: "질문 추가"}).click();
  await page.getByRole("textbox", {name: /^질문 1/}).fill(questions[0].text);
  await page.getByLabel("선택지").fill(questions[0].options.join("\n"));
  await expect(check).toContainText("5/5");
  await page.getByText("평가를 남긴 사람", {exact: true}).click();
  await page.getByRole("button", {name: "아이디어 공개하기"}).click();

  await expect(page.getByRole("heading", {name: "지금은 이렇게 버텨요"})).toBeVisible();
  await expect(page.getByText(questions[0].text)).toBeVisible();
  await expect(page.getByText("받침형이면", {exact: true})).toBeVisible();
  const activity = page.getByRole("region", {name: "해결 방법 열람 기록"});
  await expect(activity).toContainText("평가를 남긴 사람");
  await expect(activity).toContainText("하린 · 2번");
  await expect(activity.getByRole("button", {name: "승인"})).toBeVisible();
  expect(state.ideas[0]).toMatchObject({solutionAccess: "contributors", questions: [questions[0]]});

  state.user = {id: "22222222-2222-4222-8222-222222222222", displayName: "다른 사용자"};
  Object.assign(state.ideas[0], {solution: "", solutionLocked: true, solutionAccess: "approved"});
  await page.goto(`/ideas/${state.ideas[0].id}`);
  await expect(page.getByText("해결 방법은 내가 승인한 사람에게 공개돼요")).toBeVisible();
  await expect(page.getByText(base.solution)).toHaveCount(0);
  await expect(page.getByRole("region", {name: "해결 방법 열람 기록"})).toHaveCount(0);
  await page.getByRole("button", {name: "열람 요청하기"}).click();
  await expect(page.getByText("열람을 요청했어요.")).toBeVisible();
});