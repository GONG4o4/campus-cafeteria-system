// Tests for the order issue helpers (issue #101).
// Run: node --test frontend/src/utils/orderIssues.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  describeOffer,
  describeOutcome,
  formatIssueTime,
  getStaffActions,
  groupIssuesByOrder,
  isActive,
  validatePhoto,
  validateReport,
} from './orderIssues.js'

const base = { item_name: 'Adobo', alternative_name: 'Chicken Curry', refund_amount: '75.00', rejection_reason: 'Checked on camera' }

test('offers are described in plain words', () => {
  assert.equal(describeOffer({ ...base, resolution_type: 'replacement' }), 'The cafeteria will give you Adobo again.')
  assert.equal(describeOffer({ ...base, resolution_type: 'alternative' }), 'The cafeteria offers Chicken Curry instead of Adobo.')
  assert.equal(describeOffer({ ...base, resolution_type: null }), '')
})

test('final results are described, including the rejection reason', () => {
  assert.equal(describeOutcome({ ...base, status: 'rejected' }), 'Rejected: Checked on camera')
  assert.equal(describeOutcome({ ...base, status: 'resolved', resolution_type: 'refund' }), 'Refunded ₱75.00.')
  assert.equal(describeOutcome({ ...base, status: 'resolved', resolution_type: 'alternative' }), 'You accepted Chicken Curry instead.')
  assert.equal(describeOutcome({ ...base, status: 'under_review' }), '')
})

test('staff only see actions that fit the report status', () => {
  assert.deepEqual(getStaffActions({ status: 'open' }), ['start_review', 'offer_replacement', 'offer_alternative', 'start_refund', 'reject'])
  assert.deepEqual(getStaffActions({ status: 'under_review', refund_status: 'pending' }), ['confirm_refund'])
  assert.deepEqual(getStaffActions({ status: 'awaiting_customer' }), ['start_refund', 'reject'])
  assert.deepEqual(getStaffActions({ status: 'resolved' }), [])
  assert.deepEqual(getStaffActions({ status: 'rejected' }), [])
})

test('reports are checked before sending', () => {
  const ok = { orderItemId: 3, issueType: 'missing', quantity: 1, maxQuantity: 2, description: '' }
  assert.equal(validateReport(ok), '')
  assert.match(validateReport({ ...ok, orderItemId: NaN }), /Choose the item/)
  // An empty select becomes Number('') === 0, which must not count as a chosen item.
  assert.match(validateReport({ ...ok, orderItemId: Number('') }), /Choose the item/)
  assert.match(validateReport({ ...ok, issueType: '' }), /missing or incorrect/)
  assert.match(validateReport({ ...ok, quantity: 3 }), /ordered 2/)
  assert.match(validateReport({ ...ok, quantity: 0 }), /how many/)
  assert.match(validateReport({ ...ok, description: 'x'.repeat(501) }), /500/)
})

test('photos are optional and limited to JPG, PNG or WebP up to 3 MB', () => {
  assert.equal(validatePhoto(null), '')
  assert.equal(validatePhoto({ type: 'image/png', size: 1000 }), '')
  assert.match(validatePhoto({ type: 'image/gif', size: 1000 }), /JPG, PNG or WebP/)
  assert.match(validatePhoto({ type: 'image/jpeg', size: 4 * 1024 * 1024 }), /3 MB/)
})

test('reports are grouped by order, and active ones are recognised', () => {
  const grouped = groupIssuesByOrder([{ order_id: 1, issue_id: 1 }, { order_id: 2, issue_id: 2 }, { order_id: 1, issue_id: 3 }])
  assert.deepEqual(Object.keys(grouped), ['1', '2'])
  assert.equal(grouped[1].length, 2)
  assert.equal(isActive({ status: 'awaiting_customer' }), true)
  assert.equal(isActive({ status: 'resolved' }), false)
})

test('times are shown in a readable 12-hour format', () => {
  assert.equal(formatIssueTime('2026-11-29T14:05:00'), 'Nov 29, 2:05 PM')
  assert.equal(formatIssueTime('2026-11-29T00:00:00'), 'Nov 29, 12:00 AM')
  assert.equal(formatIssueTime(null), '')
})
