// Tests for the food rating helpers (issue #95).
// Run: node --test frontend/src/utils/ratings.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  describeRating,
  formatAverage,
  formatRatingCount,
  getRatableItems,
  indexMyRatings,
  indexRatingSummary,
  ratingKey,
} from './ratings.js'

test('every star value has a word, not only a colour', () => {
  assert.equal(describeRating(1), '1 star – Poor')
  assert.equal(describeRating(5), '5 stars – Excellent')
})

test('averages always show one decimal place', () => {
  assert.equal(formatAverage(4), '4.0')
  assert.equal(formatAverage(4.25), '4.3')
  assert.equal(formatAverage(3.04), '3.0')
})

test('rating counts use the right word', () => {
  assert.equal(formatRatingCount(1), '1 rating')
  assert.equal(formatRatingCount(12), '12 ratings')
})

test('my ratings are looked up by order and meal, with the edited flag', () => {
  const byKey = indexMyRatings({
    ratings: [
      { order_id: 5, menu_item_id: 2, rating: 4, edited: false },
      { order_id: 5, menu_item_id: 3, rating: 2, edited: true },
    ],
  })

  assert.deepEqual(byKey[ratingKey(5, 2)], { rating: 4, edited: false })
  assert.deepEqual(byKey[ratingKey(5, 3)], { rating: 2, edited: true })
  assert.equal(byKey[ratingKey(6, 2)], undefined)
})

test('a broken ratings list is rejected', () => {
  assert.throws(() => indexMyRatings({}), /invalid list/)
  assert.throws(() => indexRatingSummary(null), /invalid summary/)
  assert.throws(() => indexRatingSummary({ items: [{ menu_item_id: 1, average_rating: 'x', rating_count: 1 }] }), /invalid summary/)
  assert.throws(() => indexRatingSummary({ items: [{ menu_item_id: 1, average_rating: 4, rating_count: 0 }] }), /invalid summary/)
})

test('unrated meals are missing from the summary, so the menu shows "No ratings yet"', () => {
  const byItem = indexRatingSummary({ items: [{ menu_item_id: 3, average_rating: 4.3, rating_count: 3 }] })

  assert.deepEqual(byItem[3], { average: 4.3, count: 3 })
  assert.equal(byItem[4], undefined)
})

test('each meal in an order can be rated once, even on two lines', () => {
  const order = {
    items: [
      { menuItemId: 2, name: 'Adobo' },
      { menuItemId: 4, name: 'Iced tea' },
      { menuItemId: 2, name: 'Adobo' },
    ],
  }

  assert.deepEqual(getRatableItems(order), [
    { menuItemId: 2, name: 'Adobo' },
    { menuItemId: 4, name: 'Iced tea' },
  ])
})
