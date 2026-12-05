import assert from 'node:assert/strict'
import test from 'node:test'
import {
  findsLabel,
  loadLeaderboard,
  ordinal,
  pointsUnit,
  standingAfterFind,
  standingLine,
  yourRankLine,
} from '../src/lib/leaderboard.js'

// A tiny stand-in for the Supabase client that records each rpc call.
function fakeClient(result) {
  const calls = []
  return { calls, client: { rpc: async (name, args) => (calls.push([name, args]), result) } }
}

test('it calls the leaderboard function with the limit and maps the rows', async () => {
  const { calls, client } = fakeClient({
    data: [
      { rank: 1, username: 'maya_c', points: 21, finds: 8, is_me: false, in_top: true, avatar_icon: 'paw' },
      // Postgres numbers can arrive as strings.
      { rank: '2', username: 'theo.r', points: '14', finds: '6', is_me: true, in_top: true },
    ],
    error: null,
  })
  assert.deepEqual(await loadLeaderboard(client, 50), {
    rows: [
      // No avatar_icon (the function from before profile icons): initials.
      { rank: 1, username: 'maya_c', icon: 'paw', points: 21, finds: 8, isMe: false },
      { rank: 2, username: 'theo.r', icon: null, points: 14, finds: 6, isMe: true },
    ],
    ownRowBelow: null,
  })
  assert.deepEqual(calls, [['leaderboard', { p_limit: 50 }]])
})

test('your own row from outside the top comes back separately, with its real rank', async () => {
  const { client } = fakeClient({
    data: [
      { rank: 1, username: 'a', points: 9, finds: 3, is_me: false, in_top: true },
      { rank: 2, username: 'b', points: 5, finds: 2, is_me: false, in_top: true },
      { rank: 137, username: 'me', points: 1, finds: 1, is_me: true, in_top: false },
    ],
    error: null,
  })
  const board = await loadLeaderboard(client, 2)
  assert.deepEqual(
    board.rows.map((row) => row.username),
    ['a', 'b'],
  )
  assert.deepEqual(board.ownRowBelow, { rank: 137, username: 'me', icon: null, points: 1, finds: 1, isMe: true })
})

test('rows are split by in_top, not by counting', async () => {
  // The database says the list holds 3 people even though the page asked
  // for 2 (for example, the limit was raised): in_top decides.
  const { client } = fakeClient({
    data: [
      { rank: 1, username: 'a', points: 9, finds: 3, is_me: false, in_top: true },
      { rank: 2, username: 'b', points: 5, finds: 2, is_me: false, in_top: true },
      { rank: 3, username: 'me', points: 4, finds: 2, is_me: true, in_top: true },
    ],
    error: null,
  })
  const board = await loadLeaderboard(client, 2)
  assert.equal(board.rows.length, 3)
  assert.equal(board.ownRowBelow, null)
})

test('ties keep the rank the database gave them', async () => {
  const { client } = fakeClient({
    data: [
      { rank: 1, username: 'a', points: 10, finds: 4, is_me: false, in_top: true },
      { rank: 2, username: 'b', points: 8, finds: 3, is_me: false, in_top: true },
      { rank: 2, username: 'c', points: 8, finds: 2, is_me: false, in_top: true },
      { rank: 4, username: 'd', points: 5, finds: 2, is_me: false, in_top: true },
    ],
    error: null,
  })
  const { rows } = await loadLeaderboard(client)
  assert.deepEqual(
    rows.map((row) => row.rank),
    [1, 2, 2, 4],
  )
})

test('nobody on the board yet is an empty list, not an error', async () => {
  const { client } = fakeClient({ data: [], error: null })
  assert.deepEqual(await loadLeaderboard(client), { rows: [], ownRowBelow: null })
})

test('a missing function (not run in Supabase yet) is an error, not an empty board', async () => {
  const { client } = fakeClient({ data: null, error: { message: 'Could not find the function public.leaderboard' } })
  await assert.rejects(loadLeaderboard(client))
})

test('no answer in time is an error, so the page can offer Try again', async () => {
  const client = { rpc: () => new Promise(() => {}) }
  await assert.rejects(loadLeaderboard(client, 50, 10), { message: 'timeout' })
})

test('rows only ever carry the totals the page shows', async () => {
  const { client } = fakeClient({
    data: [
      { rank: 1, username: 'a', points: 3, finds: 1, is_me: false, in_top: true, id: 'should-not-pass-through', avatar_icon: '<img>' },
    ],
    error: null,
  })
  const { rows } = await loadLeaderboard(client)
  assert.deepEqual(Object.keys(rows[0]).sort(), ['finds', 'icon', 'isMe', 'points', 'rank', 'username'])
  // Only a known icon name gets through; anything else is initials.
  assert.equal(rows[0].icon, null)
})

test('your rank line, finds and points read naturally', () => {
  assert.equal(yourRankLine({ rank: 23, points: 9 }), 'You’re #23 with 9 points.')
  assert.equal(yourRankLine({ rank: 137, points: 1 }), 'You’re #137 with 1 point.')
  assert.equal(findsLabel(1), '1 find')
  assert.equal(findsLabel(8), '8 finds')
  assert.deepEqual(pointsUnit(1), { short: 'pt', spoken: 'point' })
  assert.deepEqual(pointsUnit(21), { short: 'pts', spoken: 'points' })
})

test('ordinal numbers', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112].map(ordinal), [
    '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th', '112th',
  ])
})

// A small board, best first. "you" just earned 3 points (8 -> 11).
const person = (rank, username, points, finds = 3, isMe = false) => ({ rank, username, points, finds, isMe })
const board = [
  person(1, 'maya_c', 21),
  person(2, 'theo.r', 18),
  person(3, 'huskyfan', 14),
  person(4, 'you', 11, 4, true),
  person(5, 'mapmaker', 10),
  person(6, 'nuwalker', 9),
  person(7, 'quad', 8),
]

test('after a find: the slice around you, your old place, and who you passed', () => {
  const standing = standingAfterFind({ rows: board, ownRowBelow: null }, 3)
  // [name, passed, slots (where it starts the climb), rank before]
  assert.deepEqual(
    standing.rows.map((row) => [row.username, row.passed, row.slots, row.fromRank]),
    [
      ['huskyfan', false, 0, 3],
      ['you', false, 1, 4],
      ['mapmaker', true, -1, 4],
    ],
  )
  // Before: 8 points, behind 5 people (quad was tied with you at 8).
  assert.equal(standing.fromPoints, 8)
  assert.equal(standing.fromRank, 6)
  assert.equal(standing.isNew, false)
  assert.equal(standingLine(standing), 'You’re 4th on the leaderboard, up from 6th.')
})

test('at the top or bottom of the board, the slice still has three rows', () => {
  const top = [person(1, 'you', 30, 9, true), ...board.slice(0, 4).map((p, i) => ({ ...p, rank: i + 2 }))]
  assert.deepEqual(
    standingAfterFind({ rows: top, ownRowBelow: null }, 2).rows.map((row) => row.username),
    ['you', 'maya_c', 'theo.r'],
  )
  const bottom = [...board.slice(0, 3), person(4, 'you', 2, 2, true)]
  assert.deepEqual(
    standingAfterFind({ rows: bottom, ownRowBelow: null }, 1).rows.map((row) => row.username),
    ['theo.r', 'huskyfan', 'you'],
  )
})

test('people tied with your old score count as passed', () => {
  // You had 8, tied with quad; now 9, so quad (8) is behind you.
  const rows = [person(1, 'maya_c', 21), person(2, 'you', 9, 4, true), person(3, 'quad', 8)]
  const standing = standingAfterFind({ rows, ownRowBelow: null }, 1)
  assert.equal(standing.fromRank, 2)
  assert.deepEqual(standing.rows.at(-1), { ...rows[2], passed: true, slots: -1, fromRank: 2 })
  assert.equal(standing.rows[1].slots, 1)
})

test('a first find puts you on the board, with nobody "passed"', () => {
  const rows = [...board.slice(0, 3), person(4, 'you', 3, 1, true), person(5, 'quad', 2)]
  const standing = standingAfterFind({ rows, ownRowBelow: null }, 3)
  assert.equal(standing.isNew, true)
  assert.equal(standing.fromRank, null)
  assert.equal(standing.rows.some((row) => row.passed), false)
  // You went in above quad, who drops a place and starts one row up.
  assert.deepEqual(
    standing.rows.map((row) => [row.username, row.slots, row.fromRank]),
    [['huskyfan', 0, 3], ['you', 0, 4], ['quad', -1, 4]],
  )
  assert.equal(standingLine(standing), 'You’re on the leaderboard now, in 4th.')
})

test('no climb when nobody was passed', () => {
  const rows = [person(1, 'maya_c', 21), person(2, 'you', 5, 3, true)]
  const standing = standingAfterFind({ rows, ownRowBelow: null }, 2)
  assert.equal(standing.fromRank, 2)
  assert.equal(standingLine(standing), 'You’re 2nd on the leaderboard.')
})

test('your old place is left out when people ahead of it may be off the list', () => {
  // A full list (100 rows) whose last row has more than your old score.
  const rows = Array.from({ length: 100 }, (_, i) => person(i + 1, `p${i}`, 200 - i))
  rows[98] = person(99, 'you', 103, 20, true)
  const standing = standingAfterFind({ rows, ownRowBelow: null }, 5)
  assert.equal(standing.fromRank, null)
  assert.equal(standingLine(standing), 'You’re 99th on the leaderboard.')
})

test('outside the loaded list you are shown on your own; no row means null', () => {
  const me = person(152, 'you', 6, 2, true)
  const standing = standingAfterFind({ rows: board.filter((p) => !p.isMe), ownRowBelow: me }, 2)
  assert.deepEqual(standing.rows, [{ ...me, passed: false, slots: 0, fromRank: 152 }])
  assert.equal(standing.fromRank, null)
  assert.equal(standingAfterFind({ rows: [], ownRowBelow: null }, 2), null)
  assert.equal(standingAfterFind(null, 2), null)
})

test('the podium stands 2nd, 1st, 3rd, with open places left empty', async () => {
  const { podiumSlots } = await import('../src/lib/leaderboard.js')
  const a = { username: 'a' }
  const b = { username: 'b' }
  assert.deepEqual(podiumSlots([a]), [
    { place: 2, person: null },
    { place: 1, person: a },
    { place: 3, person: null },
  ])
  assert.deepEqual(
    podiumSlots([a, b, { username: 'c' }, { username: 'd' }]).map((slot) => slot.person?.username),
    ['b', 'a', 'c'],
  )
  assert.deepEqual(podiumSlots([]).map((slot) => slot.person), [null, null, null])
})
