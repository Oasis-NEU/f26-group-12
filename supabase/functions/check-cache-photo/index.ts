// check-cache-photo: checks a cache photo with Claude before anyone can see
// it, and only then saves it to the public cache-photos bucket.
//
// The browser (frontend/src/lib/cachePhoto.js) sends, as multipart form
// data, two JPEGs of the same photo, already shrunk and re-encoded on the
// device (which also drops the photo's location data):
//   photo   at most 1600px, for the cache page
//   thumb   at most 800px, for cards
// It answers:
//   200 { status: 'ok', path }            saved; path goes in caches.image
//   200 { status: 'refused', reason }     not OK to show (nothing saved)
//   4xx/5xx { status: 'error', reason, message }
//
// Nobody else can upload to the bucket (it has no upload rule), and the
// database only lets a cache use a photo that's in the bucket, in its own
// hider's folder (supabase/changes/2026-12-03_cache-photos.sql). So every
// photo shown on the site has been through this check.
//
// Secrets (set in the Supabase dashboard, never in the repo):
//   ANTHROPIC_API_KEY   for Claude
//   SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0'
import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import {
  checkFiles,
  DAILY_CHECKS,
  photoPaths,
  readVerdict,
  SYSTEM_PROMPT,
  toBase64,
  VERDICT_SCHEMA,
} from './rules.ts'

const BUCKET = 'cache-photos'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

function fail(status: number, reason: string, message: string) {
  return reply(status, { status: 'error', reason, message })
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})
// One retry, and no longer than 30 seconds a try: the person is waiting.
const anthropic = new Anthropic({ timeout: 30_000, maxRetries: 1 })

async function fileBytes(value: FormDataEntryValue | null): Promise<Uint8Array | null> {
  if (!value || typeof value === 'string') return null
  return new Uint8Array(await value.arrayBuffer())
}

// Asks Claude whether the photo is OK to show. Effort is low: this is a
// quick yes/no. fallbacks: "default" re-runs the request on another model
// if a safety classifier declines it; if every model declines, readVerdict
// counts it as not OK.
async function checkWithClaude(photo: Uint8Array, thumb: Uint8Array) {
  const response = await anthropic.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: VERDICT_SCHEMA },
    },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: toBase64(photo) } },
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: toBase64(thumb) } },
          { type: 'text', text: 'Is this cache photo OK to show publicly?' },
        ],
      },
    ],
  })
  return readVerdict(response)
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (request.method !== 'POST') return fail(405, 'method', 'Use POST.')

  // Who's asking. The photo goes in their folder.
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: userData, error: userError } = token ? await admin.auth.getUser(token) : { data: null, error: true }
  const user = userData?.user
  if (userError || !user) return fail(401, 'signed-out', 'Log in to add a photo.')

  // Refuse anything far too big before reading it.
  const length = Number(request.headers.get('Content-Length') ?? 0)
  if (length > 3 * 1024 * 1024) return fail(413, 'too-big', 'That photo is too big.')

  let photo: Uint8Array | null
  let thumb: Uint8Array | null
  try {
    const form = await request.formData()
    photo = await fileBytes(form.get('photo'))
    thumb = await fileBytes(form.get('thumb'))
  } catch {
    return fail(400, 'missing', 'Send the photo as form data.')
  }
  const problem = checkFiles(photo, thumb)
  if (problem) return fail(problem.status, problem.reason, problem.message)

  // At most DAILY_CHECKS checks per person per day.
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const { count, error: countError } = await admin
    .from('photo_checks')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .gte('created_at', since)
  if (countError) return fail(500, 'unavailable', 'Photos can’t be checked right now. Try again in a moment.')
  if ((count ?? 0) >= DAILY_CHECKS) {
    return fail(429, 'daily-limit', `You’ve used today’s ${DAILY_CHECKS} photo checks. Try again tomorrow.`)
  }
  await admin.from('photo_checks').insert({ user_id: user.id })

  let verdict
  try {
    verdict = await checkWithClaude(photo!, thumb!)
  } catch (error) {
    console.error('check-cache-photo: Claude request failed', error instanceof Anthropic.APIError ? error.status : error)
    return fail(503, 'unavailable', 'Photos can’t be checked right now. Try again in a moment.')
  }
  if (verdict.reason === 'unchecked') {
    return fail(503, 'unavailable', 'Photos can’t be checked right now. Try again in a moment.')
  }
  if (!verdict.ok) return reply(200, { status: 'refused', reason: verdict.reason })

  const paths = photoPaths(user.id, crypto.randomUUID())
  const options = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false }
  const saved = await admin.storage.from(BUCKET).upload(paths.photo, photo!, options)
  const savedThumb = saved.error ? saved : await admin.storage.from(BUCKET).upload(paths.thumb, thumb!, options)
  if (saved.error || savedThumb.error) {
    await admin.storage.from(BUCKET).remove([paths.photo, paths.thumb])
    console.error('check-cache-photo: upload failed', saved.error ?? savedThumb.error)
    return fail(500, 'unavailable', 'The photo couldn’t be saved. Try again in a moment.')
  }
  return reply(200, { status: 'ok', path: paths.photo })
})
