import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSong } from '../js/songs.js';
import { formatSongsJson } from '../tools/check-songs.mjs';
import { diffFields, mergeSongLists, orderSongFields, updateSong } from '../tools/merge-songs.mjs';

const base = [
  {
    id: 'eva-op',
    videoId: 'o6wtDPVkKqI',
    title: '잔혹한 천사의 테제',
    titleAliases: [],
    anime: { name: '신세기 에반게리온', aliases: [] },
    artist: '타카하시 요코',
    type: 'OP',
    duration: 244,
    enabled: true,
  },
];
const incoming = (raw) => normalizeSong(raw);

test('mergeSongLists: 없는 영상만 끝에 추가하고 기존 곡은 그대로 둔다', () => {
  const r = mergeSongLists(base, [
    {
      name: 'a.json',
      invalid: 1,
      songs: [
        incoming({ videoId: 'aaaaaaaaaaa', title: '밤양갱', artist: '비비', duration: 150, enabled: true }),
        incoming({ ...base[0], artist: '高橋洋子', enabled: false }),
      ],
    },
  ]);
  assert.equal(r.songs.length, 2);
  assert.deepEqual(r.songs[0], base[0]);
  assert.equal(r.songs[1].title, '밤양갱');
  assert.equal(r.added.length, 1);
  assert.equal(r.invalid, 1);
  assert.equal(r.existing.length, 1);
  assert.deepEqual(r.existing[0].diff, ['artist']); // enabled 차이는 무시
});

test('mergeSongLists: 파일끼리 같은 영상은 먼저 나온 것만, id 충돌은 videoId로 바꿈', () => {
  const r = mergeSongLists(base, [
    { name: 'a.json', songs: [incoming({ id: 'eva-op', videoId: 'bbbbbbbbbbb', title: '첫 번째' })] },
    { name: 'b.json', songs: [incoming({ videoId: 'bbbbbbbbbbb', title: '두 번째' })] },
  ]);
  assert.equal(r.added.length, 1);
  assert.equal(r.added[0].song.title, '첫 번째');
  assert.equal(r.added[0].song.id, 'bbbbbbbbbbb');
  assert.equal(r.added[0].renamedFrom, 'eva-op');
  assert.equal(r.repeated.length, 1);
  assert.equal(r.repeated[0].source, 'b.json');
  // id가 videoId까지 이미 쓰이면 -2를 붙인다
  const r2 = mergeSongLists([...base, { ...base[0], id: 'ccccccccccc', videoId: 'ddddddddddd' }], [
    { name: 'c.json', songs: [incoming({ id: 'eva-op', videoId: 'ccccccccccc', title: 't' })] },
  ]);
  assert.equal(r2.added[0].song.id, 'ccccccccccc-2');
});

test('orderSongFields: songs.json과 같은 필드 순서', () => {
  const song = incoming({
    videoId: 'aaaaaaaaaaa',
    title: 't',
    artist: '가수',
    artistAliases: ['singer'],
    anime: 'a',
    duration: 100,
    hookStart: 30,
  });
  assert.deepEqual(Object.keys(orderSongFields(song)), [
    'id',
    'videoId',
    'title',
    'titleAliases',
    'anime',
    'artist',
    'artistAliases',
    'type',
    'hookStart',
    'duration',
    'enabled',
  ]);
  // 합친 결과를 songs.json 형식으로 써도 다시 읽힌다
  const text = formatSongsJson(mergeSongLists(base, [{ name: 'x', songs: [song] }]).songs);
  assert.equal(JSON.parse(text).length, 2);
});

test('diffFields: 같은 내용이면 빈 배열', () => {
  assert.deepEqual(diffFields(base[0], { ...base[0], enabled: false }), []);
  assert.deepEqual(diffFields(base[0], { ...base[0], duration: undefined, type: 'ED' }), ['type', 'duration']);
});

test('mergeSongLists --update: 고친 항목만 반영, id·enabled·없는 항목은 그대로, 별칭은 합침', () => {
  const current = { ...base[0], titleAliases: ['에바 오프닝'], hookStart: 30, enabled: false };
  const friend = incoming({
    ...base[0],
    id: 'friend-id',
    title: '잔혹한 천사의 테제 ',
    titleAliases: ['테제'], // 예전 파일이라 '에바 오프닝'이 없어도 지우지 않는다
    anime: { name: '신세기 에반게리온', aliases: ['에바'] },
    artist: '타카하시 요코',
    artistAliases: ['요코'],
    duration: undefined, // 받은 파일에 없는 항목은 그대로
    enabled: true,
  });
  const r = mergeSongLists([current], [{ name: 'f.json', songs: [friend] }], { update: true });
  assert.equal(r.updated.length, 1);
  const song = r.songs[0];
  assert.equal(song.id, 'eva-op');
  assert.equal(song.enabled, false);
  assert.equal(song.hookStart, 30);
  assert.equal(song.duration, 244);
  assert.deepEqual(song.titleAliases, ['에바 오프닝', '테제']);
  assert.deepEqual(song.anime, { name: '신세기 에반게리온', aliases: ['에바'] });
  assert.deepEqual(song.artistAliases, ['요코']);
  assert.deepEqual(r.updated[0].changed, ['titleAliases', 'anime', 'artistAliases']);
  assert.deepEqual(Object.keys(song), Object.keys(orderSongFields(song)));
  // 기본(update 없음)은 기존 곡을 바꾸지 않는다
  const plain = mergeSongLists([current], [{ name: 'f.json', songs: [friend] }]);
  assert.equal(plain.updated.length, 0);
  assert.equal(plain.songs[0], current);
});

test('mergeSongLists --update: 제목·종류는 바꾸고, 별칭 삭제뿐이면 수정 없음', () => {
  const current = { ...base[0], titleAliases: ['테제'] };
  const r = mergeSongLists([current], [{ name: 'f.json', songs: [incoming({ ...base[0], title: '잔혹한 천사의 테제(TV)', type: 'ED' })] }], {
    update: true,
  });
  assert.equal(r.songs[0].title, '잔혹한 천사의 테제(TV)');
  assert.equal(r.songs[0].type, 'ED');
  assert.deepEqual(r.songs[0].titleAliases, ['테제']);
  const none = mergeSongLists([current], [{ name: 'f.json', songs: [incoming({ ...base[0], titleAliases: [] })] }], { update: true });
  assert.equal(none.existing[0].diff.length, 1);
  assert.equal(none.updated.length, 0);
  assert.equal(none.songs[0], current);
});

test('mergeSongLists --update: 같은 작품·가수의 다른 곡 수를 알려 줌', () => {
  const other = { ...base[0], id: 'eva-ed', videoId: 'eeeeeeeeeee', title: 'Fly Me to the Moon' };
  const r = mergeSongLists([base[0], other], [
    { name: 'f.json', songs: [incoming({ ...base[0], anime: { name: '신세기 에반게리온', aliases: ['에바'] } })] },
  ], { update: true });
  assert.equal(r.updated[0].siblings, 1);
  assert.equal(r.songs[1], other); // 다른 곡은 손대지 않는다
});

test('updateSong: 바뀐 게 없으면 원래 객체 그대로', () => {
  const { song, changed } = updateSong(base[0], incoming(base[0]));
  assert.equal(song, base[0]);
  assert.deepEqual(changed, []);
});
