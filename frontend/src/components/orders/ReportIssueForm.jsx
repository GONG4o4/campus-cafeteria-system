import { useRef, useState } from 'react'
import Button from '../ui/Button'
import { reportOrderIssue, uploadIssuePhoto } from '../../requestApi'
import { MAX_TEXT, validatePhoto, validateReport } from '../../utils/orderIssues'

// Form to report a missing or incorrect item from a picked-up order (issue #101).
// The backend checks again that the order is yours, the item is in it and the
// report window is still open.
export default function ReportIssueForm({ order, onSubmitted, onCancel }) {
  const [orderItemId, setOrderItemId] = useState(order.items.length === 1 ? order.items[0].id : '')
  const [issueType, setIssueType] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [description, setDescription] = useState('')
  const [photo, setPhoto] = useState(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  // Blocks a second click right away, before React re-renders the disabled button.
  const inFlight = useRef(false)

  const item = order.items.find((line) => line.id === Number(orderItemId))
  const maxQuantity = item ? item.quantity : 1

  function handlePhoto(event) {
    const file = event.target.files?.[0] || null
    const problem = validatePhoto(file)
    setError(problem)
    setPhoto(problem ? null : file)
    if (problem) event.target.value = ''
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (inFlight.current) return

    const report = {
      orderItemId: Number(orderItemId),
      issueType,
      quantity: Number(quantity),
      maxQuantity,
      description: description.trim(),
    }
    const problem = validateReport(report)

    if (problem) {
      setError(problem)
      return
    }

    inFlight.current = true
    setSending(true)
    setError('')

    try {
      const body = {
        order_item_id: report.orderItemId,
        issue_type: report.issueType,
        quantity: report.quantity,
      }
      if (report.description) body.description = report.description

      const result = await reportOrderIssue(order.id, body)
      let photoError = ''

      if (photo) {
        try {
          await uploadIssuePhoto(result.issue.issue_id, photo)
        } catch (uploadError) {
          photoError = uploadError.message
        }
      }

      onSubmitted(photoError
        ? `Your report was sent, but the photo was not added: ${photoError}`
        : 'Your report was sent to the cafeteria staff. You can follow it below.')
    } catch (requestError) {
      setError(requestError.message || 'Unable to send your report.')
    } finally {
      inFlight.current = false
      setSending(false)
    }
  }

  return (
    <form className="report-issue-form" onSubmit={handleSubmit} noValidate>
      <h3>Report a problem with {order.reference}</h3>

      <label htmlFor={`issue-item-${order.id}`}>Which item?</label>
      <select
        id={`issue-item-${order.id}`}
        value={orderItemId}
        onChange={(event) => {
          setOrderItemId(event.target.value)
          setQuantity(1)
        }}
        disabled={sending}
      >
        <option value="">Choose an item</option>
        {order.items.map((line) => (
          <option key={line.id} value={line.id}>
            {line.quantity}× {line.name}
          </option>
        ))}
      </select>

      <fieldset disabled={sending}>
        <legend>What went wrong?</legend>
        <label className="report-issue-choice">
          <input
            type="radio"
            name={`issue-type-${order.id}`}
            value="missing"
            checked={issueType === 'missing'}
            onChange={() => setIssueType('missing')}
          />
          I did not get this item (missing)
        </label>
        <label className="report-issue-choice">
          <input
            type="radio"
            name={`issue-type-${order.id}`}
            value="incorrect"
            checked={issueType === 'incorrect'}
            onChange={() => setIssueType('incorrect')}
          />
          I got a different item (incorrect)
        </label>
      </fieldset>

      <label htmlFor={`issue-qty-${order.id}`}>How many? (you ordered {maxQuantity})</label>
      <input
        id={`issue-qty-${order.id}`}
        type="number"
        min="1"
        max={maxQuantity}
        value={quantity}
        onChange={(event) => setQuantity(event.target.value === '' ? '' : Number(event.target.value))}
        disabled={sending}
      />

      <label htmlFor={`issue-desc-${order.id}`}>Details (optional)</label>
      <textarea
        id={`issue-desc-${order.id}`}
        rows="3"
        maxLength={MAX_TEXT}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder="For example: I got Sinigang instead of Adobo."
        disabled={sending}
      />

      <label htmlFor={`issue-photo-${order.id}`}>Photo (optional, JPG/PNG/WebP, up to 3 MB)</label>
      <input
        id={`issue-photo-${order.id}`}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handlePhoto}
        disabled={sending}
      />
      <p className="report-issue-hint">Only you and the cafeteria staff can see the photo.</p>

      {error && <p className="report-issue-error" role="alert">{error}</p>}

      <div className="report-issue-actions">
        <Button type="submit" disabled={sending}>
          {sending ? 'Sending...' : 'Send report'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={sending}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
