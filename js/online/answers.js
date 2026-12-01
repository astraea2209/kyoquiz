// 정답 공개 카드의 '모두의 답' 목록: 서버 reveal.answers → 화면용 줄(사람마다 답 칩 목록). DOM과 무관한 순수 함수.

const ITEM_LABEL = { title: '제목', artist: '가수', anime: '작품명' };
const RESULT_KIND = { correct: 'correct', wrong: 'wrong', already: 'already' };

/**
 * @param {Array<{playerId, nickname, status, hint, list: Array<{text, result, items?}>}>|undefined} answers  서버 reveal.answers
 * @param {string|null} you  내 playerId
 * @returns {Array<{playerId, nickname, me: boolean, chips: Array<{text: string, kind: 'correct'|'wrong'|'already'|'pass'|'none'|'hint'}>}>}
 *   칩은 낸 순서대로, 매우 어려움에서 맞힌 답은 맞힌 항목 이름을 붙인다(예: '리사 · 가수'). 패스면 끝에 '패스', 아무것도 안 냈으면 '입력 없음', 힌트를 봤으면 '힌트'
 */
export function answerRows(answers, you) {
  if (!Array.isArray(answers)) return [];
  return answers.map((a) => {
    const chips = (Array.isArray(a.list) ? a.list : []).map((x) => ({
      text: x.items?.length ? `${x.text} · ${x.items.map((key) => ITEM_LABEL[key] ?? key).join('·')}` : String(x.text ?? ''),
      kind: RESULT_KIND[x.result] ?? 'wrong',
    }));
    if (a.status === 'passed') chips.push({ text: '패스', kind: 'pass' });
    else if (!chips.length) chips.push({ text: '입력 없음', kind: 'none' });
    if (a.hint) chips.push({ text: '힌트', kind: 'hint' });
    return { playerId: a.playerId, nickname: a.nickname ?? '?', me: a.playerId === you, chips };
  });
}
