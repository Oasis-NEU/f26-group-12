import assert from 'node:assert/strict'
import test from 'node:test'
import {
  describeUsernameError,
  findDateText,
  isPlaceholderUsername,
  joinedText,
  loadProfile,
  rankText,
  saveUsername,
  statLabels,
} from '../src/lib/profile.js'

const ME = '48766480-c5a7-4588-b409-f092a65ba467'

// A stand-in for the Supabase client. tables maps a table name to what its
// query returns; every query is recorded (table, columns, options, filters).
function fakeClient({ tables = {}, rpc = { data: [], error: null }, update } = {}) {
  const calls = []
  const client = {
    calls,
    from(table) {
      const call = { table, filters: [] }
      calls.push(call)
      const query = {
        select(columns, options) {
          call.columns = columns
          call.options = options
          return query
        },
        update(values) {
          call.update = values
          return query
        },
        eq(column, value) {
          call.filters.push([column, value])
          return query
        },
        order(column, options) {
          call.order = [column, options]
          return query
        },
        maybeSingle() {
          return query
        },
        then(resolve, reject) {
          const result = call.update ? update : tables[table]
          return Promise.resolve(typeof result === 'function' ? result() : result).then(resolve, reject)
        },
      }
      return query
    },
    rpc: async (name, args) => (calls.push({ rpc: name, args }), typeof rpc === 'function' ? rpc() : rpc),
  }
  return client
}

const TABLES = {
  profiles: { data: { username: 'theo.r', created_at: '2026-11-02T15:00:00Z' }, error: null },
  finds: {
    data: [
      { points: 3, created_at: '2026-11-30T15:00:00Z', caches: { id: 'c1', title: 'Snell Study Break', location_name: 'near Snell Library' } },
      { points: '2', created_at: '2026-11-20T15:00:00Z', caches: null },
      { points: 5, created_at: '2026-11-10T15:00:00Z', caches: null },
    ],
    error: null,
  },
  caches: { data: null, count: 2, error: null },
}

test('loadProfile adds up the points, counts finds and hidden caches, and reads your rank', async () => {
  const client = fakeClient({
    tables: TABLES,
    rpc: { data: [{ rank: 1, is_me: false, in_top: true }, { rank: '7', is_me: true, in_top: false }], error: null },
  })
  assert.deepEqual(await loadProfile(client, ME), {
    username: 'theo.r',
    icon: null,
    joinedAt: '2026-11-02T15:00:00Z',
    points: 10,
    finds: 3,
    hidden: 2,
    rank: 7,
    lastFind: {
      foundAt: '2026-11-30T15:00:00Z',
      cache: { id: 'c1', title: 'Snell Study Break', location_name: 'near Snell Library' },
    },
  })
  const byTable = Object.fromEntries(client.calls.filter((call) => call.table).map((call) => [call.table, call]))
  assert.deepEqual(byTable.profiles.filters, [['id', ME]])
  assert.deepEqual(byTable.finds.filters, [['finder_id', ME]])
  // Newest first, so the first row is the last find.
  assert.deepEqual(byTable.finds.order, ['created_at', { ascending: false }])
  assert.deepEqual(byTable.caches.filters, [['created_by', ME]])
  // Only a count of caches, never their columns.
  assert.deepEqual(byTable.caches.options, { count: 'exact', head: true })
  assert.deepEqual(client.calls.find((call) => call.rpc), { rpc: 'leaderboard', args: { p_limit: 1 } })
})

test('nothing on the page selects secret_code', async () => {
  const client = fakeClient({ tables: TABLES })
  await loadProfile(client, ME)
  for (const call of client.calls.filter((entry) => entry.table)) {
    assert.ok(!String(call.columns).includes('secret_code'))
  }
})

test('with no finds there is no rank, and a failed leaderboard leaves the rest', async () => {
  const empty = fakeClient({ tables: { ...TABLES, finds: { data: [], error: null } } })
  const profile = await loadProfile(empty, ME)
  assert.equal(profile.points, 0)
  assert.equal(profile.finds, 0)
  assert.equal(profile.rank, null)
  assert.equal(profile.lastFind, null)

  const failing = fakeClient({ tables: TABLES, rpc: { data: null, error: { message: 'function missing' } } })
  assert.equal((await loadProfile(failing, ME)).rank, null)
  const throwing = fakeClient({
    tables: TABLES,
    rpc: () => {
      throw new TypeError('Failed to fetch')
    },
  })
  assert.equal((await loadProfile(throwing, ME)).rank, null)
})

test('loadProfile throws when a table fails, the profile is missing, or it takes too long', async () => {
  await assert.rejects(loadProfile(fakeClient({ tables: { ...TABLES, finds: { data: null, error: { code: '42501' } } } }), ME))
  await assert.rejects(loadProfile(fakeClient({ tables: { ...TABLES, profiles: { data: null, error: null } } }), ME))
  const slow = fakeClient({ tables: { ...TABLES, profiles: () => new Promise(() => {}) } })
  await assert.rejects(loadProfile(slow, ME, 10), /timeout/)
})

test('saveUsername trims, saves to your own profile and returns the saved name', async () => {
  const client = fakeClient({ update: { data: [{ username: 'maya_c' }], error: null } })
  assert.equal(await saveUsername(client, ME, '  maya_c '), 'maya_c')
  assert.deepEqual(client.calls[0].update, { username: 'maya_c' })
  assert.deepEqual(client.calls[0].filters, [['id', ME]])
  assert.equal(client.calls[0].columns, 'username')
})

test('saveUsername checks the name before sending it', async () => {
  const client = fakeClient({ update: { data: [{ username: 'x' }], error: null } })
  await assert.rejects(saveUsername(client, ME, '   '), { message: 'Choose a username.' })
  await assert.rejects(saveUsername(client, ME, 'a'.repeat(31)), { message: 'Usernames can be up to 30 characters.' })
  assert.equal(client.calls.length, 0)
})

test('saveUsername explains a taken name, no saved row, and no connection', async () => {
  await assert.rejects(
    saveUsername(fakeClient({ update: { data: null, error: { code: '23505', message: 'duplicate key value' } } }), ME, 'maya_c'),
    { message: 'That username is taken. Try another.' },
  )
  await assert.rejects(saveUsername(fakeClient({ update: { data: [], error: null } }), ME, 'maya_c'), {
    message: 'Your username couldn’t be saved. Try again in a moment.',
  })
  const offline = fakeClient({
    update: () => {
      throw new TypeError('Failed to fetch')
    },
  })
  await assert.rejects(saveUsername(offline, ME, 'maya_c'), {
    message: 'HuskyCache couldn’t be reached. Check your connection and try again.',
  })
})

test('describeUsernameError covers the database length rule and unknown errors', () => {
  assert.equal(describeUsernameError({ code: '23514', message: 'violates check constraint "username_length"' }), 'Usernames can be up to 30 characters.')
  assert.equal(describeUsernameError({ code: 'XX000' }), 'Your username couldn’t be saved. Try again in a moment.')
})

test('the words beside the numbers', () => {
  assert.deepEqual(statLabels({ points: 1, finds: 1, hidden: 1 }), { points: 'point', finds: 'cache found', hidden: 'cache hidden' })
  assert.deepEqual(statLabels({ points: 0, finds: 5, hidden: 2 }), { points: 'points', finds: 'caches found', hidden: 'caches hidden' })
  assert.equal(rankText({ rank: 3, finds: 6 }), '#3 on the leaderboard')
  assert.equal(rankText({ rank: null, finds: 0 }), 'Not on the leaderboard yet')
  // Finds, but the leaderboard couldn't load: no line rather than a wrong one.
  assert.equal(rankText({ rank: null, finds: 4 }), '')
})

test('joinedText says the month and year, or nothing', () => {
  assert.equal(joinedText('2026-11-15T12:00:00Z'), 'Joined November 2026')
  assert.equal(joinedText(null), '')
  assert.equal(joinedText('not a date'), '')
})

test('isPlaceholderUsername spots only the name the database made for this account', () => {
  assert.equal(isPlaceholderUsername('user_48766480', ME), true)
  assert.equal(isPlaceholderUsername('user_12345678', ME), false)
  assert.equal(isPlaceholderUsername('theo.r', ME), false)
  assert.equal(isPlaceholderUsername('user_48766480', undefined), false)
})

test('findDateText leaves the year out for this year only', () => {
  const now = new Date('2026-12-03T12:00:00')
  assert.equal(findDateText('2026-11-30T15:00:00', now), 'Nov 30')
  assert.equal(findDateText('2025-11-30T15:00:00', now), 'Nov 30, 2025')
  assert.equal(findDateText(null, now), '')
})
