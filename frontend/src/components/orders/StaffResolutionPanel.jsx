import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RotateCcw,
  X,
  Zap,
} from 'lucide-react'
import Button from '../ui/Button'
import { Alert } from '../ui/Feedback'
import { closePaymentReview, getPickupSlots, resolveStaffOrder } from '../../requestApi'
import { resolutionReasonLabels } from '../../utils/resolution'
import './StaffResolutionPanel.css'

function formatMoney(amount) {
  return `₱${Number(amount).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function formatTime(text) {
  return text ? text.slice(11, 16) : ''
}

export default function StaffResolutionPanel({ data, canAct, onChanged }) {
  const [busyKey, setBusyKey] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [form, setForm] = useState(null)
  const [slots, setSlots] = useState([])
  const [time, setTime] = useState('')
  const [refundConfirmed, setRefundConfirmed] = useState(false)

  const orders = data?.orders || []
  const reviews = data?.payment_reviews || []

  if (orders.length === 0 && reviews.length === 0) {
    return null
  }

  async function run(key, action, successMessage) {
    if (busyKey) return

    setBusyKey(key)
    setError('')
    setMessage('')

    try {
      await action()
      setForm(null)
      setMessage(successMessage)
      await onChanged()
    } catch (requestError) {
      setError(requestError.message || 'That did not work. Please try again.')
    } finally {
      setBusyKey('')
    }
  }

  async function openForm(key, mode) {
    setForm({ key, mode })
    setTime('')
    setRefundConfirmed(false)
    setError('')

    if (mode === 'slot') {
      try {
        const result = await getPickupSlots()
        setSlots(result.slots.filter((slot) => !slot.full))
      } catch (requestError) {
        setSlots([])
        setError(requestError.message || 'Unable to load pickup times.')
      }
    }
  }

  return (
    <section className="staff-resolution" aria-label="Orders that need attention">
      <div className="staff-resolution-top">
        <span className="staff-resolution-icon" aria-hidden="true">
          <AlertTriangle size={18} />
        </span>
        <div>
          <h2>Needs attention ({orders.length + reviews.length})</h2>
          <p>
            These orders are <strong>not in the preparation queue</strong>. Do not prepare them until
            they are resolved. Nothing here is changed automatically.
          </p>
        </div>
      </div>

      {message && <Alert>{message}</Alert>}
      {error && <Alert error>{error}</Alert>}

      {orders.map((order) => {
        const key = `order-${order.order_id}`
        const open = form?.key === key
        const refundPending = order.resolution_status === 'refund_requested'

        return (
          <article className="staff-resolution-card" key={key}>
            <div className="staff-resolution-heading">
              <div>
                <h3>Order #{order.order_id}</h3>
                <p>{resolutionReasonLabels[order.resolution_reason] || order.resolution_reason}</p>
              </div>
              <span className={refundPending ? 'staff-resolution-tag staff-resolution-tag--refund' : 'staff-resolution-tag'}>
                {refundPending ? (
                  <RotateCcw size={13} aria-hidden="true" />
                ) : (
                  <Clock size={13} aria-hidden="true" />
                )}
                <span>{refundPending ? 'Customer asked for a refund' : 'Waiting for the customer'}</span>
              </span>
            </div>

            <p className="staff-resolution-summary">
              Paid {formatMoney(order.total_amount)}
              {order.requested_pickup_at && ` · asked for pickup at ${formatTime(order.requested_pickup_at)}`}
              {!order.requested_pickup_at && ' · ASAP order'}
              {order.order_status === 'cancelled' && ' · the customer had cancelled it'}
            </p>
            {order.cancellation_reason && (
              <p className="staff-resolution-customer-reason">
                <strong>Customer reason:</strong> {order.cancellation_reason}
              </p>
            )}
            <p className="staff-resolution-small">
              {order.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}
            </p>
            {order.checkout_session_id && (
              <p className="staff-resolution-small">HitPay payment request: {order.checkout_session_id}</p>
            )}

            {canAct && !open && (
              <div className="staff-resolution-actions">
                {!refundPending && (
                  <>
                    <Button variant="secondary" onClick={() => openForm(key, 'slot')} disabled={busyKey !== ''}>
                      <Clock size={15} aria-hidden="true" />
                      <span>Choose a time</span>
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => run(key, () => resolveStaffOrder(order.order_id, { choice: 'asap' }),
                        `Order #${order.order_id} was sent to the queue as ASAP.`)}
                      disabled={busyKey !== ''}
                    >
                      <Zap size={15} aria-hidden="true" />
                      <span>{busyKey === key ? 'Saving...' : 'Send to queue (ASAP)'}</span>
                    </Button>
                  </>
                )}
                <Button variant="secondary" onClick={() => openForm(key, 'refund')} disabled={busyKey !== ''}>
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>Mark as refunded</span>
                </Button>
              </div>
            )}

            {canAct && open && form.mode === 'slot' && (
              <div className="staff-resolution-form">
                <label htmlFor={`staff-time-${order.order_id}`}>Pickup time today</label>
                <select id={`staff-time-${order.order_id}`} value={time} onChange={(event) => setTime(event.target.value)}>
                  <option value="" disabled>Choose a time</option>
                  {slots.map((slot) => (
                    <option key={slot.time} value={slot.time}>{slot.label} ({slot.remaining} left)</option>
                  ))}
                </select>
                <div className="staff-resolution-actions">
                  <Button
                    onClick={() => run(key, () => resolveStaffOrder(order.order_id, { choice: 'slot', time }),
                      `Order #${order.order_id} was sent to the queue.`)}
                    disabled={busyKey !== '' || !time}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>{busyKey === key ? 'Saving...' : 'Confirm this time'}</span>
                  </Button>
                  <Button variant="secondary" onClick={() => setForm(null)} disabled={busyKey !== ''}>
                    <X size={15} aria-hidden="true" />
                    <span>Cancel</span>
                  </Button>
                </div>
              </div>
            )}

            {canAct && open && form.mode === 'refund' && (
              <div className="staff-resolution-form" role="alertdialog" aria-label={`Confirm refund for order ${order.order_id}`}>
                <label className="staff-resolution-checkbox">
                  <input
                    type="checkbox"
                    checked={refundConfirmed}
                    onChange={(event) => setRefundConfirmed(event.target.checked)}
                  />{' '}
                  I already refunded this payment in the HitPay dashboard.
                </label>
                <div className="staff-resolution-actions">
                  <Button
                    onClick={() => run(key,
                      () => resolveStaffOrder(order.order_id, { choice: 'refunded', confirm_refund_done: true }),
                      `Order #${order.order_id} was recorded as refunded and closed.`)}
                    disabled={busyKey !== '' || !refundConfirmed}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>{busyKey === key ? 'Saving...' : 'Record refund and close order'}</span>
                  </Button>
                  <Button variant="secondary" onClick={() => setForm(null)} disabled={busyKey !== ''}>
                    <X size={15} aria-hidden="true" />
                    <span>Cancel</span>
                  </Button>
                </div>
              </div>
            )}
          </article>
        )
      })}

      {reviews.map((review) => {
        const key = `payment-${review.payment_id}`
        const open = form?.key === key

        return (
          <article className="staff-resolution-card" key={key}>
            <div className="staff-resolution-heading">
              <div>
                <h3>Payment for order #{review.order_id}</h3>
                <p>
                  {review.review_reason === 'currency_mismatch'
                    ? 'Wrong currency received'
                    : 'Wrong amount received'}
                </p>
              </div>
              <span className="staff-resolution-tag staff-resolution-tag--refund">
                <AlertTriangle size={13} aria-hidden="true" />
                <span>Manual review</span>
              </span>
            </div>
            <p className="staff-resolution-summary">
              {review.review_reason === 'currency_mismatch' ? (
                <>
                  Payment currency did not match the expected order currency (expected{' '}
                  {formatMoney(review.expected_amount)}). The order was not confirmed.
                </>
              ) : (
                <>
                  Expected {formatMoney(review.expected_amount)}
                  {review.received_amount !== null && review.received_amount !== undefined
                    ? `, HitPay reported ${formatMoney(review.received_amount)}`
                    : ', HitPay reported an amount that could not be read'}
                  . The order was not confirmed.
                </>
              )}
            </p>
            <p className="staff-resolution-small">HitPay payment request: {review.checkout_session_id}</p>

            {canAct && !open && (
              <div className="staff-resolution-actions">
                <Button variant="secondary" onClick={() => openForm(key, 'refund')} disabled={busyKey !== ''}>
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>Mark as refunded</span>
                </Button>
              </div>
            )}

            {canAct && open && (
              <div className="staff-resolution-form" role="alertdialog" aria-label={`Confirm refund for payment ${review.payment_id}`}>
                <label className="staff-resolution-checkbox">
                  <input
                    type="checkbox"
                    checked={refundConfirmed}
                    onChange={(event) => setRefundConfirmed(event.target.checked)}
                  />{' '}
                  I already refunded this payment in the HitPay dashboard.
                </label>
                <div className="staff-resolution-actions">
                  <Button
                    onClick={() => run(key, () => closePaymentReview(review.payment_id),
                      `The payment for order #${review.order_id} was recorded as refunded.`)}
                    disabled={busyKey !== '' || !refundConfirmed}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>{busyKey === key ? 'Saving...' : 'Record refund and close review'}</span>
                  </Button>
                  <Button variant="secondary" onClick={() => setForm(null)} disabled={busyKey !== ''}>
                    <X size={15} aria-hidden="true" />
                    <span>Cancel</span>
                  </Button>
                </div>
              </div>
            )}
          </article>
        )
      })}
    </section>
  )
}
