import { API_ORIGIN } from '../apiConfig'
import { useEffect, useRef, useState } from 'react'
import Button from '../components/ui/Button'
import { Alert } from '../components/ui/Feedback'
import { formatMoney } from '../utils/orders'
import { getSubtotal, reconcileCartWithMenu } from '../utils/cart'
import { createCheckoutSession } from '../checkoutApi'
import { getNoShowPolicy } from '../noShowPolicyApi'
import { canPlaceOrder } from '../utils/noShowPolicy'
import NoShowNotice from '../components/checkout/NoShowNotice'
import PickupReminder from '../components/checkout/PickupReminder'
import PickupChoice from '../components/checkout/PickupChoice'

function EmptyCheckoutIllustration() {
  return (
    <svg
      className="customer-empty-svg"
      width="64"
      height="64"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <rect x="14" y="18" width="36" height="28" rx="4" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M14 28h36M24 38h16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="3 3"
        strokeLinecap="round"
      />
    </svg>
  )
}

export default function Checkout({
  cart,
  checkoutItems,
  total,
  onNavigate,
  onSyncMenu,
  onOrderCreated,
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [priceNotice, setPriceNotice] = useState('')
  const [unavailableItems, setUnavailableItems] = useState([])
  const [orderStatusUnknown, setOrderStatusUnknown] = useState(false)
  const submitting = useRef(false)
  const latestCart = useRef(cart)
  const [acknowledged, setAcknowledged] = useState(false)
  const [policy, setPolicy] = useState(null)
  const [policyLoading, setPolicyLoading] = useState(true)
  const [pickup, setPickup] = useState({ type: 'asap' })

  useEffect(() => {
    latestCart.current = cart
  })

  useEffect(() => {
    const controller = new AbortController()

    fetch(`${API_ORIGIN}/api/menu`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((menuItems) => {
        if (!Array.isArray(menuItems) || controller.signal.aborted) return

        const { priceChangedNames, unavailableNames } = reconcileCartWithMenu(
          latestCart.current,
          menuItems,
        )

        setUnavailableItems(unavailableNames)
        if (priceChangedNames.length > 0) {
          setPriceNotice(
            `Menu prices were updated (${priceChangedNames.join(', ')}). Please review your updated total below.`,
          )
        }
        onSyncMenu?.(menuItems)
      })
      .catch(() => {})

    return () => controller.abort()
  }, [onSyncMenu])

  useEffect(() => {
    const controller = new AbortController()

    getNoShowPolicy(controller.signal)
      .then((data) => setPolicy(data))
      .catch(() => {
        if (!controller.signal.aborted) {
          setPolicy(null)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setPolicyLoading(false)
        }
      })

    return () => controller.abort()
  }, [])

  const pickupReady = pickup.type === 'asap' || Boolean(pickup.time)

  const orderAllowed = pickupReady && unavailableItems.length === 0 && canPlaceOrder({
    acknowledged,
    loading,
    orderStatusUnknown,
    itemCount: checkoutItems.length,
  })

  async function handlePlaceOrder() {
    if (submitting.current || !orderAllowed) {
      return
    }

    submitting.current = true
    setLoading(true)
    setError('')

    try {
      const result = await createCheckoutSession(checkoutItems, acknowledged, pickup, total)
      onOrderCreated?.(result.order_id)
      window.location.href = result.checkout_url
    } catch (requestError) {
      setError(requestError.message || 'Unable to place your order.')
      setOrderStatusUnknown(Boolean(requestError.orderStatusUnknown))
      submitting.current = false
      setLoading(false)
    }
  }

  return (
    <main className="student-page">
      <div className="page-intro">
        <div>
            <h1>Checkout</h1>
            <p>Check your meals, then continue to payment.</p>
        </div>
      </div>

      {checkoutItems.length === 0 ? (
        <div className="student-empty">
          <EmptyCheckoutIllustration />
          <h2>Your cart is empty</h2>
          <p>Select meals before continuing to checkout.</p>
          <Button onClick={() => onNavigate('menu')}>
            Browse menu
          </Button>
        </div>
      ) : (
        <>
          <div className="checkout-ticket">
            <ul className="checkout-list" aria-label="Checkout items">
              {checkoutItems.map((selection) => {
                const item = cart.find((meal) => {
                  return meal.menu_item_id === selection.menu_item_id
                })

                if (!item) {
                  return null
                }

                return (
                  <li key={selection.menu_item_id}>
                    <span className="checkout-item-name">{selection.quantity} × {item.name}</span>
                    <span className="checkout-item-leader" aria-hidden="true" />
                    <strong>{formatMoney(getSubtotal(item))}</strong>
                  </li>
                )
              })}
            </ul>
            <div className="cart-summary">
              <div>
                <span>Estimated total</span>
                <strong>{formatMoney(total)}</strong>
              </div>
            </div>
          </div>

          {priceNotice && <Alert>{priceNotice}</Alert>}

          {unavailableItems.length > 0 && (
            <Alert error>
              {unavailableItems.join(', ')}{' '}
              {unavailableItems.length === 1 ? 'is' : 'are'} no longer available. Remove{' '}
              {unavailableItems.length === 1 ? 'it' : 'them'} in your cart to continue.
            </Alert>
          )}

          {error && <Alert error>{error}</Alert>}

          <p className="checkout-note">
            You will be redirected to HitPay to pay securely by <strong>Card</strong> (on any laptop
            or phone) or <strong>QR / e-wallet</strong>. Your final total and queue number will be
            confirmed once payment is verified — if you close the page early, you can finish later
            from <strong>My orders → Pay now</strong>.
          </p>

          <PickupChoice pickup={pickup} onChange={setPickup} disabled={loading} />

          <PickupReminder />

          <NoShowNotice
            policy={policy}
            loading={policyLoading}
            acknowledged={acknowledged}
            onAcknowledge={setAcknowledged}
            disabled={loading}
          />

          <div className="checkout-actions">
            <Button
              onClick={handlePlaceOrder}
              disabled={!orderAllowed}
            >
              {loading ? 'Redirecting to payment...' : 'Continue to payment'}
            </Button>
            <Button
              variant="secondary"
              onClick={() => onNavigate('cart')}
              disabled={loading}
            >
              Back to cart
            </Button>
            {orderStatusUnknown && (
              <Button variant="secondary" onClick={() => onNavigate('orders')}>
                Check order history
              </Button>
            )}
          </div>
        </>
      )}
    </main>
  )
}
