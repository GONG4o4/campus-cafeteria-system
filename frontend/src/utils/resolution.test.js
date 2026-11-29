// Unit tests for the pure resolution helpers. Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { needsDecision, getResolutionMessage } from './resolution.js'

test('needsDecision: only open and refund_requested orders wait for a decision', () => {
  assert.equal(needsDecision({ resolutionStatus: 'open' }), true)
  assert.equal(needsDecision({ resolutionStatus: 'refund_requested' }), true)
  assert.equal(needsDecision({ resolutionStatus: 'resolved' }), false)
  assert.equal(needsDecision({ resolutionStatus: null }), false)
  assert.equal(needsDecision({}), false)
  assert.equal(needsDecision(null), false)
})

test('getResolutionMessage: names the time the customer asked for and says it is not in the kitchen yet', () => {
  const full = getResolutionMessage('slot_full', 'open', '2026-11-28T10:30:00')
  assert.match(full, /10:30 AM/)
  assert.match(full, /not been sent to the kitchen/)

  const late = getResolutionMessage('time_passed', 'open', '2026-11-28T14:05:00')
  assert.match(late, /2:05 PM/)
})

test('getResolutionMessage: a cancelled-then-paid order and a refund request have their own wording', () => {
  assert.match(getResolutionMessage('paid_after_cancel', 'open', null), /cancelled/)
  assert.match(getResolutionMessage('slot_full', 'refund_requested', '2026-11-28T10:30:00'), /refund request/)
})

test('getResolutionMessage: still readable without a requested time', () => {
  assert.match(getResolutionMessage('slot_full', 'open', null), /your pickup/)
})
