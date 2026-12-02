import { Check, ChevronDown } from 'lucide-react'
import Button from '../ui/Button'
import {
  formatMoney,
  formatOrderDate,
  orderStatuses,
} from '../../utils/orders'
import { getPickupLabel } from '../../utils/pickup'
import { needsDecision } from '../../utils/resolution'
import PickupResolution from './PickupResolution'
import OrderRatings from './OrderRatings'
import OrderIssues from './OrderIssues'

const steps = ['Pending', 'Preparing', 'Ready', 'Picked up']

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
}) {
  const waiting = needsDecision(order)
  const status = waiting ? orderStatuses.needs_decision : orderStatuses[order.status]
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
      className={`order-card order-card--${waiting ? 'pending' : order.status}`}
      aria-labelledby={`title-${order.id}`}
    >
      <div className="order-card-heading">
        <div>
          <h2 id={`title-${order.id}`}>{order.reference}</h2>
          <time dateTime={order.createdAt}>
            {formatOrderDate(order.createdAt)}
          </time>
        </div>
        <span className={`order-status order-status--${waiting ? 'pending' : order.status}`}>
          {status.label}
        </span>
      </div>
      <div className="order-card-overview">
        <div className="queue-number">
          <span>Queue no.</span>
          <strong>{order.queueNumber ?? '—'}</strong>
        </div>
        <div className="order-summary">
          <p>{order.items.map((item) => item.name).join(', ')}</p>
          <span className={order.pickupType === 'scheduled' ? 'pickup-tag pickup-tag--scheduled' : 'pickup-tag'}>
            Pickup: {waiting ? 'waiting for your decision' : getPickupLabel(order.pickupType, order.scheduledPickupAt)}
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
              {order.status !== 'cancelled' && !waiting && (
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
      {waiting && <PickupResolution order={order} onResolved={onResolved} />}
      {order.status === 'picked_up' && onSaveRating && (
        <OrderRatings
          order={order}
          ratings={ratings}
          ratingsError={ratingsError}
          onSave={onSaveRating}
          onRemove={onRemoveRating}
        />
      )}
      {order.status === 'picked_up' && onIssuesChanged && (
        <OrderIssues
          order={order}
          deadline={issueDeadline}
          issues={issues}
          windowMinutes={issueWindowMinutes}
          onChanged={onIssuesChanged}
        />
      )}
      {order.status === 'pending' && !waiting && (
  <div className="order-cancel-actions">
    <Button
      variant="secondary"
      onClick={onCancel}
      disabled={cancelling}
    >
      {cancelling ? 'Cancelling...' : 'Cancel order'}
    </Button>
  </div>
)}
    </article>
  )
}
