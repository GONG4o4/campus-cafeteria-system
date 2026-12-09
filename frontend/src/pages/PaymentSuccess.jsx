import { useEffect, useState, useRef } from 'react'
import { CheckCircle2, Clock } from 'lucide-react'
import Button from '../components/ui/Button'
import { Alert, Loading } from '../components/ui/Feedback'
import { checkPaymentReturn, getOrders, verifyPayment } from '../ordersApi'
import { formatMoney, isCancelledRedirectStatus } from '../utils/orders'
import PickupReminder from '../components/checkout/PickupReminder'
import { getPickupLabel } from '../utils/pickup'
import { needsDecision } from '../utils/resolution'
import PickupResolution from '../components/orders/PickupResolution'
import PaymentCancelled from './PaymentCancelled'

import './OrderConfirmation.css'
export default function PaymentSuccess({ onNavigate, onPaymentReceived, onViewReceipt }) {
  const queryParams = new URLSearchParams(window.location.search)
  const orderId = queryParams.get('order_id')
  const sig = queryParams.get('sig')
  const redirectCancelled = isCancelledRedirectStatus(queryParams.get('status'))

  const [status, setStatus] = useState(() => {
    if (redirectCancelled) return 'cancelled'
    return orderId ? 'checking' : 'error'
  })
  const [order, setOrder] = useState(null)
  const [errorMsg, setErrorMsg] = useState(() => (orderId ? '' : 'No order ID was provided.'))
  const isMounted = useRef(true)

  useEffect(() => {
    isMounted.current = true

    if (!orderId || redirectCancelled) {
      return
    }

    // Logged in: use the normal order endpoints. Not logged in (for example the
    // phone that scanned HitPay's QR code) or the order belongs to another
    // account: fall back to the signed return link.
    async function loadPaymentStatus() {
      if (localStorage.getItem('token')) {
        try {
          try {
            await verifyPayment(orderId)
          } catch (verifyError) {
            console.error(verifyError)
          }

          return await getOrders(orderId)
        } catch (error) {
          if (!sig) throw error
        }
      }

      if (!sig) {
        throw new Error('Please log in to see this order.')
      }

      return checkPaymentReturn(orderId, sig)
    }

    let attempts = 0
    const maxAttempts = 15
    let timeoutId

    async function checkPayment() {
      if (!isMounted.current) return

      try {
        const data = await loadPaymentStatus()

        if (!isMounted.current) return

        if (data.paymentStatus === 'paid') {
          setOrder(data)
          setStatus('paid')
          return
        }

        if (data.paymentStatus === 'manual_review') {
          setOrder(data)
          setStatus('review')
          return
        }

        attempts += 1
        if (attempts >= maxAttempts) {
          setOrder(data)
          setStatus('timeout')
          return
        }

        timeoutId = setTimeout(checkPayment, 2000)
      } catch (error) {
        if (isMounted.current) {
          setStatus('error')
          setErrorMsg(error.message || 'Unable to verify payment status.')
        }
      }
    }

    checkPayment()

    return () => {
      isMounted.current = false
      clearTimeout(timeoutId)
    }
  }, [orderId, sig, redirectCancelled])

  const paymentReceived = status === 'paid' || status === 'review'
  const cartCleared = useRef(false)

  useEffect(() => {
    if (paymentReceived && onPaymentReceived && !cartCleared.current) {
      cartCleared.current = true
      onPaymentReceived()
    }
  }, [paymentReceived, onPaymentReceived])

  async function reloadOrder() {
    try {
      setOrder(await getOrders(orderId))
    } catch (error) {
      setErrorMsg(error.message || 'Unable to reload your order.')
      setStatus('error')
    }
  }

  if (status === 'cancelled') {
    return <PaymentCancelled onNavigate={onNavigate} />
  }

  // Receipts need a login; a guest (for example the phone that scanned the QR
  // code) sees them in Order History on the device they ordered from.
  const receiptButton = order && !order.guest && onViewReceipt ? (
    <Button variant="secondary" onClick={() => onViewReceipt(order.id ?? orderId)}>
      View Receipt
    </Button>
  ) : null

  return (
    <main className="student-page payment-status-page">
      {status === 'checking' && (
        <div className="payment-status-card">
          <span className="payment-status-icon" aria-hidden="true">
            <Clock size={22} strokeWidth={2} />
          </span>
          <Loading>Confirming your payment...</Loading>
          <p className="payment-status-lead">Please wait while we verify this with HitPay.</p>
        </div>
      )}

      {status === 'error' && (
        <div className="payment-status-card">
          <Alert error>{errorMsg}</Alert>
          <div className="payment-status-actions">
            <Button onClick={() => onNavigate('orders')}>Check Order History</Button>
            <Button variant="secondary" onClick={() => onNavigate('menu')}>Back to Menu</Button>
          </div>
        </div>
      )}

      {status === 'review' && (
        <div className="payment-status-card">
          <h1>Payment Received</h1>
          <p className="payment-status-lead">
            We received a payment for this order, but the amount did not match the order total, so
            your order has not been confirmed yet. The cafeteria staff will check it and handle the
            payment. Please keep your payment receipt.
          </p>
          <div className="payment-status-actions">
            <Button onClick={() => onNavigate('orders')}>Check Order History</Button>
            {receiptButton}
            <Button variant="secondary" onClick={() => onNavigate('menu')}>Back to Menu</Button>
          </div>
        </div>
      )}

      {status === 'timeout' && (
        <div className="payment-status-card">
          <h1>Payment Processing</h1>
          <p className="payment-status-lead">
            Your payment is taking a bit longer than usual to confirm. If you completed the payment,
            it will appear in your order history shortly.
          </p>
          <div className="payment-status-actions">
            <Button onClick={() => onNavigate('orders')}>Check Order History</Button>
            <Button variant="secondary" onClick={() => onNavigate('menu')}>Back to Menu</Button>
          </div>
        </div>
      )}

      {status === 'paid' && order && needsDecision(order) && (
        <div className="payment-status-card">
          <h1 className="payment-status-title--success">Payment Received</h1>
          <p className="payment-status-meta">
            Total Paid: <strong>{formatMoney(order.total)}</strong>
          </p>

          {order.guest ? (
            <p className="payment-status-lead">
              This order needs a pickup decision. Log in on this device, or open Order History on
              the device you ordered from, to choose another time or request a refund.
            </p>
          ) : (
            <PickupResolution order={order} onResolved={reloadOrder} />
          )}

          <div className="payment-status-actions">
            <Button onClick={() => onNavigate('orders')}>{order.guest ? 'Log In to View Order' : 'View Order'}</Button>
            {receiptButton}
            <Button variant="secondary" onClick={() => onNavigate('menu')}>Back to Menu</Button>
          </div>
        </div>
      )}

      {status === 'paid' && order && !needsDecision(order) && (
        <div className="payment-status-card">
          <span className="payment-status-icon payment-status-icon--success" aria-hidden="true">
            <CheckCircle2 size={24} strokeWidth={2} />
          </span>
          <h1 className="payment-status-title--success">Payment Successful!</h1>
          <p className="payment-status-lead">
            Your order has been confirmed and sent to the kitchen.
          </p>

          <div className="payment-ticket">
            <h2>Your Queue Number</h2>
            <strong>{order.queueNumber}</strong>
          </div>

          <p className="payment-status-meta">
            Total Paid: <strong>{formatMoney(order.total)}</strong>
          </p>
          <p className="payment-status-meta">
            Pickup: <strong>{getPickupLabel(order.pickupType, order.scheduledPickupAt)}</strong>
          </p>

          <PickupReminder compact queueNumber={order.queueNumber} />

          {order.guest && (
            <p className="payment-status-meta">
              You can close this page. Your order also shows in Order History on the device you
              ordered from.
            </p>
          )}

          <div className="payment-status-actions">
            <Button onClick={() => onNavigate('orders')}>{order.guest ? 'Log In to View Order' : 'View Order'}</Button>
            {receiptButton}
            <Button variant="secondary" onClick={() => onNavigate('menu')}>Back to Menu</Button>
          </div>
        </div>
      )}
    </main>
  )
}
