// Tests for the Top Picks response check used by the menu, landing page and staff dashboard.
// Run: node --test frontend/src/utils/topPicks.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseTopPicks, getPickLabel } from './topPicks.js'

function pick(rank, id, overrides = {}) {
  return {
    rank,
    menu_item_id: id,
    name: `Meal ${id}`,
    price: '75.00',
    image_url: null,
    is_available: true,
    reason: 'featured',
    best_seller_rank: null,
    ...overrides,
  }
}

test('keeps the backend order exactly, without sorting', () => {
  const items = [pick(1, 9), pick(2, 3, { reason: 'best_seller' }), pick(3, 5, { reason: 'best_seller' })]

  assert.deepEqual(parseTopPicks({ items }).map((item) => item.menu_item_id), [9, 3, 5])
})

test('an empty list is valid and stays empty', () => {
  assert.deepEqual(parseTopPicks({ items: [], limit: 8 }), [])
})

test('a single pick is returned as is', () => {
  const result = parseTopPicks({ items: [pick(1, 4, { name: 'A very long meal name '.repeat(5) })] })

  assert.equal(result.length, 1)
  assert.equal(result[0].rank, 1)
})

test('missing or broken lists are rejected instead of being shown', () => {
  for (const data of [null, {}, { items: 'x' }, { items: [{}] }]) {
    assert.throws(() => parseTopPicks(data), /invalid list/)
  }
})

test('a pick with a bad field is rejected', () => {
  const bad = [
    pick(0, 1),
    pick(1, 0),
    pick(1, 1, { price: 'free' }),
    pick(1, 1, { price: -1 }),
    pick(1, 1, { is_available: 'yes' }),
    pick(1, 1, { image_url: 5 }),
    pick(1, 1, { reason: 'random' }),
  ]

  for (const item of bad) {
    assert.throws(() => parseTopPicks({ items: [item] }), /invalid list/)
  }
})

test('missing images and unavailable meals are allowed', () => {
  const result = parseTopPicks({ items: [pick(1, 1, { image_url: null, is_available: false })] })

  assert.equal(result[0].image_url, null)
  assert.equal(result[0].is_available, false)
})

test('labels say why a meal is a top pick', () => {
  assert.equal(getPickLabel(pick(1, 1)), 'Featured')
  assert.equal(getPickLabel(pick(1, 1, { reason: 'best_seller' })), 'Best seller')
})
