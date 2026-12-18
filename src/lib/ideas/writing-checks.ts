import type { IdeaQuestion } from "@/lib/ideas/questions";
import { workaroundLength } from "@/lib/ideas/questions";

// Coaching for the idea writer. These are hints, not rules: the form saves either way.
export type WritingSnapshot = {problem: string; workaround: string; solution: string; questions: IdeaQuestion[]};
export type WritingCheckItem = {key: string; label: string; hint: string; done: boolean};

// A moment in time or place makes a scene concrete.
const sceneWords = /(지난|어제|오늘|아침|저녁|밤|주말|출근|퇴근|출장|여행|때|날|번|집|회사|가게|학교|카페|매장|현장)/;
// Asking how much, which, when or how makes an answer that can differ between people.
const openWords = /(몇|얼마|어떤|어떻게|언제|어디|왜|무엇|뭘|누구|라면|이면|해도)/;

export const questionIsOpen = (question: IdeaQuestion) => question.options.length >= 2 || openWords.test(question.text);

export function writingChecks({problem, workaround, solution, questions}: WritingSnapshot): WritingCheckItem[] {
  const scene = problem.trim();
  const asked = questions.filter(question => question.text.trim());
  return [
    {key: "scene", label: "문제가 생기는 상황", hint: "언제, 어디서 겪었는지 한 장면을 적어 보세요.",
      done: scene.length >= 40 && sceneWords.test(scene)},
    {key: "workaround", label: "이미 쓰고 있는 방법", hint: "사람들이 지금 쓰는 방법과 남아 있는 불편을 적어 보세요.",
      done: workaround.trim().length >= workaroundLength.min},
    {key: "method", label: "제안하는 해결 방법", hint: "완성되지 않았어도 괜찮아요. 생각한 방식을 적어 보세요.",
      done: solution.trim().length >= 15},
    {key: "questions", label: "평가자에게 물을 질문", hint: "사용자에게 직접 듣고 싶은 점을 물어보세요.",
      done: asked.length > 0},
    {key: "open", label: "구체적으로 답할 수 있는 질문", hint: "'좋아요?' 대신 '얼마면', '어떤 경우에'처럼 물어보세요.",
      done: asked.length > 0 && asked.every(questionIsOpen)},
  ];
}
