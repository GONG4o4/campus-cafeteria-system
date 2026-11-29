import { useRef, useState } from 'react'
import Button from '../ui/Button'
import StarRating from './StarRating'
import { describeRating, getRatableItems, ratingKey } from '../../utils/ratings'
import './OrderRatings.css'

// Lets the customer rate each meal in a picked-up order (issue #95).
//   ratings  - { [ratingKey]: { rating, edited } } from GET /api/ratings/mine
//   onSave(orderId, menuItemId, stars) and onRemove(orderId, menuItemId) return promises.
// The backend checks that the order is theirs and picked up; this only shows the form.
export default function OrderRatings({ order, ratings, ratingsError, onSave, onRemove }) {
  const items = getRatableItems(order)

  if (items.length === 0) return null

  return (
    <section className="order-ratings" aria-labelledby={`ratings-title-${order.id}`}>
      <h3 id={`ratings-title-${order.id}`}>Rate your meals</h3>
      <p className="order-ratings-note">
        Your rating helps other customers. Ratings are customer feedback, not a guarantee of quality.
      </p>

      {ratingsError ? (
        <p className="order-ratings-error" role="alert">{ratingsError}</p>
      ) : (
        <ul className="order-ratings-list">
          {items.map((item) => (
            <RatingRow
              key={item.menuItemId}
              order={order}
              item={item}
              saved={ratings[ratingKey(order.id, item.menuItemId)]}
              onSave={onSave}
              onRemove={onRemove}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function RatingRow({ order, item, saved, onSave, onRemove }) {
  const savedStars = saved?.rating ?? 0
  // null = the customer has not picked anything new yet, so show the saved stars.
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  // Blocks a second click right away, before React re-renders the disabled button.
  const inFlight = useRef(false)

  const shown = draft ?? savedStars
  const changed = shown > 0 && shown !== savedStars

  async function handleSave() {
    if (!changed || inFlight.current) return

    inFlight.current = true
    setBusy('saving')
    setMessage('')
    setError('')

    try {
      await onSave(order.id, item.menuItemId, shown)
      setDraft(null)
      setMessage(savedStars > 0 ? 'Rating updated.' : 'Thanks! Your rating was saved.')
    } catch (requestError) {
      setError(requestError.message || 'Unable to save your rating.')
    } finally {
      inFlight.current = false
      setBusy('')
    }
  }

  async function handleRemove() {
    if (inFlight.current || savedStars === 0) return
    if (!window.confirm(`Remove your rating for ${item.name}?`)) return

    inFlight.current = true
    setBusy('removing')
    setMessage('')
    setError('')

    try {
      await onRemove(order.id, item.menuItemId)
      setDraft(null)
      setMessage('Your rating was removed.')
    } catch (requestError) {
      setError(requestError.message || 'Unable to remove your rating.')
    } finally {
      inFlight.current = false
      setBusy('')
    }
  }

  return (
    <li className="order-rating-row">
      <StarRating
        name={`rating-${order.id}-${item.menuItemId}`}
        label={`Rate ${item.name}`}
        value={shown}
        onChange={setDraft}
        disabled={busy !== ''}
      />

      <p className="order-rating-saved">
        {savedStars > 0 ? (
          <>
            Your rating: {describeRating(savedStars)}
            {saved.edited && <span className="order-rating-edited">Edited</span>}
          </>
        ) : (
          'Not rated yet'
        )}
      </p>

      <div className="order-rating-actions">
        <Button onClick={handleSave} disabled={!changed || busy !== ''}>
          {busy === 'saving' ? 'Saving...' : savedStars > 0 ? 'Update rating' : 'Save rating'}
        </Button>

        {savedStars > 0 && (
          <Button variant="secondary" onClick={handleRemove} disabled={busy !== ''}>
            {busy === 'removing' ? 'Removing...' : 'Remove rating'}
          </Button>
        )}
      </div>

      <p className="order-rating-feedback" role="status" aria-live="polite">
        {message}
      </p>
      {error && <p className="order-ratings-error" role="alert">{error}</p>}
    </li>
  )
}
