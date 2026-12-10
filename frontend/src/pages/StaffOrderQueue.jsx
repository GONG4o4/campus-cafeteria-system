import { API_ORIGIN } from '../apiConfig'
import { useLiveRefresh } from '../hooks/useOrderEvents'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  Clock,
  RefreshCw,
  UserX,
  XCircle,
  Zap,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { Alert, Loading } from '../components/ui/Feedback'
import Pagination from '../components/ui/Pagination'
import StaffResolutionPanel from '../components/orders/StaffResolutionPanel'
import FoodDisposalPanel from '../components/orders/FoodDisposalPanel'
import StaffIssuesPanel from '../components/orders/StaffIssuesPanel'
import { getStaffResolutions } from '../requestApi'
import './StaffOrderQueue.css'

const filters = [
  { value: 'all', label: 'All orders' },
  { value: 'pending', label: 'Pending' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'ready', label: 'Ready' },
  { value: 'picked_up', label: 'Picked up' },
  { value: 'no_show', label: 'No-show' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'scheduled', label: 'Scheduled pickup' },
]

function matchesFilter(order, value) {
  if (value === 'all') return true
  if (value === 'scheduled') return order.pickup_type === 'scheduled'
  return order.status === value
}

const prepMessages = {
  upcoming: (order) => `Start preparing at ${formatTime(order.prepare_from)}`,
  prepare_now: (order) => `Prepare now. Customer picks up at ${formatTime(order.scheduled_pickup_at)}`,
  late: (order) => `Late. Pickup time ${formatTime(order.scheduled_pickup_at)} has passed. Prepare it as soon as possible`,
}

const nextStatus = {
  pending: 'preparing',
  preparing: 'ready',
  ready: 'picked_up',
}

const statusLabels = {
  pending: 'Pending',
  preparing: 'Preparing',
  ready: 'Ready for pickup',
  picked_up: 'Picked up',
  no_show: 'No-show',
  cancelled: 'Cancelled',
}

const statusIcons = {
  pending: Clock,
  preparing: ChefHat,
  ready: CheckCircle2,
  picked_up: CheckCircle2,
  no_show: UserX,
  cancelled: XCircle,
}

const prepIcons = {
  upcoming: Clock,
  prepare_now: ChefHat,
  late: AlertTriangle,
}

function formatMoney(amount) {
  return `₱${Number(amount).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function formatTime(text) {
  return text ? text.slice(11, 16) : ''
}

function formatDateTime(text) {
  return text ? `${text.slice(0, 10)} · ${text.slice(11, 16)}` : ''
}

function getUserRole() {
  try {
    return JSON.parse(localStorage.getItem('user'))?.role || ''
  } catch {
    return ''
  }
}

const QUEUE_PAGE_SIZE = 6

export default function StaffOrderQueue() {
  const [orders, setOrders] = useState([])
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [updatingId, setUpdatingId] = useState(null)
  const [confirmNoShowId, setConfirmNoShowId] = useState(null)
  const [disposalRefreshKey, setDisposalRefreshKey] = useState(0)
  const [page, setPage] = useState(1)
  const queueTopRef = useRef(null)
  const [resolutions, setResolutions] = useState(null)
  const [resolutionError, setResolutionError] = useState('')
  const updating = useRef(false)
  const isStaff = getUserRole() === 'cafeteria_staff'

  const loadOrders = useCallback(async (signal, { silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')

    try {
      const token = localStorage.getItem('token')

      if (!token) {
        throw new Error('Please log in as cafeteria staff.')
      }

      const response = await fetch(`${API_ORIGIN}/api/staff/orders`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        signal,
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load orders.')
      }

      if (!Array.isArray(data)) {
        throw new Error('Invalid order data received.')
      }

      if (!signal?.aborted) {
        setOrders(data)
        setDisposalRefreshKey((key) => key + 1)
      }

      try {
        const attention = await getStaffResolutions()

        if (!signal?.aborted) {
          setResolutions(attention)
          setResolutionError('')
        }
      } catch (attentionError) {
        if (!signal?.aborted) {
          setResolutionError(attentionError.message || 'Unable to load orders that need attention.')
        }
      }
    } catch (requestError) {
      if (!signal?.aborted) {
        setError(requestError.message || 'Unable to connect to the backend.')
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
      }
    }
  }, [])

  // New orders and status changes from other staff update the board live.
  useLiveRefresh(() => loadOrders(undefined, { silent: true }))

  useEffect(() => {
    const controller = new AbortController()

    const timeoutId = setTimeout(() => {
      loadOrders(controller.signal)
    }, 0)

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadOrders(undefined, { silent: true })
      }
    }, 8000)

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        loadOrders(undefined, { silent: true })
      }
    }

    window.addEventListener('focus', handleVisibility)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      clearTimeout(timeoutId)
      clearInterval(intervalId)
      window.removeEventListener('focus', handleVisibility)
      document.removeEventListener('visibilitychange', handleVisibility)
      controller.abort()
    }
  }, [loadOrders])

  async function handleStatusUpdate(order) {
    const next = nextStatus[order.status]

    if (!next || updating.current) return

    updating.current = true
    setUpdatingId(order.order_id)
    setConfirmNoShowId(null)
    setError('')
    setMessage('')

    try {
      const token = localStorage.getItem('token')

      const response = await fetch(
        `${API_ORIGIN}/api/staff/orders/${order.order_id}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: next }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Unable to update order status.')
      }

      setMessage(`Order #${order.order_id} updated successfully.`)
      await loadOrders()
    } catch (requestError) {
      setError(requestError.message || 'Unable to update order status.')
    } finally {
      updating.current = false
      setUpdatingId(null)
    }
  }

  async function handleMarkNoShow(order) {
    if (updating.current) return

    updating.current = true
    setUpdatingId(order.order_id)
    setError('')
    setMessage('')

    try {
      const token = localStorage.getItem('token')

      const response = await fetch(
        `${API_ORIGIN}/api/staff/orders/${order.order_id}/no-show`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ confirm_no_show: true }),
        }
      )

      let data

      try {
        data = await response.json()
      } catch {
        data = null
      }

      if (!response.ok) {
        throw new Error(data?.message || 'Unable to mark this order as a no-show.')
      }

      setConfirmNoShowId(null)
      setMessage(`Queue #${order.queue_number}: ${data.message} The food is now listed under Food to discard.`)
      await loadOrders()
    } catch (requestError) {
      setError(requestError.message || 'Unable to mark this order as a no-show.')
    } finally {
      updating.current = false
      setUpdatingId(null)
    }
  }

  const visibleOrders = orders.filter(
    (order) => matchesFilter(order, filter)
  )

  const prepareNowCount = orders.filter((order) => order.prep_status === 'prepare_now').length
  const lateCount = orders.filter((order) => order.prep_status === 'late').length
  const totalQueuePages = Math.max(1, Math.ceil(visibleOrders.length / QUEUE_PAGE_SIZE))
  const safePage = Math.min(page, totalQueuePages)
  const pagedOrders = visibleOrders.slice(
    (safePage - 1) * QUEUE_PAGE_SIZE,
    safePage * QUEUE_PAGE_SIZE,
  )

  function handleSelectFilter(nextFilter) {
    setFilter(nextFilter)
    setPage(1)
  }

  return (
    <main className="student-page staff-page staff-queue-page">
      <div className="page-intro staff-page-intro">
        <div>
          <h1>
            Order <span className="staff-heading-accent">queue</span>
          </h1>
          <p>Manage incoming student orders and food preparation.</p>
        </div>
      </div>

      {message && <Alert>{message}</Alert>}

      {error && (
        <Alert error>
          <p>{error}</p>
          <Button variant="secondary" onClick={() => loadOrders()}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>Try again</span>
          </Button>
        </Alert>
      )}

      {resolutionError && <Alert error>{resolutionError}</Alert>}

      <StaffResolutionPanel
        data={resolutions}
        canAct={isStaff}
        onChanged={() => loadOrders()}
      />

      <StaffIssuesPanel canAct={isStaff} refreshKey={disposalRefreshKey} />

      <FoodDisposalPanel canAct={isStaff} refreshKey={disposalRefreshKey} />

      <div className="staff-pass-divider" aria-hidden="true" />

      <div className="staff-queue-filters" ref={queueTopRef}>
        {filters.map((item) => (
          <button
            key={item.value}
            type="button"
            className={`staff-queue-filter-chip${filter === item.value ? ' active' : ''}`}
            aria-pressed={filter === item.value}
            onClick={() => handleSelectFilter(item.value)}
          >
            <span>{item.label}</span>
            <span className="staff-queue-filter-count">
              {item.value === 'all'
                ? orders.length
                : orders.filter((order) => matchesFilter(order, item.value)).length}
            </span>
          </button>
        ))}
      </div>

      {!loading && !error && (prepareNowCount > 0 || lateCount > 0) && (
        <div className="staff-schedule-alert" role="status">
          <CalendarClock size={18} aria-hidden="true" className="staff-schedule-alert-icon" />
          <div className="staff-schedule-alert-text">
            <strong>Scheduled orders:</strong>
            {prepareNowCount > 0 && ` ${prepareNowCount} to prepare now.`}
            {lateCount > 0 && ` ${lateCount} late.`}
          </div>
          {filter !== 'scheduled' && (
            <button type="button" onClick={() => handleSelectFilter('scheduled')}>
              Show scheduled orders
            </button>
          )}
        </div>
      )}

      {loading && <Loading variant="rows" count={5}>Loading cafeteria orders...</Loading>}

      {!loading && !error && visibleOrders.length === 0 && (
        <div className="student-empty staff-queue-empty">
          <svg
            className="staff-empty-svg"
            viewBox="0 0 64 64"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M10 14h44" />
            <path d="M18 14v36l5-3.5 4.5 3.5 4.5-3.5 4.5 3.5 4.5-3.5 5 3.5V14" />
            <path d="M24 25h16M24 32h11M24 39h14" />
          </svg>
          <h2>No orders found</h2>
          <p>Orders matching this status will appear here.</p>
        </div>
      )}

      {!loading && !error && visibleOrders.length > 0 && (
        <>
          <div className="staff-queue-list">
            {pagedOrders.map((order) => {
            const awaitingPickup = order.status === 'ready'
            const overdue = awaitingPickup && order.can_mark_no_show
            const confirming = confirmNoShowId === order.order_id
            const StatusIcon = statusIcons[order.status] || Clock
            const PrepIcon = prepIcons[order.prep_status] || Clock

            let cardClass = 'staff-queue-card'

            if (order.prep_status === 'late') {
              cardClass += ' staff-queue-card--late'
            } else if (order.prep_status === 'prepare_now') {
              cardClass += ' staff-queue-card--prepare'
            }

            if (overdue) {
              cardClass += ' staff-queue-card--overdue'
            } else if (awaitingPickup) {
              cardClass += ' staff-queue-card--awaiting'
            }

            return (
              <article className={cardClass} key={order.order_id}>
                <div className="staff-queue-card-header">
                  <div>
                    <h2 className="staff-queue-number">Queue #{order.queue_number}</h2>
                    <p className="staff-queue-meta">Order #{order.order_id}</p>
                    <p className="staff-queue-meta">
                      {order.order_date}
                      {order.ordered_at && ` · ${formatTime(order.ordered_at)}`}
                    </p>
                  </div>

                  <span className={`staff-queue-status status-${order.status}`}>
                    <StatusIcon size={14} aria-hidden="true" />
                    <span>{statusLabels[order.status] || order.status}</span>
                  </span>
                </div>

                <div className="staff-pickup-type">
                  {order.pickup_type === 'scheduled' ? (
                    <span className="pickup-badge pickup-badge--scheduled">
                      <CalendarClock size={13} aria-hidden="true" />
                      <span>Scheduled · pickup {formatTime(order.scheduled_pickup_at)}</span>
                    </span>
                  ) : (
                    <span className="pickup-badge">
                      <Zap size={13} aria-hidden="true" />
                      <span>ASAP</span>
                    </span>
                  )}
                </div>

                {order.prep_status && prepMessages[order.prep_status] && (
                  <p className={`staff-prep-info staff-prep-info--${order.prep_status}`}>
                    <PrepIcon size={15} aria-hidden="true" />
                    <span>{prepMessages[order.prep_status](order)}</span>
                  </p>
                )}

                {awaitingPickup && order.pickup_deadline && (
                  <div className={overdue ? 'staff-pickup-info staff-pickup-info--overdue' : 'staff-pickup-info'}>
                    <strong>
                      {overdue ? (
                        <AlertTriangle size={14} aria-hidden="true" />
                      ) : (
                        <CheckCircle2 size={14} aria-hidden="true" />
                      )}
                      <span>{overdue ? 'Not collected' : 'Awaiting pickup'}</span>
                    </strong>
                    {overdue ? (
                      <span>
                        Pickup deadline was {formatTime(order.pickup_deadline)}. The grace period
                        ended at {formatTime(order.no_show_after)}.
                      </span>
                    ) : (
                      <span>
                        Collect by {formatTime(order.pickup_deadline)}. Can be marked as a
                        no-show after {formatTime(order.no_show_after)}.
                      </span>
                    )}
                  </div>
                )}

                {order.status === 'no_show' && (
                  <div className="staff-penalty-info">
                    <strong>
                      <UserX size={14} aria-hidden="true" />
                      <span>Missed pickup recorded</span>
                    </strong>
                    {order.no_show_recorded_at && (
                      <span>Recorded {formatDateTime(order.no_show_recorded_at)}</span>
                    )}
                    {order.no_show_policy_result === 'restricted' && (
                      <span>
                        Customer is restricted from ordering
                        {order.restriction_ends_at && ` until ${formatDateTime(order.restriction_ends_at)}`}.
                      </span>
                    )}
                    {order.no_show_policy_result === 'warning' && (
                      <span>
                        Customer received a warning
                        {order.no_show_offense_count && order.no_show_offense_threshold &&
                          ` (${order.no_show_offense_count} of ${order.no_show_offense_threshold} missed pickups before a restriction)`}.
                      </span>
                    )}
                  </div>
                )}

                <div className="staff-queue-items">
                  {order.items.map((item, index) => (
                    <div key={`${item.menu_item_id}-${index}`}>
                      <span className="staff-queue-item-name">{item.quantity} × {item.name}</span>
                      <span className="staff-queue-item-leader" aria-hidden="true" />
                      <strong>{formatMoney(item.subtotal)}</strong>
                    </div>
                  ))}
                </div>

                {confirming ? (
                  <div className="staff-no-show-confirm" role="alertdialog" aria-labelledby={`no-show-title-${order.order_id}`}>
                    <strong id={`no-show-title-${order.order_id}`}>
                      Mark Queue #{order.queue_number} as a no-show?
                    </strong>
                    <p>
                      This records a missed pickup for the customer and may restrict their
                      ordering. It cannot be undone from this page.
                    </p>
                    <p className="staff-no-show-disposal">
                      The food will be listed under <strong>Food to discard</strong>. Confirm it
                      there after you throw it away. Do not resell or give away no-show meals.
                    </p>
                    <div className="staff-no-show-actions">
                      <Button
                        className="staff-queue-primary-btn"
                        onClick={() => handleMarkNoShow(order)}
                        disabled={updatingId !== null}
                      >
                        <UserX size={16} aria-hidden="true" />
                        <span>{updatingId === order.order_id ? 'Recording...' : 'Yes, mark as no-show'}</span>
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => setConfirmNoShowId(null)}
                        disabled={updatingId !== null}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="staff-queue-card-footer">
                    <div className="staff-queue-total">
                      <span>Order total</span>
                      <strong>{formatMoney(order.total_amount)}</strong>
                    </div>

                    <div className="staff-queue-actions">
                      {isStaff && overdue && (
                        <Button
                          className="staff-queue-noshow-btn"
                          variant="secondary"
                          onClick={() => setConfirmNoShowId(order.order_id)}
                          disabled={updatingId !== null}
                        >
                          <UserX size={16} aria-hidden="true" />
                          <span>Mark as No-Show</span>
                        </Button>
                      )}

                      {nextStatus[order.status] ? (
                        <Button
                          className="staff-queue-primary-btn"
                          onClick={() => handleStatusUpdate(order)}
                          disabled={updatingId !== null}
                        >
                          <span>
                            {updatingId === order.order_id
                              ? 'Updating...'
                              : `Mark as ${statusLabels[nextStatus[order.status]]}`}
                          </span>
                          <ArrowRight size={16} aria-hidden="true" />
                        </Button>
                      ) : (
                        <span className="staff-queue-finished">
                          No further action
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </article>
            )
          })}
          </div>
          <Pagination
            currentPage={safePage}
            totalItems={visibleOrders.length}
            pageSize={QUEUE_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="orders"
            scrollTargetRef={queueTopRef}
          />
        </>
      )}
    </main>
  )
}
