// Unit tests for the pure pickup helpers. No test library needed:
//   npm test        (runs Node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { formatPickupClock, getPickupLabel, isPickupTimeAvailable } from './pickup.js'

const slots = [
  { time: '11:30', label: '11:30 AM', remaining: 3, full: false },
  { time: '11:45', label: '11:45 AM', remaining: 0, full: true },
  { time: '12:00', label: '12:00 PM', remaining: 10, full: false },
]

test('isPickupTimeAvailable: a listed, open time is available', () => {
  assert.equal(isPickupTimeAvailable(slots, '11:30'), true)
  assert.equal(isPickupTimeAvailable(slots, '12:00'), true)
})

test('isPickupTimeAvailable: a time that dropped off the refreshed list is not available', () => {
  // 11:15 was chosen, then passed, so the backend no longer lists it.
  assert.equal(isPickupTimeAvailable(slots, '11:15'), false)
})

test('isPickupTimeAvailable: a full time is not available', () => {
  assert.equal(isPickupTimeAvailable(slots, '11:45'), false)
})

test('isPickupTimeAvailable: no choice, no list, or a bad list is not available', () => {
  assert.equal(isPickupTimeAvailable(slots, ''), false)
  assert.equal(isPickupTimeAvailable(slots, undefined), false)
  assert.equal(isPickupTimeAvailable([], '11:30'), false)
  assert.equal(isPickupTimeAvailable(null, '11:30'), false)
  assert.equal(isPickupTimeAvailable(undefined, '11:30'), false)
})

test('formatPickupClock: 24-hour time to 12-hour wording', () => {
  assert.equal(formatPickupClock('00:00'), '12:00 AM')
  assert.equal(formatPickupClock('07:05'), '7:05 AM')
  assert.equal(formatPickupClock('12:00'), '12:00 PM')
  assert.equal(formatPickupClock('16:45'), '4:45 PM')
  assert.equal(formatPickupClock('17:00:00'), '5:00 PM') // database TIME values may carry seconds
})

test('formatPickupClock: bad input gives an empty string, not "NaN"', () => {
  assert.equal(formatPickupClock(undefined), '')
  assert.equal(formatPickupClock('abc'), '')
})

test('getPickupLabel: reads the Manila time from the text, whatever the browser time zone is', () => {
  assert.equal(getPickupLabel('scheduled', '2026-11-29T12:00:00'), 'Today at 12:00 PM')
  assert.equal(getPickupLabel('scheduled', '2026-11-29T09:15:00'), 'Today at 9:15 AM')
  assert.equal(getPickupLabel('asap', null), 'ASAP')
})
