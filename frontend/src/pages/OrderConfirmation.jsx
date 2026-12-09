import { useEffect, useRef, useState } from 'react'
import { Printer } from 'lucide-react'
import Button from '../components/ui/Button'
import { Alert, Loading } from '../components/ui/Feedback'
import { getOrderDisplayStatus, formatMoney, formatOrderDate } from '../utils/orders'
import { getOrders } from '../ordersApi'
import { getPickupLabel } from '../utils/pickup'
import { needsDecision } from '../utils/resolution'
import PickupReminder from '../components/checkout/PickupReminder'
import { useLiveRefresh } from '../hooks/useOrderEvents'
import './OrderConfirmation.css'

// Payment states that have a payment to show on the receipt.
const RECEIPT_PAYMENT_STATUSES = ['paid', 'refunded', 'manual_review']

const paymentStatusLabels = {
  paid: 'Paid',
  refunded: 'Refunded',
  manual_review: 'Received, under review',
  pending: 'Awaiting payment',
  cancelled: 'Cancelled',
  failed: 'Failed',
}

function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return formatOrderDate(date)
}

export default function OrderConfirmation({ order = null, orderId, onNavigate }) {
  const [receipt, setReceipt] = useState(order)
  const [loading, setLoading] = useState(!order)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const hasReceipt = useRef(Boolean(order))

  useLiveRefresh(() => setReload((count) => count + 1), {
    filter: (event) => event.data?.order_id === orderId,
  })

  useEffect(() => {
    const controller = new AbortController()

    async function loadOrder() {
      // Live updates refresh an order already on screen without a spinner.
      if (!hasReceipt.current) setLoading(true)
      setError('')

      try {
        const savedOrder = await getOrders(orderId, controller.signal)

        if (!controller.signal.aborted) {
          hasReceipt.current = true
          setReceipt(savedOrder)
        }
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setError(requestError.message || 'Unable to load your order details.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    loadOrder()
    return () => controller.abort()
  }, [orderId, reload])

  const waiting = needsDecision(receipt)
  const queueNumber = waiting ? null : (receipt?.queue_number ?? receipt?.queueNumber ?? null)
  const hasQueueNumber = queueNumber !== null && queueNumber !== undefined
  const orderReference = receipt?.reference || `#${receipt?.order_id}`
  const statusInfo = getOrderDisplayStatus(receipt)
  const items = receipt?.items || []
  const totalAmount = receipt?.total_amount ?? receipt?.total
  const payment = receipt?.payment || null
  const paymentStatus = payment?.status || receipt?.paymentStatus || 'unpaid'
  const hasPayment = RECEIPT_PAYMENT_STATUSES.includes(paymentStatus)
  const amountPaid = payment?.receivedAmount ?? payment?.amount ?? totalAmount
  const paidOn = paymentStatus === 'paid' ? formatDateTime(payment?.updatedAt) : ''
  let displayDate = ''
  const timestamp = receipt?.createdAt || receipt?.ordered_at

  if (timestamp && !Number.isNaN(new Date(timestamp).getTime())) {
    displayDate = formatOrderDate(timestamp)
  } else if (receipt?.order_date) {
    let dateValue = receipt.order_date

    if (/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
      dateValue += 'T00:00:00+08:00'
    }

    const date = new Date(dateValue)

    if (!Number.isNaN(date.getTime())) {
      displayDate = new Intl.DateTimeFormat('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'Asia/Manila',
      }).format(date)
    }
  }

  return (
    <main className="student-page order-confirmation">
      <h1>{hasPayment ? 'Order Receipt' : 'Order Confirmation'}</h1>

      {loading && (
        <Loading>
          {receipt ? 'Updating order details...' : 'Loading your order...'}
        </Loading>
      )}

      {error && (
        <Alert error>
          <p>
            {receipt && 'Your order was placed, but we could not refresh its details. '}
            {error}
          </p>
          <Button
            variant="secondary"
            onClick={() => setReload(reload + 1)}
            disabled={loading}
          >
            Refresh details
          </Button>
        </Alert>
      )}

      {receipt && (
        <>
          {hasQueueNumber ? (
            <>
              <p role="status" className="receipt-no-print">
                Your order was placed. Keep your queue number for pickup.
              </p>
              <section className="confirmation-queue receipt-no-print" aria-label="Your queue number">
                <p>Your Queue Number</p>
                <strong>#{queueNumber}</strong>
              </section>
            </>
          ) : (
            <p role="status" className="receipt-no-print">{statusInfo.message}</p>
          )}

          {hasQueueNumber && ['pending', 'preparing', 'ready'].includes(receipt.status) && (
            <div className="receipt-no-print">
              <PickupReminder compact queueNumber={queueNumber} />
            </div>
          )}

          <section className="receipt-card" aria-labelledby="receipt-heading">
            <header className="receipt-header">
              <p className="receipt-brand">
                Que<span>u</span>
              </p>
              <h2 id="receipt-heading">
                {hasPayment ? 'Payment receipt' : 'Order summary'}
              </h2>
              {paymentStatus === 'refunded' && (
                <span className="receipt-stamp receipt-stamp--refunded">Refunded</span>
              )}
              {paymentStatus === 'manual_review' && (
                <span className="receipt-stamp receipt-stamp--review">Under review</span>
              )}
            </header>

            <dl className="receipt-details">
              <div>
                <dt>Order reference</dt>
                <dd>{orderReference}</dd>
              </div>
              {hasQueueNumber && (
                <div>
                  <dt>Queue number</dt>
                  <dd>#{queueNumber}</dd>
                </div>
              )}
              {displayDate && (
                <div>
                  <dt>Order date</dt>
                  <dd>{displayDate}</dd>
                </div>
              )}
              <div>
                <dt>Pickup</dt>
                <dd>
                  {waiting
                    ? 'Waiting for your decision'
                    : getPickupLabel(receipt.pickupType, receipt.scheduledPickupAt)}
                </dd>
              </div>
              <div>
                <dt>Order status</dt>
                <dd>{statusInfo.label}</dd>
              </div>
            </dl>

            <table className="receipt-items">
              <caption className="receipt-sr">Ordered items</caption>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Qty</th>
                  <th scope="col">Price</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.length > 0 ? (
                  items.map((item) => (
                    <tr key={item.id || item.menu_item_id}>
                      <td>{item.name}</td>
                      <td>{item.quantity}</td>
                      <td>{Number.isFinite(item.price) ? formatMoney(item.price) : '—'}</td>
                      <td>{Number.isFinite(item.subtotal) ? formatMoney(item.subtotal) : '—'}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4}>No item details available.</td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={3}>Total</th>
                  <td>{formatMoney(totalAmount)}</td>
                </tr>
              </tfoot>
            </table>

            <dl className="receipt-details receipt-payment">
              <div>
                <dt>Payment status</dt>
                <dd>{paymentStatusLabels[paymentStatus] || 'Not paid'}</dd>
              </div>
              {hasPayment && (
                <>
                  <div>
                    <dt>{paymentStatus === 'manual_review' ? 'Amount received' : 'Amount paid'}</dt>
                    <dd>{formatMoney(amountPaid)}</dd>
                  </div>
                  <div>
                    <dt>Paid through</dt>
                    <dd>HitPay</dd>
                  </div>
                  {paidOn && (
                    <div>
                      <dt>Paid on</dt>
                      <dd>{paidOn}</dd>
                    </div>
                  )}
                  {payment?.referenceNumber && (
                    <div>
                      <dt>Payment reference</dt>
                      <dd className="receipt-code">{payment.referenceNumber}</dd>
                    </div>
                  )}
                  {payment?.paymentRequestId && (
                    <div>
                      <dt>HitPay payment ID</dt>
                      <dd className="receipt-code">{payment.paymentRequestId}</dd>
                    </div>
                  )}
                </>
              )}
            </dl>

            {hasPayment && (
              <p className="receipt-note">
                Keep this receipt as proof of payment. Show your queue number at the counter
                to pick up your order.
              </p>
            )}
          </section>
        </>
      )}

      <div className="confirmation-actions receipt-no-print">
        {receipt && hasPayment && (
          <Button onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Print / Save as PDF
          </Button>
        )}
        <Button variant={receipt && hasPayment ? 'secondary' : 'primary'} onClick={() => onNavigate('menu')}>
          Back to Menu
        </Button>
        <Button variant="secondary" onClick={() => onNavigate('orders')}>
          View Order History
        </Button>
      </div>
    </main>
  )
}
