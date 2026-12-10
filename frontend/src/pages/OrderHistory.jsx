import OrderCard from '../components/orders/OrderCard'
import OrderFilters from '../components/orders/OrderFilters'
import { useOrderHistory } from '../hooks/useOrderHistory'
import Button from '../components/ui/Button'
import ConfirmModal from '../components/ui/ConfirmModal'
import { Alert, Loading } from '../components/ui/Feedback'
import Pagination from '../components/ui/Pagination'
import './OrderHistory.css'
import { useEffect, useRef, useState } from 'react'
import { cancelOrder, resumePayment } from '../ordersApi'
import { getIssueDeadlines, getMyIssues, getMyRatings, removeFoodRating, saveFoodRating } from '../requestApi'
import { indexMyRatings, ratingKey } from '../utils/ratings'
import { groupIssuesByOrder } from '../utils/orderIssues'
import { clearOrderFocus, onOrderFocusRequest, peekOrderFocus } from '../utils/orderFocus'
function EmptyOrdersIllustration() {
  return (
    <svg
      className="customer-empty-svg"
      width="64"
      height="64"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <path d="M18 14h28v36H18z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path
        d="M24 24h16M24 32h16M24 40h10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

const ORDERS_PAGE_SIZE = 6
const CANCEL_REASON_OPTIONS = [
  'Ordered by mistake',
  'Changed my mind',
  'Schedule changed / cannot pick up',
  'Wrong item or quantity',
  'Wait time is too long',
  'Other',
]

function formatCancelReason(selected, note) {
  const parts = [...selected]
  const trimmed = note.trim()
  if (trimmed) {
    parts.push(trimmed)
  }
  return parts.join(' — ')
}

export default function OrderHistory({ onViewReceipt }) {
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
  const [payingId, setPayingId] = useState(null)

  // Back from HitPay may restore this page from the browser cache with
  // "Opening payment..." still showing: unlock it and refresh the orders.
  useEffect(() => {
    function handlePageShow(event) {
      if (!event.persisted) return
      setPayingId(null)
      refreshOrders({ silent: true })
    }

    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [refreshOrders])
  const [cancelError, setCancelError] = useState('')
  const [pendingCancelOrder, setPendingCancelOrder] = useState(null)
  const [cancelStep, setCancelStep] = useState('reason')
  const [cancelReasons, setCancelReasons] = useState([])
  const [cancelNote, setCancelNote] = useState('')
  const [ratings, setRatings] = useState({})
  const [ratingsError, setRatingsError] = useState('')
  const [focusOrderId, setFocusOrderId] = useState(() => peekOrderFocus())
  const [page, setPage] = useState(1)
  const listHeadingRef = useRef(null)

  const totalOrderPages = Math.max(1, Math.ceil(visibleOrders.length / ORDERS_PAGE_SIZE))
  const safePage = Math.min(page, totalOrderPages)
  const pagedOrders = visibleOrders.slice(
    (safePage - 1) * ORDERS_PAGE_SIZE,
    safePage * ORDERS_PAGE_SIZE,
  )

  function handleFilterChange(nextFilter) {
    setActiveFilter(nextFilter)
    setPage(1)
  }

  // A notification was clicked while this page is already open.
  useEffect(() => onOrderFocusRequest((orderId) => setFocusOrderId(orderId)), [])

  // Scroll to the order a notification points at and highlight it.
  useEffect(() => {
    if (!focusOrderId || loading || !lastUpdated) return

    const orderIndex = visibleOrders.findIndex((order) => order.id === focusOrderId)
    const shown = orderIndex !== -1

    const frame = requestAnimationFrame(() => {
      // Hidden by the current filter: show all orders, then try again.
      if (!shown && activeFilter !== 'all') {
        setActiveFilter('all')
        setPage(1)
        return
      }

      if (shown) {
        const targetPage = Math.floor(orderIndex / ORDERS_PAGE_SIZE) + 1
        if (safePage !== targetPage) {
          setPage(targetPage)
          return
        }
      }

      const card = shown
        ? document.getElementById(`title-${focusOrderId}`)?.closest('.order-card')
        : null
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' })
        card.classList.remove('order-card--focused')
        void card.offsetWidth
        card.classList.add('order-card--focused')
        setTimeout(() => card.classList.remove('order-card--focused'), 2600)
      }
      clearOrderFocus(focusOrderId)
      setFocusOrderId(null)
    })

    return () => cancelAnimationFrame(frame)
  }, [focusOrderId, loading, lastUpdated, visibleOrders, activeFilter, setActiveFilter, safePage])

  useEffect(() => {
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

  const [issuesByOrder, setIssuesByOrder] = useState({})
  const [issueDeadlines, setIssueDeadlines] = useState({ minutes: 30, byOrder: {} })
  const [issuesError, setIssuesError] = useState('')
  const [issuesKey, setIssuesKey] = useState(0)

  useEffect(() => {
    if (!lastUpdated) return

    let active = true

    async function loadIssues() {
      try {
        const [mine, deadlines] = await Promise.all([getMyIssues(), getIssueDeadlines()])
        if (!active) return

        const byOrder = {}
        for (const row of deadlines.orders || []) byOrder[row.order_id] = row

        setIssuesByOrder(groupIssuesByOrder(mine.issues || []))
        setIssueDeadlines({ minutes: deadlines.report_window_minutes, byOrder })
        setIssuesError('')
      } catch (requestError) {
        if (active) setIssuesError(requestError.message || 'Unable to load your reports.')
      }
    }

    loadIssues()
    return () => {
      active = false
    }
  }, [lastUpdated, issuesKey])

  async function handleSaveRating(orderId, menuItemId, stars, comment = '') {
    const data = await saveFoodRating(orderId, menuItemId, stars, comment)
    setRatings((current) => ({
      ...current,
      [ratingKey(orderId, menuItemId)]: {
        rating: data.rating.rating,
        comment: data.rating.comment || '',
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

  // Back to the same HitPay page for an order whose payment was left unfinished.
  async function handlePay(order) {
    if (payingId) return

    setPayingId(order.id)
    setCancelError('')

    try {
      const result = await resumePayment(order.id)

      if (result.alreadyPaid) {
        setPayingId(null)
        await refreshOrders()
        return
      }

      window.location.assign(result.checkoutUrl)
    } catch (error) {
      setPayingId(null)
      setCancelError(error.message)
      await refreshOrders({ silent: true })
    }
  }

function handleCancel(order) {
  setCancelError('')
  setCancelReasons([])
  setCancelNote('')
  setCancelStep('reason')
  setPendingCancelOrder(order)
}

function toggleCancelReason(reason) {
  setCancelReasons((prev) =>
    prev.includes(reason) ? prev.filter((item) => item !== reason) : [...prev, reason],
  )
}

const composedCancelReason = formatCancelReason(cancelReasons, cancelNote)

function handleCancelPrimaryAction() {
  if (!pendingCancelOrder) return
  if (cancelStep === 'reason') {
    if (!composedCancelReason) return
    setCancelStep('confirm')
    return
  }
  confirmCancelOrder()
}

function handleCancelSecondaryAction() {
  if (cancellingId) return
  if (cancelStep === 'confirm') {
    setCancelStep('reason')
    return
  }
  setPendingCancelOrder(null)
}

async function confirmCancelOrder() {
  if (!pendingCancelOrder) return
  const order = pendingCancelOrder

  setCancellingId(order.id)
  setCancelError('')

  try {
    await cancelOrder(order.id, composedCancelReason)
    setPendingCancelOrder(null)
    setCancelStep('reason')
    setCancelReasons([])
    setCancelNote('')
    await refreshOrders()
  } catch (error) {
    setPendingCancelOrder(null)
    setCancelStep('reason')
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
      </div>
      {error && (
        <Alert error>
          {error}{' '}
          <Button variant="secondary" onClick={refreshOrders} disabled={loading}>
            Try again
          </Button>
        </Alert>
      )}
      {!error && issuesError && (
        <Alert error>{issuesError}</Alert>
      )}

      {loading && <Loading variant="rows" count={4}>Loading your orders...</Loading>}
      {lastUpdated && (
        <p className="orders-updated">
          Live updates active {'\u00b7'} Last synced {updatedTime}
        </p>
      )}

      {!loading && !error && (
        <>
          <OrderFilters
            filters={filters}
            activeFilter={activeFilter}
            onFilterChange={handleFilterChange}
          />
          <div className="orders-list-heading" ref={listHeadingRef}>
            <h2>{selectedFilter.label}</h2>
            <p role="status" aria-live="polite">
              {visibleOrders.length}{' '}
              {visibleOrders.length === 1 ? 'order' : 'orders'}
            </p>
          </div>
          {visibleOrders.length > 0 ? (
            <>
              <div className="orders-list">
                {pagedOrders.map((order) => (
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
                    issueDeadline={issueDeadlines.byOrder[order.id]}
                    issues={issuesByOrder[order.id] || []}
                    issueWindowMinutes={issueDeadlines.minutes}
                    onIssuesChanged={() => setIssuesKey((key) => key + 1)}
                    onViewReceipt={onViewReceipt ? () => onViewReceipt(order.id) : undefined}
                    onPay={() => handlePay(order)}
                    paying={payingId === order.id}
                  />
                ))}
              </div>
              <Pagination
                currentPage={safePage}
                totalItems={visibleOrders.length}
                pageSize={ORDERS_PAGE_SIZE}
                onPageChange={setPage}
                itemLabel="orders"
                scrollTargetRef={listHeadingRef}
              />
            </>
          ) : (
            <div className="orders-empty">
              <EmptyOrdersIllustration />
              <h2>No {activeFilter === 'all' ? '' : `${activeFilter} `}orders yet</h2>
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

      <ConfirmModal
        open={Boolean(pendingCancelOrder)}
        eyebrow={
          cancelStep === 'confirm'
            ? 'Confirm cancellation details'
            : pendingCancelOrder?.paymentStatus === 'paid'
              ? 'Paid order refund request'
              : 'Cancel order'
        }
        title={
          cancelStep === 'confirm'
            ? `Confirm ${pendingCancelOrder?.paymentStatus === 'paid' ? 'refund request' : 'cancellation'} for ${pendingCancelOrder?.reference || 'this order'}?`
            : pendingCancelOrder?.paymentStatus === 'paid'
              ? `Why do you want to refund ${pendingCancelOrder.reference}?`
              : `Why do you want to cancel ${pendingCancelOrder?.reference || 'this order'}?`
        }
        message={
          cancelStep === 'confirm'
            ? 'Please review your cancellation details below. Cafeteria staff will see your reason.'
            : pendingCancelOrder?.paymentStatus === 'paid'
              ? 'Select one or more reasons below (or write a note) so cafeteria staff can review your manual refund request.'
              : 'Select a reason below (or write a short note) before cancelling this unpaid order.'
        }
        note={
          cancelStep === 'confirm' && pendingCancelOrder?.paymentStatus === 'paid'
            ? 'Your order will be removed from the kitchen queue immediately. Refunds are processed manually by cafeteria staff through HitPay.'
            : ''
        }
        confirmLabel={
          cancelStep === 'reason'
            ? 'Review cancellation'
            : pendingCancelOrder?.paymentStatus === 'paid'
              ? 'Submit refund request'
              : 'Confirm cancellation'
        }
        cancelLabel={cancelStep === 'confirm' ? 'Back' : 'Keep order'}
        tone={pendingCancelOrder?.paymentStatus === 'paid' ? 'warning' : 'danger'}
        busy={Boolean(cancellingId)}
        confirmDisabled={cancelStep === 'reason' && !composedCancelReason}
        onConfirm={handleCancelPrimaryAction}
        onCancel={handleCancelSecondaryAction}
      >
        {cancelStep === 'reason' ? (
          <div className="cancel-reason-form">
            <div className="cancel-reason-checklist" role="group" aria-label="Cancellation reasons">
              {CANCEL_REASON_OPTIONS.map((option) => {
                const checked = cancelReasons.includes(option)
                return (
                  <label
                    key={option}
                    className={`cancel-reason-option${checked ? ' is-checked' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCancelReason(option)}
                    />
                    <span>{option}</span>
                  </label>
                )
              })}
            </div>
            <label className="cancel-reason-note-label" htmlFor="cancel-reason-note">
              Additional details (optional)
            </label>
            <textarea
              id="cancel-reason-note"
              className="cancel-reason-textarea"
              rows={3}
              maxLength={300}
              value={cancelNote}
              onChange={(event) => setCancelNote(event.target.value)}
              placeholder="Explain why you want to cancel or request a refund..."
            />
          </div>
        ) : (
          <dl className="cancel-confirm-summary">
            <div>
              <dt>Order</dt>
              <dd>{pendingCancelOrder?.reference}</dd>
            </div>
            <div>
              <dt>Amount</dt>
              <dd>
                ₱
                {Number(pendingCancelOrder?.total || 0).toLocaleString('en-PH', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>
                {pendingCancelOrder?.paymentStatus === 'paid'
                  ? 'Paid order — Manual refund request'
                  : 'Unpaid order — Instant cancellation'}
              </dd>
            </div>
            <div className="cancel-confirm-summary-reason">
              <dt>Reason sent to staff</dt>
              <dd>{composedCancelReason}</dd>
            </div>
          </dl>
        )}
      </ConfirmModal>
    </main>
  )
}
