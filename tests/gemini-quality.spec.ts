import { expect, test } from "@playwright/test";
import { requestGeminiQuality } from "../src/lib/ideas/gemini-quality";

const idea = {
  title: "도서관 좌석 표시등",
  problem: "잠깐 자리를 비운 좌석과 실제 빈 좌석을 방문자가 구별하기 어렵다.",
  solution: "좌석마다 수동 버튼을 두고 15분 뒤 자동으로 꺼지는 표시등을 설치한다.",
};

const critical = {
  ...idea,
  good: "수동 버튼 덕분에 카메라 영상 없이도 잠시 비운 좌석을 알릴 수 있습니다.",
  improve: "15분이 지나기 전에 돌아온 사람이 버튼을 끄지 않으면 좌석을 계속 비어 있다고 오해할 수 있습니다. 두 열에만 설치해서 분실 표시와 잘못된 빈자리 표시를 따로 세고, 5분과 15분 설정을 비교해보세요.",
};
const praise = {
  ...idea,
  good: "진짜 좋은 아이디어 같아요. 아주 마음에 듭니다.",
  improve: "지금 상태로 완벽한 것 같아요. 꼭 출시해주세요.",
};

test("HTTP 오류·시간 초과·잘못된 JSON 이후 새 호출을 처리한다", async () => {
  const options = {model:"gemini-fixture", apiKey:"fixture-key"};
  const denied = await requestGeminiQuality(critical, {...options, request: async () => new Response(null, {status:429})});
  expect(denied).toMatchObject({ok:false, reason:"http", status:429});

  const timedOut = await requestGeminiQuality(critical, {...options, timeoutMs:5, request: async (_url, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), {once:true});
    }),
  });
  expect(timedOut).toMatchObject({ok:false, reason:"timeout"});

  const reply = (output: string) => Response.json({
    candidates:[{finishReason:"STOP", content:{parts:[{text:"ignored thinking",thought:true},{text:output}]}}],
    usageMetadata:{promptTokenCount:20,candidatesTokenCount:30,thoughtsTokenCount:10,totalTokenCount:60},
  });
  const invalid = await requestGeminiQuality(critical, {...options, request:async () => reply("invalid")});
  expect(invalid).toMatchObject({ok:false,reason:"schema"});
  const valid = await requestGeminiQuality(critical, {...options, request:async () => reply(JSON.stringify({
    specificity:20, reasoning:25, usefulness:30, relevance:10, explanation:"실험 범위와 검증 기준을 제시합니다.",
  }))});
  expect(valid).toMatchObject({ok:true,result:{specificity:20},usage:{input:20,output:30,thinking:10,total:60}});
});

test("가상 평가 Gemini 실호출", async () => {
  test.setTimeout(150_000);
  test.skip(process.env.PROOF_RUN_GEMINI_PROBE !== "1", "가상 데이터 실호출 명시적 실행 필요");
  const model = process.env.PROOF_QUALITY_GEMINI_MODEL?.trim();
  const apiKey = process.env.PROOF_QUALITY_GEMINI_KEY?.trim();
  if (!model || !/^gemini-[a-z0-9.-]+$/.test(model) || !apiKey) throw Error("Gemini probe configuration missing or invalid");
  console.info("Gemini probe model", model);

  const results: {kind:string; total:number}[] = [];
  for (const [kind, fixture] of [["praise", praise], ["critical", critical], ["praise", praise], ["critical", critical]] as const) {
    const outcome = await requestGeminiQuality(fixture, {model, apiKey});
    console.info("Gemini synthetic sample", JSON.stringify({kind,...outcome}));
    if (!outcome.ok) throw Error("Gemini probe failed: " + outcome.reason);
    const {specificity,reasoning,usefulness,relevance,explanation} = outcome.result;
    expect(/[가-힣]/.test(explanation)).toBe(true);
    results.push({kind,total:specificity+reasoning+usefulness+relevance});
  }
  const criticalScores = results.filter(item=>item.kind==="critical").map(item=>item.total);
  const praiseScores = results.filter(item=>item.kind==="praise").map(item=>item.total);
  expect(Math.min(...criticalScores)).toBeGreaterThan(Math.max(...praiseScores));
  console.info("Gemini synthetic totals", JSON.stringify({criticalScores,praiseScores}));
});
