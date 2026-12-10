import { useRef, useState } from 'react'
import Button from '../ui/Button'
import ConfirmModal from '../ui/ConfirmModal'
import StarRating from './StarRating'
import { describeRating, getRatableItems, ratingKey } from '../../utils/ratings'
import './OrderRatings.css'

export default function OrderRatings({ order, ratings, ratingsError, onSave, onRemove }) {
  const items = getRatableItems(order)

  if (items.length === 0) return null

  return (
    <section className="order-ratings" aria-labelledby={`ratings-title-${order.id}`}>
      <h3 id={`ratings-title-${order.id}`}>Rate your meals</h3>
      <p className="order-ratings-note">
        Share a star rating and optional comment to help other students and the cafeteria.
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
  const savedComment = saved?.comment ?? ''
  const [draft, setDraft] = useState(null)
  const [commentDraft, setCommentDraft] = useState(null)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const inFlight = useRef(false)

  const shown = draft ?? savedStars
  const shownComment = commentDraft ?? savedComment
  const changed = shown > 0 && (shown !== savedStars || shownComment.trim() !== savedComment.trim())

  async function handleSave() {
    if (!changed || inFlight.current) return

    inFlight.current = true
    setBusy('saving')
    setMessage('')
    setError('')

    try {
      await onSave(order.id, item.menuItemId, shown, shownComment.trim())
      setDraft(null)
      setCommentDraft(null)
      setMessage(savedStars > 0 ? 'Rating updated.' : 'Thanks! Your rating & feedback were saved.')
    } catch (requestError) {
      setError(requestError.message || 'Unable to save your rating.')
    } finally {
      inFlight.current = false
      setBusy('')
    }
  }

  const [confirmingRemove, setConfirmingRemove] = useState(false)

  function handleRemove() {
    if (inFlight.current || savedStars === 0) return
    setConfirmingRemove(true)
  }

  async function confirmRemoveRating() {
    if (inFlight.current || savedStars === 0) return

    inFlight.current = true
    setBusy('removing')
    setMessage('')
    setError('')

    try {
      await onRemove(order.id, item.menuItemId)
      setDraft(null)
      setCommentDraft(null)
      setConfirmingRemove(false)
      setMessage('Your rating was removed.')
    } catch (requestError) {
      setConfirmingRemove(false)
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

      <div className="order-rating-comment-field">
        <label htmlFor={`rating-comment-${order.id}-${item.menuItemId}`}>
          Comment about {item.name} <span>(optional)</span>
        </label>
        <textarea
          id={`rating-comment-${order.id}-${item.menuItemId}`}
          rows={2}
          maxLength={400}
          placeholder="How was the taste, portion, or temperature?"
          value={shownComment}
          onChange={(event) => setCommentDraft(event.target.value)}
          disabled={busy !== ''}
        />
      </div>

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

      <ConfirmModal
        open={confirmingRemove}
        eyebrow="Meal rating"
        title={`Remove rating for ${item.name}?`}
        message="Your star rating and comment for this meal will be removed. You can rate it again anytime."
        confirmLabel="Remove rating"
        cancelLabel="Keep rating"
        tone="danger"
        icon="trash"
        busy={busy === 'removing'}
        onConfirm={confirmRemoveRating}
        onCancel={() => setConfirmingRemove(false)}
      />
    </li>
  )
}
