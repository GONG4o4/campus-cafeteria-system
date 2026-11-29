import OrderCard from '../components/orders/OrderCard'
import OrderFilters from '../components/orders/OrderFilters'
import { useOrderHistory } from '../hooks/useOrderHistory'
import Button from '../components/ui/Button'
import { Alert, Loading } from '../components/ui/Feedback'
import './OrderHistory.css'
import { useEffect, useState } from 'react'
import { cancelOrder } from '../ordersApi'
import { getMyRatings, removeFoodRating, saveFoodRating } from '../requestApi'
import { indexMyRatings, ratingKey } from '../utils/ratings'

export default function OrderHistory() {
  const {
    activeFilter,
    setActiveFilter,
    visibleOrders,
    filters,
    loading,
    error,
    lastUpdated,
    refreshOrders,
    loadDetails,
    detailStates,
  } = useOrderHistory()
const [cancellingId, setCancellingId] = useState(null)
const [cancelError, setCancelError] = useState('')
  // The customer's own food ratings, keyed by order and menu item (issue #95).
  const [ratings, setRatings] = useState({})
  const [ratingsError, setRatingsError] = useState('')

  useEffect(() => {
    // Ratings load with the page and again whenever the orders are refreshed.
    if (!lastUpdated) return

    let active = true

    async function loadRatings() {
      try {
        const data = await getMyRatings()
        if (active) {
          setRatings(indexMyRatings(data))
          setRatingsError('')
        }
      } catch (requestError) {
        if (active) {
          setRatingsError(requestError.message || 'Unable to load your ratings.')
        }
      }
    }

    loadRatings()
    return () => {
      active = false
    }
  }, [lastUpdated])

  async function handleSaveRating(orderId, menuItemId, stars) {
    const data = await saveFoodRating(orderId, menuItemId, stars)
    setRatings((current) => ({
      ...current,
      [ratingKey(orderId, menuItemId)]: {
        rating: data.rating.rating,
        edited: data.rating.edited === true,
      },
    }))
  }

  async function handleRemoveRating(orderId, menuItemId) {
    await removeFoodRating(orderId, menuItemId)
    setRatings((current) => {
      const next = { ...current }
      delete next[ratingKey(orderId, menuItemId)]
      return next
    })
  }

async function handleCancel(order) {
  if (!window.confirm(`Are you sure you want to cancel ${order.reference}?`)) {
    return
  }

  setCancellingId(order.id)
  setCancelError('')

  try {
    await cancelOrder(order.id)
    await refreshOrders()
  } catch (error) {
    setCancelError(error.message)
    await refreshOrders()
  } finally {
    setCancellingId(null)
  }
}

  const selectedFilter = filters.find((filter) => filter.id === activeFilter)
  let updatedTime = ''

  if (lastUpdated) {
    updatedTime = lastUpdated.toLocaleTimeString('en-PH', {
      timeZone: 'Asia/Manila',
    })
  }

  return (
    <main className="order-history" id="order-history">
      {cancelError && (
        <Alert error>{cancelError}</Alert>)
      }
      <div className="page-intro">
        <div>
          <h1>Order history</h1>
          <p>View your orders and pickup status.</p>
        </div>
        <Button variant="secondary" onClick={refreshOrders} disabled={loading}>
          {loading ? 'Refreshing...' : 'Refresh orders'}
        </Button>
      </div>
      {error && (
        <Alert error>
          {error} Use Refresh orders to retry.
        </Alert>
      )}

      {loading && <Loading>Loading your orders...</Loading>}
      {lastUpdated && (
        <p className="orders-updated">
          Last updated: {updatedTime}. Refresh to check the latest status.
        </p>
      )}

      {!loading && !error && (
        <>
          <OrderFilters
            filters={filters}
            activeFilter={activeFilter}
            onFilterChange={setActiveFilter}
          />
          <div className="orders-list-heading">
            <h2>{selectedFilter.label}</h2>
            <p role="status" aria-live="polite">
              {visibleOrders.length}{' '}
              {visibleOrders.length === 1 ? 'order' : 'orders'}
            </p>
          </div>
          {visibleOrders.length > 0 ? (
            <div className="orders-list">
              {visibleOrders.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  onLoadDetails={() => loadDetails(order.id)}
                  detailState={detailStates[order.id]}
                  onCancel={() => handleCancel(order)}
                  onResolved={refreshOrders}
                  cancelling={cancellingId === order.id}
                  ratings={ratings}
                  ratingsError={ratingsError}
                  onSaveRating={handleSaveRating}
                  onRemoveRating={handleRemoveRating}
                />
              ))}
            </div>
          ) : (
            <div className="orders-empty">
              <h2>
                No {activeFilter === 'all' ? '' : `${activeFilter} `}orders yet
              </h2>
              <p>
                {activeFilter === 'all'
                  ? 'Your orders will appear here once you place one.'
                  : 'Orders with this status will appear here.'}
              </p>
              {activeFilter !== 'all' && (
                <Button
                  variant="secondary"
                  onClick={() => setActiveFilter('all')}
                >
                  See all orders
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </main>
  )
}
