// 정답 공개 카드 '모두의 답' 목록: 서버 reveal.answers → 화면용 줄
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerRows } from '../js/online/answers.js';

test('answerRows: 낸 순서대로 정답·오답 칩, 패스·입력 없음·힌트 표시, 내 줄 표시', () => {
  const rows = answerRows(
    [
      { playerId: 'p1', nickname: '방장', status: 'correct', hint: false, list: [{ text: '홍련화', result: 'wrong' }, { text: '구렌노 유미야', result: 'correct' }] },
      { playerId: 'p2', nickname: '손님', status: 'passed', hint: true, list: [{ text: '진격', result: 'wrong' }] },
      { playerId: 'p3', nickname: '친구', status: 'ready', hint: false, list: [] },
    ],
    'p2',
  );
  assert.deepEqual(rows, [
    { playerId: 'p1', nickname: '방장', me: false, chips: [{ text: '홍련화', kind: 'wrong' }, { text: '구렌노 유미야', kind: 'correct' }] },
    { playerId: 'p2', nickname: '손님', me: true, chips: [{ text: '진격', kind: 'wrong' }, { text: '패스', kind: 'pass' }, { text: '힌트', kind: 'hint' }] },
    { playerId: 'p3', nickname: '친구', me: false, chips: [{ text: '입력 없음', kind: 'none' }] },
  ]);
});

test('answerRows: 매우 어려움은 맞힌 항목 이름을 붙이고, 이미 맞힌 항목은 따로 표시', () => {
  const [row] = answerRows(
    [{ playerId: 'p1', nickname: 'a', status: 'exhausted', hint: false, list: [
      { text: '리사', result: 'correct', items: ['artist'] },
      { text: '홍련화', result: 'correct', items: ['title', 'anime'] },
      { text: '리사', result: 'already' },
    ] }],
    'p9',
  );
  assert.deepEqual(row.chips, [
    { text: '리사 · 가수', kind: 'correct' },
    { text: '홍련화 · 제목·작품명', kind: 'correct' },
    { text: '리사', kind: 'already' },
  ]);
});

test('answerRows: 예전 서버(answers 없음)나 이상한 값이면 빈 목록', () => {
  assert.deepEqual(answerRows(undefined, 'p1'), []);
  assert.deepEqual(answerRows(null, 'p1'), []);
  assert.deepEqual(answerRows([{ playerId: 'p1', status: 'ready' }], 'p1'), [{ playerId: 'p1', nickname: '?', me: true, chips: [{ text: '입력 없음', kind: 'none' }] }]);
});
