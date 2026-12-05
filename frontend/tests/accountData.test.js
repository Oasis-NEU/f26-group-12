import assert from 'node:assert/strict'
import test from 'node:test'
import { formatPoints, getInitials, loadAccountSummary } from '../src/components/accountData.js'

// Fake Supabase client: each table name maps to the result its query returns.
function createSupabaseStub(resultsByTable) {
  const calls = []
  return {
    calls,
    client: {
      from(table) {
        calls.push(['from', table])
        const query = {
          select: (columns) => (calls.push(['select', table, columns]), query),
          eq: (column, value) => (calls.push(['eq', table, column, value]), query),
          maybeSingle: () => query,
          then: (resolve, reject) => Promise.resolve(resultsByTable[table]).then(resolve, reject),
        }
        return query
      },
    },
  }
}

test('loadAccountSummary adds up the points stored on each find', async () => {
  const { calls, client } = createSupabaseStub({
    profiles: { data: { username: 'the_real_husky_hunter', avatar_icon: 'compass' }, error: null },
    finds: {
      // The third is a find of a cache taken down since: it still counts.
      data: [{ points: 3 }, { points: 1 }, { points: 2 }],
      error: null,
    },
  })

  const summary = await loadAccountSummary(client, 'user-1')

  assert.deepEqual(summary, { username: 'the_real_husky_hunter', icon: 'compass', points: 6 })
  assert.ok(calls.some((call) => call[0] === 'select' && call[1] === 'profiles' && call[2] === 'username, avatar_icon'))
  assert.ok(calls.some((call) => call[0] === 'select' && call[1] === 'finds' && call[2] === 'points'))
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'finds' && call[2] === 'finder_id'))
})

test('loadAccountSummary throws Supabase errors', async () => {
  const { client } = createSupabaseStub({
    profiles: { data: null, error: new Error('nope') },
    finds: { data: [], error: null },
  })

  await assert.rejects(loadAccountSummary(client, 'user-1'), /nope/)
})

test('getInitials uses the first two letters of the username', () => {
  assert.equal(getInitials('the_real_husky_hunter_class_of_2029'), 'TH')
  assert.equal(getInitials('maya.chen'), 'MA')
  assert.equal(getInitials('_x_ninja'), 'XN')
  assert.equal(getInitials(''), '?')
})

test('formatPoints handles singular and plural', () => {
  assert.equal(formatPoints(1), '1 point')
  assert.equal(formatPoints(4), '4 points')
  assert.equal(formatPoints(0), '0 points')
})

test('announceProfileIcon tells listeners whose icon changed, and to what', async () => {
  const { accountChanges, announceProfileIcon } = await import('../src/components/accountData.js')
  const heard = []
  const listener = (event) => heard.push(event.detail)
  accountChanges.addEventListener('icon', listener)
  announceProfileIcon('user-1', 'tent')
  announceProfileIcon('user-1', null)
  accountChanges.removeEventListener('icon', listener)
  assert.deepEqual(heard, [
    { userId: 'user-1', icon: 'tent' },
    { userId: 'user-1', icon: null },
  ])
})

test('announceUsername tells listeners whose username changed, and to what', async () => {
  const { accountChanges, announceUsername } = await import('../src/components/accountData.js')
  const heard = []
  const listener = (event) => heard.push(event.detail)
  accountChanges.addEventListener('username', listener)
  announceUsername('user-1', 'maya_c')
  accountChanges.removeEventListener('username', listener)
  announceUsername('user-1', 'ignored')
  assert.deepEqual(heard, [{ userId: 'user-1', username: 'maya_c' }])
})
