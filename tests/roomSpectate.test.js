// 방 상태 머신: 관전 모드(spectate). 관전 중에는 패스·넘기기 투표를 한 것으로 보고, 언제든 플레이로 돌아올 수 있다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_STATUS, ROOM_PHASE } from '../server/room.js';
import { DIFFICULTY } from '../js/judge.js';
import { createEnv } from './roomHelpers.js';

const spectate = (env, conn, on = true) => env.send(conn, { type: 'spectate', on });

test('관전: 상태 스냅샷에 spectator가 보이고 대기실에서도 바꿀 수 있다', () => {
  const env = createEnv();
  env.joinAll('a', 'b');
  assert.deepEqual(env.state().players.map((p) => p.spectator), [false, false]);
  spectate(env, 'b');
  assert.deepEqual(env.last('a', 'state').players.map((p) => p.spectator), [false, true]);
  spectate(env, 'b', false);
  assert.deepEqual(env.state().players.map((p) => p.spectator), [false, false]);
});

test('관전: 관전 중인 사람은 라운드 종료를 막지 않는다(나머지가 끝나면 공개)', () => {
  const env = createEnv();
  env.joinAll('a', 'b', 'c');
  spectate(env, 'c');
  env.begin();
  // 관전자도 준비(소리 듣기)는 평소처럼 한다
  assert.equal(env.round().players.get('p3').status, PLAYER_STATUS.READY);
  env.answer('a', env.correctText());
  assert.equal(env.room.phase, ROOM_PHASE.ANSWERING);
  env.send('b', { type: 'pass', roundId: env.round().id });
  assert.equal(env.room.phase, ROOM_PHASE.REVEALED);
  assert.equal(env.last('a', 'reveal').reason, 'done');
});

test('관전: 답·힌트·패스를 받지 않는다', () => {
  const env = createEnv();
  env.joinAll('a', 'b', 'c');
  env.begin();
  spectate(env, 'c');
  const roundId = env.round().id;
  env.answer('c', env.correctText());
  env.send('c', { type: 'hint', roundId });
  env.send('c', { type: 'pass', roundId });
  const entry = env.round().players.get('p3');
  assert.equal(entry.status, PLAYER_STATUS.READY);
  assert.equal(entry.hintUsed, false);
  assert.equal(env.msgs('c', 'answerResult').length, 0);
  assert.equal(env.msgs('c', 'hint').length, 0);
});

test('관전: 라운드 중에 관전으로 바꾸면 남은 사람이 없을 때 바로 공개', () => {
  const env = createEnv();
  env.joinAll('a', 'b');
  env.begin();
  env.send('a', { type: 'pass', roundId: env.round().id });
  assert.equal(env.room.phase, ROOM_PHASE.ANSWERING);
  spectate(env, 'b');
  assert.equal(env.room.phase, ROOM_PHASE.REVEALED);
});

test('관전: 다시 플레이로 바꾸면 진행 중인 라운드에서 바로 답할 수 있다', () => {
  const env = createEnv();
  env.joinAll('a', 'b', 'c');
  spectate(env, 'c');
  env.begin();
  env.send('a', { type: 'pass', roundId: env.round().id });
  spectate(env, 'c', false);
  env.answer('c', env.correctText());
  assert.equal(env.last('c', 'answerResult').correct, true);
  env.send('b', { type: 'pass', roundId: env.round().id });
  const reveal = env.last('a', 'reveal');
  assert.deepEqual(env.correctNames(reveal), ['c']);
  assert.equal(env.room.players.get('p3').score, reveal.correctPlayers[0].points);
});

test('관전: 모두 관전 중이면 시작 신호 때 바로 공개하고, 실제 투표 하나로 넘어간다', () => {
  const env = createEnv();
  env.joinAll('a', 'b');
  spectate(env, 'a');
  spectate(env, 'b');
  env.send('a', { type: 'start' });
  env.readyAll();
  assert.equal(env.room.phase, ROOM_PHASE.REVEALED);
  // 관전자는 투표한 것으로 보이지만, 누군가 실제로 누르기(영상 끝 자동 넘기기 등) 전에는 공개 시간 동안 감상한다
  assert.deepEqual(env.state().players.map((p) => p.skip), [true, true]);
  env.timers.advance(1000);
  assert.equal(env.room.phase, ROOM_PHASE.REVEALED);
  env.send('b', { type: 'skip', roundId: env.round().id });
  assert.equal(env.room.phase, ROOM_PHASE.PREPARING);
});

test('관전: 넘기기 투표에서 관전자는 투표한 것으로 센다', () => {
  const env = createEnv();
  env.joinAll('a', 'b', 'c');
  spectate(env, 'c');
  env.send('a', { type: 'settings', settings: { revealTime: 30 } });
  env.begin();
  env.passRest();
  assert.equal(env.room.phase, ROOM_PHASE.REVEALED);
  const roundId = env.round().id;
  env.send('a', { type: 'skip', roundId });
  assert.deepEqual(env.state().players.map((p) => p.skip), [true, false, true]);
  env.send('b', { type: 'skip', roundId });
  assert.equal(env.room.phase, ROOM_PHASE.PREPARING);
});

test('관전: 공개 중에 관전으로 바꾸면 나머지가 모두 투표했을 때 바로 넘어간다', () => {
  const env = createEnv();
  env.joinAll('a', 'b');
  env.send('a', { type: 'settings', settings: { revealTime: 30 } });
  env.begin();
  env.passRest();
  env.send('a', { type: 'skip', roundId: env.round().id });
  assert.equal(env.room.phase, ROOM_PHASE.REVEALED);
  spectate(env, 'b');
  assert.equal(env.room.phase, ROOM_PHASE.PREPARING);
});

test('관전: 관전만 한 사람은 모두의 답에서 빠지고, 점수는 유지된 채 최종 순위에 남는다', () => {
  const env = createEnv();
  env.joinAll('a', 'b', 'c');
  env.send('a', { type: 'settings', settings: { rounds: 2 } });
  env.begin();
  env.answer('c', env.correctText()); // 1라운드는 c도 플레이
  env.passRest();
  const scoreC = env.room.players.get('p3').score;
  assert.ok(scoreC > 0);
  env.send('a', { type: 'skip', roundId: env.round().id });
  env.send('b', { type: 'skip', roundId: env.round().id });
  spectate(env, 'c'); // 공개 중에 관전으로 바꾸면 c의 표로 넘어간다
  assert.equal(env.room.phase, ROOM_PHASE.PREPARING);
  env.readyAll();
  env.timers.advance(env.room.config.goLeadMs);
  env.passRest();
  const reveal = env.last('a', 'reveal');
  assert.deepEqual(reveal.answers.map((a) => a.nickname), ['a', 'b']);
  env.timers.advance(env.room.revealMs);
  const over = env.last('a', 'gameOver');
  assert.equal(over.ranking.find((r) => r.nickname === 'c').score, scoreC);
});

test('관전: 매우 어려움 정답률에 관전만 한 사람은 세지 않는다', async () => {
  const added = [];
  const stats = { get: async () => ({ players: 0 }), add: (videoId, delta) => added.push(delta) };
  const env = createEnv({ stats });
  env.joinAll('a', 'b');
  env.send('a', { type: 'settings', settings: { difficulty: DIFFICULTY.EXTREME } });
  spectate(env, 'b');
  env.begin();
  env.passRest();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(added.length, 1);
  assert.equal(added[0].players, 1);
});

test('관전: 한 판 더 해도 관전 상태는 유지된다', () => {
  const env = createEnv();
  env.joinAll('a', 'b');
  env.send('a', { type: 'settings', settings: { rounds: 1 } });
  spectate(env, 'b');
  env.begin();
  env.passRest();
  env.timers.advance(env.room.revealMs);
  assert.equal(env.room.phase, ROOM_PHASE.RESULTS);
  env.send('a', { type: 'start' });
  assert.equal(env.state().players[1].spectator, true);
});
