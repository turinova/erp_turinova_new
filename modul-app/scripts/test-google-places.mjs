#!/usr/bin/env node
/**
 * Places API (New) kulcs + Place ID próba.
 *
 *   node --env-file=.env.local scripts/test-google-places.mjs
 *   node --env-file=.env.local scripts/test-google-places.mjs --place=ChIJ…
 *
 * Env: GOOGLE_PLACES_API_KEY
 * Siker: rating + userRatingCount. 403 = kulcs / Places API (New) / billing.
 */

const key = process.env.GOOGLE_PLACES_API_KEY
const placeArg = process.argv.find((a) => a.startsWith('--place='))
const placeId =
  placeArg?.slice('--place='.length) ||
  process.env.GOOGLE_PLACE_ID ||
  'ChIJUb17_GfaQ0cRas5KifuowQ8'

if (!key) {
  console.error('Hiányzik GOOGLE_PLACES_API_KEY')
  process.exit(1)
}

const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`
const res = await fetch(url, {
  headers: {
    'X-Goog-Api-Key': key,
    'X-Goog-FieldMask': 'id,displayName,rating,userRatingCount'
  }
})
const text = await res.text()
console.log('placeId', placeId)
console.log('status', res.status)
console.log(text)

if (!res.ok) {
  console.error(`
Javítás (Google Cloud Console):
1) APIs & Services → Library → „Places API (New)” → Enable
2) Billing aktív a projekten
3) Credentials → API key:
   - Application restrictions: None (vagy IP), NE HTTP referrer
   - API restrictions: Places API (New) legyen a listában
4) Vercel / .env.local kulcs egyezzen; várj 2–5 percet
`)
  process.exit(2)
}

const body = JSON.parse(text)
console.log(
  'OK',
  body.displayName?.text ?? body.displayName,
  'rating=',
  body.rating,
  'count=',
  body.userRatingCount
)
