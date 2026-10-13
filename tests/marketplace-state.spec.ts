import {test, expect} from '@playwright/test';
import {ideas} from '../src/lib/mock';
import {emptyMarketplace, marketplaceIdeas, reduceMarketplace, BUYER_ID, type MarketAction, type MarketplaceState, type OfferInput} from '../src/lib/marketplace';

const context = {ideas: [...ideas, ...marketplaceIdeas], activeFundingIds: ['orbit-desk', 'fold-bottle'], role: 'seller' as const};
const ownOffer = (listingId = 'focus-timer'): OfferInput => ({listingId, kind: 'OFFER', buyerName: '정하린', organization: 'Harin Studio', offerPrice: 6000000, purchasePurpose: '서비스 사업화', intendedUse: '기존 팀과 통합하여 고객 테스트를 진행합니다.', requestedAssets: ['Business Plan', 'Source Code'], conditions: '문서 인수인계 포함', message: '실행 계획과 양도 범위를 논의하고 싶습니다.'});

test('독점 양도 상태는 한 Offer만 수락하고 구매자 전체 체크 후 SOLD', () => {
  let state = emptyMarketplace();
  state = reduceMarketplace(state, {type: 'SUBMIT_OFFER', input: ownOffer()}, {...context, role: 'buyer'});
  const offer = state.offers.find(o => o.buyerId === BUYER_ID)!;
  state = reduceMarketplace(state, {type: 'ACCEPT_OFFER', offerId: offer.id}, context);
  expect(state.offers.filter(o => o.listingId === 'focus-timer' && o.status === 'ACCEPTED')).toHaveLength(1);
  expect(state.offers.filter(o => o.listingId === 'focus-timer' && o.id !== offer.id).every(o => o.status === 'REJECTED')).toBe(true);
  const tx = state.transactions[0];
  const run = (action: MarketAction) => reduceMarketplace(state, action, context);
  expect(() => run({type: 'ACCEPT_OFFER', offerId: 'focus-timer-offer-2'})).toThrow();
  expect(() => reduceMarketplace(state, {type: 'CONFIRM_TRANSFER', transactionId: tx.id}, {...context, role: 'buyer'})).toThrow();
  for (let i = 0; i < 4; i++) state = reduceMarketplace(state, {type: 'ADVANCE_TRANSACTION', transactionId: tx.id}, context);
  expect(state.transactions[0].status).toBe('BUYER_CONFIRMATION');
  expect(() => reduceMarketplace(state, {type: 'CONFIRM_TRANSFER', transactionId: tx.id}, {...context, role: 'buyer'})).toThrow('모든 이전 항목');
  expect(() => reduceMarketplace(state, {type: 'CHECK_ASSET', checklistId: state.checklist[0].id, confirmed: true}, {...context, role: 'buyer', buyerId: 'other-buyer'})).toThrow();
  for (const check of state.checklist) state = reduceMarketplace(state, {type: 'CHECK_ASSET', checklistId: check.id, confirmed: true}, {...context, role: 'buyer'});
  state = reduceMarketplace(state, {type: 'CONFIRM_TRANSFER', transactionId: tx.id}, {...context, role: 'buyer'});
  expect(state.transactions[0].status).toBe('COMPLETED');
  expect(state.listings.find(l => l.id === 'focus-timer')?.status).toBe('SOLD');
  expect(() => reduceMarketplace(state, {type: 'SUBMIT_OFFER', input: ownOffer()}, {...context, role: 'buyer'})).toThrow();
  expect(() => reduceMarketplace(state, {type: 'START_BUILD', projectId: 'focus-timer'}, context)).toThrow();
  expect(() => reduceMarketplace(state, {type: 'CREATE_LISTING', input: {projectId: 'focus-timer', saleType: 'BEST_OFFER', askingPrice: 100, reservePrice: 0, offerDeadline: '', stage: 'MVP', included: ['Code'], excluded: ['Patent']}}, context)).toThrow('이미 등록');
});

test('검증·펀딩 충돌 및 기간·구매 방식의 상태 경계를 지킨다', () => {
  let state = emptyMarketplace();
  const make = (projectId: string): MarketAction => ({type: 'CREATE_LISTING', input: {projectId, saleType: 'BEST_OFFER', askingPrice: 5000000, reservePrice: 0, offerDeadline: '', stage: 'Prototype', included: ['Prototype'], excluded: ['Patent']}});
  expect(() => reduceMarketplace(state, make('quiet-keyboard'), context)).toThrow('검증');
  expect(() => reduceMarketplace(state, make('orbit-desk'), context)).toThrow('펀딩');
  expect(() => reduceMarketplace(state, {type: 'ACCEPT_OFFER', offerId: 'field-notes-offer-1'}, context)).toThrow('기간');
  state = reduceMarketplace(state, {type: 'CLOSE_PERIOD', listingId: 'field-notes'}, context);
  expect(() => reduceMarketplace(state, {type: 'SUBMIT_OFFER', input: ownOffer('field-notes')}, {...context, role: 'buyer'})).toThrow('종료');
  state = reduceMarketplace(state, {type: 'ACCEPT_OFFER', offerId: 'field-notes-offer-1'}, context);
  expect(state.offers.find(o => o.id === 'field-notes-offer-1')?.status).toBe('ACCEPTED');
  expect(state.offers.find(o => o.id === 'field-notes-offer-2')?.status).toBe('REJECTED'); // lower-price offer chosen intentionally
  expect(() => reduceMarketplace(state, {type: 'SUBMIT_OFFER', input: {...ownOffer('pocket-chef'), kind: 'BUY_NOW'}}, {...context, role: 'buyer'})).toThrow('고정 가격');
  expect(() => reduceMarketplace(state, {type: 'SUBMIT_OFFER', input: {...ownOffer(), requestedAssets: ['Seller Personal Accounts']}}, {...context, role: 'buyer'})).toThrow('포함된 자산');
});

test('Data Room 요청은 사용자별로 승인하며 중복 접근 요청을 막는다', () => {
  let state: MarketplaceState = emptyMarketplace();
  state = reduceMarketplace(state, {type: 'REQUEST_ACCESS', listingId: 'focus-timer', buyerName: '정하린'}, {...context, role: 'buyer'});
  expect(state.requests[0].status).toBe('PENDING');
  expect(() => reduceMarketplace(state, {type: 'REQUEST_ACCESS', listingId: 'focus-timer', buyerName: '정하린'}, {...context, role: 'buyer'})).toThrow('이미 접근');
  expect(() => reduceMarketplace(state, {type: 'DECIDE_ACCESS', requestId: state.requests[0].id, approved: true}, {...context, role: 'buyer'})).toThrow('판매자');
  state = reduceMarketplace(state, {type: 'DECIDE_ACCESS', requestId: state.requests[0].id, approved: true}, context);
  expect(state.requests.find(r => r.buyerId === BUYER_ID)?.status).toBe('APPROVED');
  expect(state.requests.find(r => r.buyerId === 'other-buyer')).toBeUndefined();
});
