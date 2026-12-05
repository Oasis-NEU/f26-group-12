import assert from 'node:assert/strict'
import test from 'node:test'
import { readEmailChangeLink, readLinkError } from '../src/lib/emailLink.js'

test('reads the error code from the hash or the query', () => {
  assert.equal(readLinkError('#error=access_denied&error_code=otp_expired', ''), 'otp_expired')
  assert.equal(readLinkError('', '?error_code=bad_jwt'), 'bad_jwt')
  assert.equal(readLinkError('#error=access_denied', ''), 'access_denied')
  assert.equal(readLinkError('', ''), '')
})

test('says what an email-change link meant', () => {
  assert.equal(readEmailChangeLink('#error=access_denied&error_code=otp_expired&error_description=x', ''), 'expired')
  assert.equal(readEmailChangeLink('#error=access_denied', ''), 'failed')
  assert.equal(
    readEmailChangeLink('#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email', ''),
    'half',
  )
  assert.equal(readEmailChangeLink('', ''), '')
  assert.equal(readEmailChangeLink('#message=hello', ''), '')
})
