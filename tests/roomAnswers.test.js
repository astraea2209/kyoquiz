// 방 상태 머신: 정답 공개 때 각자 낸 답(정답·오답·패스)을 모두에게 보여 준다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_STATUS, ROOM_PHASE } from '../server/room.js';
import { makeSong } from './helpers.js';
import { createEnv } from './roomHelpers.js';

const COOLDOWN = 1000; // 같은 사람이 다시 답할 수 있는 간격(ROOM_CONFIG.answerCooldownMs)

test('공개 때 각자 낸 답을 순서대로 보낸다(정답·오답·패스, 입장 순서)', () => {
  const env = createEnv();
  env.joinAll('a', 'b');
  env.begin();
  const title = env.correctText();
  env.answer('a', '틀린 답');
  env.answer('b', '모르겠다');
  env.timers.advance(COOLDOWN);
  env.answer('a', title);
  // 공개 전에는 남의 답이 가지 않는다
  assert.ok(!JSON.stringify(env.msgs('a')).includes('모르겠다'));
  assert.ok(!JSON.stringify(env.msgs('b')).includes('틀린 답'));
  env.passRest();
  assert.equal(env.room.phase, ROOM_PHASE.REVEALED);

  const reveal = env.last('b', 'reveal');
  assert.deepEqual(reveal.answers, [
    { playerId: 'p1', nickname: 'a', status: PLAYER_STATUS.CORRECT, hint: false, list: [{ text: '틀린 답', result: 'wrong' }, { text: title, result: 'correct' }] },
    { playerId: 'p2', nickname: 'b', status: PLAYER_STATUS.PASSED, hint: false, list: [{ text: '모르겠다', result: 'wrong' }] },
  ]);
  // 라운드 기록(결과 화면 history)에는 넣지 않는다
  assert.equal(env.room.history.at(-1).answers, undefined);
});

test('너무 빨리 다시 낸 답(쿨다운)·빈 답은 기록하지 않고, 시간이 끝날 때 답하던 사람은 ready', () => {
  const env = createEnv();
  env.joinAll('a', 'b');
  env.begin();
  env.answer('a', '하나');
  env.answer('a', '둘'); // 쿨다운 안이라 무시
  env.answer('a', '   ');
  env.timers.advance(env.prepare('a').answerWindow * 1000); // 답변 시간 끝
  assert.equal(env.room.phase, ROOM_PHASE.REVEALED);
  const answers = env.last('a', 'reveal').answers;
  assert.deepEqual(answers.map((a) => [a.nickname, a.status, a.list.map((x) => x.text)]), [
    ['a', PLAYER_STATUS.READY, ['하나']],
    ['b', PLAYER_STATUS.READY, []],
  ]);
});

test('기회를 다 쓴 사람은 exhausted, 힌트를 봤으면 hint', () => {
  const env = createEnv();
  env.joinAll('a', 'b');
  env.begin();
  env.send('b', { type: 'hint', roundId: env.round().id });
  for (const text of ['가', '나', '다']) {
    env.answer('b', text);
    env.timers.advance(COOLDOWN);
  }
  env.passRest();
  const b = env.last('a', 'reveal').answers.find((x) => x.nickname === 'b');
  assert.equal(b.status, PLAYER_STATUS.EXHAUSTED);
  assert.equal(b.hint, true);
  assert.deepEqual(b.list.map((x) => x.result), ['wrong', 'wrong', 'wrong']);
});

test('쉬움: 고른 보기의 곡 제목을 답으로 보여 준다', () => {
  const env = createEnv();
  env.joinAll('a', 'b');
  env.send('a', { type: 'settings', settings: { difficulty: 'easy' } });
  env.begin();
  const choices = env.prepare('a').choices;
  const correct = choices.indexOf(env.correctText());
  const wrong = choices.findIndex((_, i) => i !== correct);
  const choose = (conn, choice) => env.send(conn, { type: 'answer', roundId: env.round().id, choice });
  choose('a', wrong);
  env.timers.advance(COOLDOWN);
  choose('a', correct);
  env.passRest();
  const a = env.last('b', 'reveal').answers.find((x) => x.nickname === 'a');
  assert.deepEqual(a.list, [{ text: choices[wrong], result: 'wrong' }, { text: choices[correct], result: 'correct' }]);
});

test('매우 어려움: 맞힌 항목·이미 맞힌 항목·오답을 구분한다', () => {
  const songs = Array.from({ length: 6 }, (_, i) => makeSong(i + 1, { duration: 200, artist: `Singer Name ${i + 1}` }));
  const env = createEnv({ songs });
  env.joinAll('a', 'b');
  env.send('a', { type: 'settings', settings: { difficulty: 'extreme' } });
  env.begin();
  const song = env.round().song;
  env.answer('b', song.artist);
  env.timers.advance(COOLDOWN);
  env.answer('b', song.artist); // 이미 맞힌 항목
  env.timers.advance(COOLDOWN);
  env.answer('b', '전혀 다른 답');
  env.passRest();
  const b = env.last('a', 'reveal').answers.find((x) => x.nickname === 'b');
  assert.equal(b.status, PLAYER_STATUS.PASSED);
  assert.deepEqual(b.list, [
    { text: song.artist, result: 'correct', items: ['artist'] },
    { text: song.artist, result: 'already' },
    { text: '전혀 다른 답', result: 'wrong' },
  ]);
});

test('한 사람의 답은 maxRecordedAnswers개까지만 남긴다', () => {
  const env = createEnv({ config: { maxRecordedAnswers: 2 } });
  env.joinAll('a', 'b');
  env.begin();
  for (const text of ['가', '나', '다']) {
    env.answer('a', text);
    env.timers.advance(COOLDOWN);
  }
  env.passRest();
  const a = env.last('a', 'reveal').answers.find((x) => x.nickname === 'a');
  assert.deepEqual(a.list.map((x) => x.text), ['가', '나']);
});

test('재생 오류로 제외된 사람은 답 목록에 없다', () => {
  const env = createEnv();
  env.joinAll('a', 'b', 'c');
  env.send('a', { type: 'start' });
  const roundId = env.round().id;
  env.ready('a');
  env.ready('b');
  env.send('c', { type: 'playerError', roundId, code: 150 });
  env.timers.advance(env.room.config.goLeadMs);
  env.passRest();
  const answers = env.last('a', 'reveal').answers;
  assert.deepEqual(answers.map((x) => x.nickname), ['a', 'b']);
});
