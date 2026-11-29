// Tests for the "Food to discard" helpers (issue #98).
// Run: node --test frontend/src/utils/foodDisposal.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { describeItems, formatDisposalTime, parseFoodDisposals } from './foodDisposal.js'

function response(overrides = {}) {
  return {
    status: 'pending',
    disposals: [
      {
        order_id: 20,
        status: 'pending',
        queue_number: 4,
        items: [{ name: 'Adobo', quantity: 2, unit_price: '60.00', subtotal: '120.00' }],
        total_quantity: 2,
        total_value: '120.00',
      },
    ],
    summary: { pending_orders: 1, discarded_orders: 3, discarded_quantity: 5, discarded_value: '310.50' },
    ...overrides,
  }
}

test('a valid list is kept in the backend order with numeric totals', () => {
  const result = parseFoodDisposals(response())

  assert.equal(result.disposals[0].order_id, 20)
  assert.deepEqual(result.summary, {
    pendingOrders: 1,
    discardedOrders: 3,
    discardedQuantity: 5,
    discardedValue: 310.5,
  })
})

test('an empty list is valid', () => {
  assert.deepEqual(parseFoodDisposals(response({ disposals: [] })).disposals, [])
})

test('broken responses are rejected instead of being shown', () => {
  assert.throws(() => parseFoodDisposals(null), /invalid list/)
  assert.throws(() => parseFoodDisposals(response({ summary: null })), /invalid list/)
  assert.throws(() => parseFoodDisposals(response({ disposals: [{ order_id: 1, status: 'resold', items: [] }] })), /invalid list/)
  assert.throws(
    () => parseFoodDisposals(response({ disposals: [{ order_id: 1, status: 'pending', items: [{ name: 'x', quantity: 0, subtotal: '1' }], total_quantity: 0, total_value: '1' }] })),
    /invalid list/,
  )
})

test('times are shown in a readable 12-hour format', () => {
  assert.equal(formatDisposalTime('2026-11-29T14:05:00'), 'Nov 29, 2026 2:05 PM')
  assert.equal(formatDisposalTime('2026-01-03T00:30:00'), 'Jan 3, 2026 12:30 AM')
  assert.equal(formatDisposalTime(null), '')
})

test('items are listed with their quantities', () => {
  assert.equal(
    describeItems([{ name: 'Adobo', quantity: 2 }, { name: 'Iced Tea', quantity: 1 }]),
    '2 × Adobo, 1 × Iced Tea',
  )
})
