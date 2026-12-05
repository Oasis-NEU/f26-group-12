import assert from 'node:assert/strict'
import test from 'node:test'
import {
  changeEmail,
  changePassword,
  checkCode,
  checkEmail,
  checkNewPassword,
  checkUsername,
  describeAuthError,
  describePasswordChangeError,
  isUsernameTaken,
  safeNextPath,
  signUp,
} from '../src/lib/auth.js'

test('only paths on this site count as a place to return to', () => {
  assert.equal(safeNextPath('/caches/abc/log'), '/caches/abc/log')
  assert.equal(safeNextPath('/map?x=1'), '/map?x=1')
  assert.equal(safeNextPath('https://evil.example'), null)
  assert.equal(safeNextPath('//evil.example'), null)
  assert.equal(safeNextPath('/\\evil.example'), null)
  assert.equal(safeNextPath('/login'), null)
  assert.equal(safeNextPath('/login?mode=signup'), null)
  assert.equal(safeNextPath('/loginhelp'), '/loginhelp')
  assert.equal(safeNextPath(null), null)
})

test('field checks give the message to show, or nothing', () => {
  assert.equal(checkEmail(''), 'Enter your email.')
  assert.equal(checkEmail('nope'), 'Enter an email like name@example.com.')
  assert.equal(checkEmail(' you@northeastern.edu '), '')
  assert.equal(checkNewPassword('short'), 'Passwords must be at least 8 characters.')
  assert.equal(checkNewPassword('long enough'), '')
  assert.equal(checkUsername('   '), 'Choose a username.')
  assert.equal(checkUsername('x'.repeat(31)), 'Usernames can be up to 30 characters.')
  assert.equal(checkUsername('husky_hunter'), '')
})

test('Supabase errors become a message under the right field', () => {
  assert.deepEqual(describeAuthError({ code: 'invalid_credentials' }), {
    field: 'password',
    message: 'That email and password don’t match.',
  })
  assert.equal(describeAuthError({ message: 'Database error saving new user', status: 500 }).field, 'username')
  assert.equal(describeAuthError({ status: 429 }).field, null)
  assert.match(describeAuthError({ name: 'AuthRetryableFetchError', status: 0 }).message, /couldn’t be reached/)
  assert.match(describeAuthError({}).message, /Try again/)
})

test('sign up spots an email that already has an account', async () => {
  const fake = {
    auth: { signUp: async () => ({ data: { user: { identities: [] }, session: null }, error: null }) },
  }
  await assert.rejects(
    signUp(fake, { username: 'a', email: 'a@b.co', password: 'longenough' }),
    (error) => error.code === 'user_already_exists',
  )

  const confirming = {
    auth: { signUp: async () => ({ data: { user: { identities: [{}] }, session: null }, error: null }) },
  }
  assert.deepEqual(await signUp(confirming, { username: 'a', email: 'a@b.co', password: 'longenough' }), {
    needsConfirmation: true,
  })
})

test('username check looks for an exact match in profiles', async () => {
  const calls = []
  const fake = {
    from(table) {
      calls.push(['from', table])
      return {
        select(columns) {
          calls.push(['select', columns])
          return this
        },
        eq(column, value) {
          calls.push(['eq', column, value])
          return this
        },
        maybeSingle: async () => ({ data: { id: '1' }, error: null }),
      }
    },
  }
  assert.equal(await isUsernameTaken(fake, ' husky '), true)
  assert.deepEqual(calls, [
    ['from', 'profiles'],
    ['select', 'id'],
    ['eq', 'username', 'husky'],
  ])
})

test('login codes: digits only, 6 to 10 of them, spaces ignored', () => {
  assert.equal(checkCode(''), 'Enter the code from the email.')
  assert.equal(checkCode('12345'), 'Enter the 6-digit code from the email.')
  assert.equal(checkCode('12a456'), 'Enter the 6-digit code from the email.')
  assert.equal(checkCode('123 456'), '')
  assert.equal(describeAuthError({ code: 'otp_expired' }).field, 'code')
  assert.equal(describeAuthError({ message: 'Signups not allowed for otp' }).field, 'email')
})

// A fake Supabase auth that records calls. signInError and updateError are
// what each step answers with.
function fakeAuth({ signInError = null, updateError = null, signOutError = null } = {}) {
  const calls = []
  return {
    calls,
    auth: {
      async signInWithPassword(details) {
        calls.push(['signIn', details])
        return { data: {}, error: signInError }
      },
      async updateUser(details, options) {
        calls.push(options ? ['update', details, options] : ['update', details])
        return { data: {}, error: updateError }
      },
      async signOut(options) {
        calls.push(['signOut', options])
        return { error: signOutError }
      },
    },
  }
}

test('changing your password checks the current one first, then logs out other devices', async () => {
  const supabase = fakeAuth()
  const result = await changePassword(supabase, {
    email: 'you@northeastern.edu',
    currentPassword: 'old password',
    newPassword: 'new password',
  })
  assert.deepEqual(supabase.calls, [
    ['signIn', { email: 'you@northeastern.edu', password: 'old password' }],
    ['update', { password: 'new password' }],
    ['signOut', { scope: 'others' }],
  ])
  assert.deepEqual(result, { othersLoggedOut: true })
})

test('the password still counts as changed if logging out other devices fails', async () => {
  const supabase = fakeAuth({ signOutError: { message: 'network' } })
  const result = await changePassword(supabase, { email: 'a@b.co', currentPassword: 'old password', newPassword: 'new password' })
  assert.deepEqual(result, { othersLoggedOut: false })
})

test('a failed save leaves other devices alone', async () => {
  const supabase = fakeAuth({ updateError: { code: 'weak_password' } })
  await assert.rejects(changePassword(supabase, { email: 'a@b.co', currentPassword: 'old password', newPassword: 'new password' }))
  assert.deepEqual(supabase.calls.map(([step]) => step), ['signIn', 'update'])
})

test('a wrong current password changes nothing', async () => {
  const supabase = fakeAuth({ signInError: { code: 'invalid_credentials' } })
  await assert.rejects(
    changePassword(supabase, { email: 'you@northeastern.edu', currentPassword: 'wrong', newPassword: 'new password' }),
    (error) => error.code === 'wrong_current_password',
  )
  assert.deepEqual(supabase.calls.map(([step]) => step), ['signIn'])
})

test('password change errors show under the right field', () => {
  assert.deepEqual(describePasswordChangeError({ code: 'wrong_current_password' }), {
    field: 'current',
    message: 'That isn’t your current password.',
  })
  assert.deepEqual(describePasswordChangeError({ code: 'same_password' }), {
    field: 'new',
    message: 'That’s your current password. Choose a new one.',
  })
  assert.deepEqual(describePasswordChangeError({ code: 'weak_password' }).field, 'new')
  assert.deepEqual(describePasswordChangeError({ status: 429 }), {
    field: null,
    message: 'Too many tries. Wait a minute, then try again.',
  })
})

test('changing your email asks Supabase for the new one (trimmed), with the links landing on redirectTo', async () => {
  const supabase = fakeAuth()
  await changeEmail(supabase, { newEmail: '  new@northeastern.edu ', redirectTo: 'https://huskycache.example/profile' })
  assert.deepEqual(supabase.calls, [
    ['update', { email: 'new@northeastern.edu' }, { emailRedirectTo: 'https://huskycache.example/profile' }],
  ])
})

test('an email another account uses says so under the field', async () => {
  const supabase = fakeAuth({ updateError: { code: 'email_exists', message: 'Email address already registered' } })
  await assert.rejects(changeEmail(supabase, { newEmail: 'taken@northeastern.edu', redirectTo: '/profile' }), (error) => {
    assert.deepEqual(describeAuthError(error), { field: 'email', message: 'That email already has an account.' })
    return true
  })
})
