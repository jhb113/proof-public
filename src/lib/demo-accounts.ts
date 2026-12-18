/**
 * Accounts created by supabase/seeds/demo-case.sql for the business demo. They cannot sign in, and their ids are
 * fixed by the seed as md5('proof:demo:v1:maker'), md5('proof:demo:v1:maker2') and md5('proof:demo:v1:reviewer:1..20').
 * Ideas, reviews and badges they produced are a worked example, not community validation, so the site labels them
 * as a demo and leaves them out of the live counts. tests/demo-accounts.spec.ts recomputes the ids from the seed's formula.
 */
export const demoMakerIds: readonly string[] = [
  "dc74eb03-b671-53f0-1904-ab8e2354b56e",
  "6796321e-0c98-cf61-2933-71a6aa99072c",
];

export const demoReviewerIds: readonly string[] = [
  "2efe6824-3b65-b966-6627-23c24e197a59", "eef9fcb6-2b1b-e949-0000-fc764076903e", "5ec6ccf4-38c9-d077-6a7c-7718f1afc8b0",
  "2134fbeb-9657-ac20-0ffd-d112bd4be5d0", "395c3f12-3204-c0a4-2a7e-86aa266fbb50", "0e45b5dc-b285-a346-9fd6-ffae6852c029",
  "f6c8ca53-0dca-c082-502a-56cdf52ede21", "6d70606b-4013-6c57-6553-672ae1cf89c1", "2cfcf9b7-4321-d917-8a83-ca33874cbbcf",
  "05a53c4e-a811-2ceb-42b4-eba0970ef216", "cccadd13-3fe6-a11f-4a12-05088a73dbfa", "1f2db57f-5623-169d-4a81-27cd18f2f523",
  "77b30770-e349-3b5c-f3c8-285a60ab4917", "70b47199-b9de-56d4-7843-55d0b7a6aadf", "3fcf640e-355b-f78f-090f-adfbb619f334",
  "e3bc8b27-388a-9a28-6b99-cd29bbe61871", "61ca2769-30c2-835a-3bb9-bd0d7c54ded0", "c8b85416-d12e-bb99-2739-0faee07d8312",
  "01002f6f-9ade-a79c-6a61-ff66c33ab4ac", "8a7ee216-c7e4-9beb-7e21-387a569f1b89",
];

const makers = new Set(demoMakerIds);
const everyone = new Set([...demoMakerIds, ...demoReviewerIds]);

/** True for an idea, campaign, listing or project whose owner is a demo creator. */
export const isDemoMaker = (id: string | null | undefined) => Boolean(id && makers.has(id));
/** True for any demo account, creator or reviewer. */
export const isDemoAccount = (id: string | null | undefined) => Boolean(id && everyone.has(id));

/** The label a demo idea's badge carries in place of the real one. */
export const demoBadgeLabel = "시연 검증";
