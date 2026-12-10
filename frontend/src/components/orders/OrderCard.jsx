import { Check, ChevronDown, ReceiptText } from 'lucide-react'
import Button from '../ui/Button'
import {
  formatMoney,
  formatOrderDate,
  getOrderDisplayStatus,
} from '../../utils/orders'
import { getPickupLabel } from '../../utils/pickup'
import { needsDecision } from '../../utils/resolution'
import PickupResolution from './PickupResolution'
import OrderRatings from './OrderRatings'
import OrderIssues from './OrderIssues'

const steps = ['Pending', 'Preparing', 'Ready', 'Picked up']

// Orders with a payment to show on a receipt.
const RECEIPT_PAYMENT_STATUSES = ['paid', 'refunded', 'manual_review']

export default function OrderCard({
  order,
  onLoadDetails,
  detailState = {},
  onCancel,
  onResolved,
  cancelling = false,
  ratings = {},
  ratingsError = '',
  onSaveRating,
  onRemoveRating,
  issueDeadline,
  issues = [],
  issueWindowMinutes = 30,
  onIssuesChanged,
  onViewReceipt,
  onPay,
  paying = false,
}) {
  const waiting = needsDecision(order)
  const status = getOrderDisplayStatus(order)
  const awaitingPayment = order.status === 'pending' && !waiting && order.paymentStatus !== 'paid' && order.paymentStatus !== 'manual_review'
  const itemCount = order.items.reduce(
    (count, item) => count + item.quantity,
    0,
  )

  function handleDetailsToggle(event) {
    if (event.currentTarget.open) {
      onLoadDetails()
    }
  }

  return (
    <article
      className={`order-card order-card--${status.badgeKey}`}
      aria-labelledby={`title-${order.id}`}
    >
      <div className="order-card-heading">
        <div>
          <h2 id={`title-${order.id}`}>{order.reference}</h2>
          <time dateTime={order.createdAt}>
            {formatOrderDate(order.createdAt)}
          </time>
        </div>
        <span className={`order-status order-status--${status.badgeKey}`}>
          {status.label}
        </span>
      </div>
      <div className="order-card-overview">
        <div className="queue-number">
          <span>Queue no.</span>
          <strong>{waiting ? '—' : (order.queueNumber ?? '—')}</strong>
        </div>
        <div className="order-summary">
          <p>{order.items.map((item) => item.name).join(', ')}</p>
          <span className={order.pickupType === 'scheduled' ? 'pickup-tag pickup-tag--scheduled' : 'pickup-tag'}>
            Pickup: {waiting
              ? 'waiting for your decision'
              : awaitingPayment
                ? `${getPickupLabel(order.pickupType, order.scheduledPickupAt)} (after payment)`
                : getPickupLabel(order.pickupType, order.scheduledPickupAt)}
          </span>
          <span>
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </span>
        </div>
        <div className="order-total">
          <span>Total amount</span>
          <strong>{formatMoney(order.total)}</strong>
        </div>
      </div>
      <details className="order-details" onToggle={handleDetailsToggle}>
        <summary>
          View order details{' '}
          <span aria-hidden="true" className="details-chevron">
            <ChevronDown size={16} strokeWidth={2} />
          </span>
        </summary>
        <div className="order-details-content">
          {detailState.loading && (
            <p role="status">Loading order details...</p>
          )}

          {!detailState.loading && detailState.error && (
            <div className="orders-error" role="alert">
              <p>{detailState.error}</p>
              <button className="orders-refresh" onClick={onLoadDetails}>
                Try again
              </button>
            </div>
          )}

          {!detailState.loading && !detailState.error && (
            <>
              <p className="tracking-message">{status.message}</p>
              {status.showKitchenSteps && (
                <ol className="order-progress" aria-label="Order progress">
                  {steps.map((step, index) => {
                    let stepDescription = ', upcoming'

                    if (index < status.step) {
                      stepDescription = ', complete'
                    } else if (index === status.step) {
                      stepDescription = ', current step'
                    }

                    return (
                      <li
                        key={step}
                        className={index <= status.step ? 'step-reached' : ''}
                        aria-current={index === status.step ? 'step' : undefined}
                      >
                        <span aria-hidden="true">
                          {index < status.step ? <Check size={12} strokeWidth={2.5} /> : index + 1}
                        </span>
                        {step}
                        <span className="sr-only">
                          {stepDescription}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              )}
              <ul className="order-items" aria-label="Ordered items">
                {order.items.map((item) => (
                  <li key={item.id}>
                    <span>
                      <span className="item-quantity">{item.quantity}×</span>{' '}
                      {item.name}
                    </span>
                    <span className="order-item-leader" aria-hidden="true" />
                    <strong>{formatMoney(item.subtotal)}</strong>
                  </li>
                ))}
              </ul>
              <div className="details-total">
                <span>Total</span>
                <strong>{formatMoney(order.total)}</strong>
              </div>
            </>
          )}
        </div>
      </details>
      {onViewReceipt && RECEIPT_PAYMENT_STATUSES.includes(order.paymentStatus) && (
        <div className="order-receipt-actions">
          <Button variant="secondary" onClick={onViewReceipt}>
            <ReceiptText size={15} strokeWidth={2} aria-hidden="true" />
            View receipt
          </Button>
        </div>
      )}
      {waiting && <PickupResolution order={order} onResolved={onResolved} />}
      {order.status === 'picked_up' && (onSaveRating || onIssuesChanged) && (
        <div className="order-post-pickup-sections">
          {onSaveRating && (
            <details className="order-details order-details--compact">
              <summary>
                <span>Rate your meals</span>
                <span aria-hidden="true" className="details-chevron">
                  <ChevronDown size={16} strokeWidth={2} />
                </span>
              </summary>
              <OrderRatings
                order={order}
                ratings={ratings}
                ratingsError={ratingsError}
                onSave={onSaveRating}
                onRemove={onRemoveRating}
              />
            </details>
          )}
          {onIssuesChanged && (
            <details
              className="order-details order-details--compact"
              open={issues.some((item) => item.status === 'awaiting_customer') || undefined}
            >
              <summary>
                <span>
                  Order issues
                  {issues.length > 0 && (
                    <span
                      className={`order-issue-summary-pill${
                        issues.some((item) => item.status === 'awaiting_customer') ? ' is-action' : ''
                      }`}
                    >
                      {issues.some((item) => item.status === 'awaiting_customer')
                        ? 'Action needed'
                        : issues.length}
                    </span>
                  )}
                </span>
                <span aria-hidden="true" className="details-chevron">
                  <ChevronDown size={16} strokeWidth={2} />
                </span>
              </summary>
              <OrderIssues
                order={order}
                deadline={issueDeadline}
                issues={issues}
                windowMinutes={issueWindowMinutes}
                onChanged={onIssuesChanged}
              />
            </details>
          )}
        </div>
      )}
      {order.status === 'pending' && !waiting && order.paymentStatus !== 'manual_review' && (
  <div className="order-cancel-actions">
    {awaitingPayment && order.paymentStatus === 'pending' && onPay && (
      <Button
        onClick={onPay}
        disabled={paying || cancelling}
      >
        {paying ? 'Opening payment...' : 'Pay now'}
      </Button>
    )}
    <Button
      variant="secondary"
      onClick={onCancel}
      disabled={cancelling || paying}
    >
      {order.paymentStatus === 'paid'
        ? (cancelling ? 'Submitting...' : 'Request cancellation')
        : (cancelling ? 'Cancelling...' : 'Cancel order')}
    </Button>
  </div>
)}
    </article>
  )
}
