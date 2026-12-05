import assert from 'node:assert/strict'
import test from 'node:test'
import { PROFILE_ICONS, profileIconFor } from '../src/components/profileIcons.js'
import { loadProfile } from '../src/lib/profile.js'
import { PROFILE_ICON_IDS, isMissingIconColumn, profileIconId, saveProfileIcon, selectProfileRow } from '../src/lib/profileIcon.js'

const ME = '48766480-c5a7-4588-b409-f092a65ba467'

// A stand-in for the Supabase client. answer(call) says what each query
// returns; every query is recorded (table, columns, update, filters).
function fakeClient(answer) {
  const calls = []
  return {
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
        order() {
          return query
        },
        maybeSingle() {
          return query
        },
        then(resolve, reject) {
          return Promise.resolve().then(() => answer(call)).then(resolve, reject)
        },
      }
      return query
    },
    rpc: async () => ({ data: [], error: null }),
  }
}

// What the database says when avatar_icon isn't there yet.
const NO_COLUMN = { data: null, error: { code: '42703', message: 'column profiles.avatar_icon does not exist' } }

test('every icon the database accepts has a picture and a name, in the same order', () => {
  assert.deepEqual(
    PROFILE_ICONS.map((icon) => icon.id),
    PROFILE_ICON_IDS,
  )
  for (const icon of PROFILE_ICONS) {
    assert.ok(icon.name)
    assert.ok(icon.Icon)
  }
  assert.equal(profileIconFor('tent').name, 'Tent')
  assert.equal(profileIconFor(null), null)
})

test('only known icon names count; anything else means initials', () => {
  assert.equal(profileIconId('paw'), 'paw')
  for (const value of [null, undefined, '', 'Paw', 'skull', '<img src=x>', 3]) assert.equal(profileIconId(value), null)
})

test('the profile reads avatar_icon, and still loads before the database has it', async () => {
  const withIcon = fakeClient((call) =>
    call.table === 'profiles' ? { data: { username: 'theo.r', created_at: null, avatar_icon: 'leaf' }, error: null } : { data: [], count: 0, error: null },
  )
  assert.equal((await loadProfile(withIcon, ME)).icon, 'leaf')
  assert.equal(withIcon.calls.find((call) => call.table === 'profiles').columns, 'username, created_at, avatar_icon')

  // Before the SQL runs: the first read fails on the column, the second
  // leaves it out, and the page shows initials.
  const before = fakeClient((call) => {
    if (call.table !== 'profiles') return { data: [], count: 0, error: null }
    return call.columns.includes('avatar_icon') ? NO_COLUMN : { data: { username: 'theo.r', created_at: null }, error: null }
  })
  const profile = await loadProfile(before, ME)
  assert.equal(profile.username, 'theo.r')
  assert.equal(profile.icon, null)
  assert.deepEqual(
    before.calls.filter((call) => call.table === 'profiles').map((call) => call.columns),
    ['username, created_at, avatar_icon', 'username, created_at'],
  )
})

test('other read errors are not retried', async () => {
  const client = fakeClient(() => ({ data: null, error: { code: '42501', message: 'permission denied' } }))
  const result = await selectProfileRow(client, ME, 'username')
  assert.equal(result.error.code, '42501')
  assert.equal(client.calls.length, 1)
  assert.ok(isMissingIconColumn({ code: 'PGRST204', message: "Could not find the 'avatar_icon' column" }))
  assert.ok(!isMissingIconColumn({ code: '42501' }))
})

test('saveProfileIcon saves to your own profile, and null goes back to initials', async () => {
  const client = fakeClient((call) => ({ data: [{ avatar_icon: call.update.avatar_icon }], error: null }))
  assert.equal(await saveProfileIcon(client, ME, 'bird'), 'bird')
  assert.equal(await saveProfileIcon(client, ME, null), null)
  assert.deepEqual(client.calls[0].update, { avatar_icon: 'bird' })
  assert.deepEqual(client.calls[0].filters, [['id', ME]])
  assert.deepEqual(client.calls[1].update, { avatar_icon: null })
})

test('saveProfileIcon refuses unknown names and says why a save failed', async () => {
  const never = fakeClient(() => assert.fail('nothing should be sent'))
  await assert.rejects(saveProfileIcon(never, ME, 'skull'), /couldn’t be saved/)
  assert.equal(never.calls.length, 0)

  const offline = fakeClient(() => {
    throw new TypeError('Failed to fetch')
  })
  await assert.rejects(saveProfileIcon(offline, ME, 'paw'), /couldn’t be reached/)
  const refused = fakeClient(() => NO_COLUMN)
  await assert.rejects(saveProfileIcon(refused, ME, 'paw'), /couldn’t be saved/)
  const noRow = fakeClient(() => ({ data: [], error: null }))
  await assert.rejects(saveProfileIcon(noRow, ME, 'paw'), /couldn’t be saved/)
})
