import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  googleReviewThankSmsUrl,
  parseGoogleReviewCustomerParam
} from './google-profile'

test('parseGoogleReviewCustomerParam accepts UUID', () => {
  assert.equal(
    parseGoogleReviewCustomerParam('45DD7C02-28E9-4F4A-B74C-704F63437927'),
    '45dd7c02-28e9-4f4a-b74c-704f63437927'
  )
  assert.equal(parseGoogleReviewCustomerParam('not-a-uuid'), null)
  assert.equal(parseGoogleReviewCustomerParam(''), null)
})

test('googleReviewThankSmsUrl includes s=sms and c=', () => {
  const id = '45dd7c02-28e9-4f4a-b74c-704f63437927'
  const url = googleReviewThankSmsUrl('https://app.example/', 'AbC123', id)
  assert.equal(url, `https://app.example/g/AbC123?s=sms&c=${id}`)
})
