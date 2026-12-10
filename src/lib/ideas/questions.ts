// Questions a creator asks reviewers, who may read the method, and how reviewers answer.
// These rules mirror the database checks in 20261210120000_idea_questions_solution_access.sql.

export const solutionAccessLevels = ["public", "members", "contributors", "approved"] as const;
export type SolutionAccess = typeof solutionAccessLevels[number];
export const solutionAccessLabels: Record<SolutionAccess, string> = {
  public: "전체 공개",
  members: "로그인한 회원",
  contributors: "평가를 남긴 사람",
  approved: "내가 승인한 사람",
};

export const experienceLevels = ["often", "sometimes", "never"] as const;
export type Experience = typeof experienceLevels[number];
export const experienceLabels: Record<Experience, string> = {often: "자주 겪어요", sometimes: "가끔 겪어요", never: "겪어본 적 없어요"};

export type IdeaQuestion = {text: string; options: string[]};
export type QuestionAnswer = {question: number; choice?: number | null; note?: string | null};
export type ReviewAnswers = {experience: Experience | null; answers: QuestionAnswer[]};

export const maxQuestions = 3;
export const questionLength = {min: 5, max: 140} as const;
export const optionLength = {min: 1, max: 40} as const;
export const maxOptions = 5;
export const answerNoteMax = 200;
export const workaroundLength = {min: 10, max: 2000} as const;

export type QuestionResult = {question: number; text: string; options: string[]; counts: number[]; answered: number; notes: string[]};
export type QuestionResults =
  | {locked: true; respondents: number}
  | {locked: false; respondents: number; experience: Record<Experience, number>; questions: QuestionResult[]};

export const isSolutionAccess = (value: unknown): value is SolutionAccess =>
  typeof value === "string" && solutionAccessLevels.some(level => level === value);

export function validateQuestions(value: unknown): {data: IdeaQuestion[]; error?: never} | {error: string; data?: never} {
  if (!Array.isArray(value) || value.length > maxQuestions) return {error: `질문은 ${maxQuestions}개까지 적을 수 있어요.`};
  const questions: IdeaQuestion[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return {error: "질문 형식을 확인해주세요."};
    const {text, options, ...extra} = item as Record<string, unknown>;
    if (Object.keys(extra).length || typeof text !== "string" || !Array.isArray(options)) return {error: "질문 형식을 확인해주세요."};
    const clean = text.trim();
    if (clean.length < questionLength.min || clean.length > questionLength.max)
      return {error: `질문은 ${questionLength.min}~${questionLength.max}자로 적어주세요.`};
    if (options.length === 1 || options.length > maxOptions) return {error: `선택지는 없거나 2~${maxOptions}개로 적어주세요.`};
    if (options.some(option => typeof option !== "string")) return {error: "선택지 형식을 확인해주세요."};
    const choices = (options as string[]).map(option => option.trim());
    if (choices.some(option => option.length < optionLength.min || option.length > optionLength.max))
      return {error: `선택지는 ${optionLength.min}~${optionLength.max}자로 적어주세요.`};
    if (new Set(choices).size !== choices.length) return {error: "같은 선택지가 두 번 들어 있어요."};
    questions.push({text: clean, options: choices});
  }
  return {data: questions};
}

/** Answers as sent with a review. Checked against the idea's questions when they are known. */
export function parseReviewAnswers(value: unknown, questions?: IdeaQuestion[]): ReviewAnswers | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const {experience = null, answers = [], ...extra} = value as Record<string, unknown>;
  if (Object.keys(extra).length) return null;
  if (experience !== null && !experienceLevels.some(level => level === experience)) return null;
  if (!Array.isArray(answers) || answers.length > (questions?.length ?? maxQuestions)) return null;
  const seen = new Set<number>();
  const clean: QuestionAnswer[] = [];
  for (const item of answers) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const {question, choice = null, note = null, ...rest} = item as Record<string, unknown>;
    if (Object.keys(rest).length || typeof question !== "number" || !Number.isInteger(question) || question < 0 || seen.has(question)) return null;
    if (questions && question >= questions.length) return null;
    if (choice !== null && (typeof choice !== "number" || !Number.isInteger(choice) || choice < 0)) return null;
    if (choice !== null && questions && choice >= questions[question].options.length) return null;
    if (note !== null && typeof note !== "string") return null;
    const text = typeof note === "string" ? note.trim() : "";
    if (text.length > answerNoteMax || (choice === null && !text)) return null;
    seen.add(question);
    clean.push({question, choice: choice as number | null, note: text || null});
  }
  return {experience: experience as Experience | null, answers: clean};
}

/** Answers as the review form collects them: radios answer-N with the option index, inputs answer-note-N. */
export function readReviewAnswers(form: FormData, questions: IdeaQuestion[]): ReviewAnswers | null {
  const experience = experienceLevels.find(level => level === form.get("experience")) ?? null;
  const answers: QuestionAnswer[] = questions.flatMap((question, index) => {
    const picked = form.get(`answer-${index}`);
    const choice = typeof picked === "string" && /^\d+$/.test(picked) && Number(picked) < question.options.length ? Number(picked) : null;
    const note = String(form.get(`answer-note-${index}`) ?? "").trim().slice(0, answerNoteMax) || null;
    return choice === null && !note ? [] : [{question: index, choice, note}];
  });
  return experience || answers.length ? {experience, answers} : null;
}