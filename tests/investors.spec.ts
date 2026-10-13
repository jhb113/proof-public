import { test, expect } from '@playwright/test';

test('기존 저장 기록을 유지하며 두 경로 선택과 투자 관심 저장', async ({page}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('proof-v1')) localStorage.setItem('proof-v1', JSON.stringify({ideas: [], reviews: [], likes: ['orbit-desk'], helpful: [], pledges: [], applications: []}));
  });
  await page.goto('/ideas/orbit-desk');
  await expect(page.getByRole('button', {name: /좋아요/})).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', {name: '리워드 펀딩 시작하기'}).click();
  await expect(page.getByRole('button', {name: '펀딩 전환 신청 완료'})).toBeDisabled();
  await page.getByRole('button', {name: '투자자 찾기'}).click();
  await expect(page).toHaveURL(/investors\/orbit-desk/);
  await page.getByRole('button', {name: '투자 관심 보내기'}).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', {name: '관심 메시지 보내기'}).click();
  await expect(dialog.getByRole('alert')).toContainText('이름과 회사');
  await dialog.getByLabel('투자자 이름').fill('이하늘');
  await dialog.getByLabel('회사/소속').fill('프로토 벤처스');
  await dialog.getByLabel('관심 투자 규모 (원)').fill('50000000');
  await dialog.getByLabel('메시지').fill('팀의 제품 개발 계획을 듣고 싶습니다. 미팅을 제안합니다.');
  await dialog.getByRole('button', {name: '관심 메시지 보내기'}).click();
  await expect(dialog).not.toBeVisible();
  await page.goto('/dashboard');
  await page.getByRole('tab', {name: 'Investor Interest'}).click();
  await expect(page.getByRole('tabpanel')).toContainText('이하늘');
  await expect(page.getByRole('tabpanel')).toContainText('프로토 벤처스');
  await expect(page.getByRole('tabpanel')).toContainText('50,000,000원');
  await page.reload();
  await page.getByRole('tab', {name: 'Investor Interest'}).click();
  await expect(page.getByRole('tabpanel')).toContainText('미팅을 제안합니다');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('proof-v1')!));
  expect(saved.likes).toContain('orbit-desk');
  expect(saved.applications).toContain('orbit-desk');
  expect(saved.investorInterests).toHaveLength(1);
});

test('순수 응원 후원은 리워드 없이 저장되고 합계에 반영', async ({page}) => {
  await page.goto('/funding/orbit-desk');
  await page.getByRole('button', {name: '리워드 없이 응원하기'}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('응원 금액 (원)').fill('10000');
  await dialog.getByRole('button', {name: '응원 후원 완료하기'}).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('.funding-total h2')).toHaveText('38,650,000원');
  await page.goto('/dashboard');
  await page.getByRole('tab', {name: '참여한 펀딩'}).click();
  await expect(page.getByRole('tabpanel')).toContainText('순수 응원 후원 (리워드 없음)');
});

test('검증된 프로젝트만 노출하고 모바일 상세와 메뉴를 제공', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/investors');
  await expect(page.locator('.investor-card')).toHaveCount(3);
  await page.getByRole('button', {name: '메뉴 열기'}).click();
  await expect(page.getByRole('navigation').getByRole('link', {name: 'INVESTORS'})).toBeVisible();
  await page.getByRole('navigation').getByRole('link', {name: 'INVESTORS'}).click();
  await page.locator('.investor-card h3').first().click();
  await expect(page.getByRole('heading', {name: '사용자 검증 결과'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path: 'test-results/investor-mobile.png', fullPage: true});
  await page.setViewportSize({width: 1440, height: 1000});
  await page.screenshot({path: 'test-results/investor-desktop.png', fullPage: true});
  await page.goto('/ideas/quiet-keyboard');
  await expect(page.getByRole('button', {name: '투자자 찾기'})).toHaveCount(0);
  await page.goto('/investors/missing');
  await expect(page.getByRole('button', {name: '투자 관심 보내기'})).toHaveCount(0);
});

