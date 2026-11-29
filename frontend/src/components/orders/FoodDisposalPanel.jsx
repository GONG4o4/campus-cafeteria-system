import { useEffect, useRef, useState } from 'react'
import Button from '../ui/Button'
import { Alert, Loading } from '../ui/Feedback'
import { confirmFoodDiscarded, getFoodDisposals } from '../../requestApi'
import { describeItems, formatDisposalTime, parseFoodDisposals } from '../../utils/foodDisposal'
import './FoodDisposalPanel.css'

function formatMoney(amount) {
  return `₱${Number(amount).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

// Step 2 of the no-show food workflow (issue #98).
// No-show orders appear here as "pending" until staff throw the food away and
// confirm it. A confirmed record shows who and when, and cannot be changed here.
// There is deliberately no way to resell, give away or restore no-show meals.
export default function FoodDisposalPanel({ canAct, refreshKey }) {
  const [view, setView] = useState('pending')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [confirmingId, setConfirmingId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [message, setMessage] = useState('')
  const [actionError, setActionError] = useState('')
  // Blocks a second click right away, before React re-renders the disabled button.
  const inFlight = useRef(false)

  useEffect(() => {
    let active = true

    async function load() {
      setLoading(true)
      setError('')

      try {
        const result = parseFoodDisposals(await getFoodDisposals(view))
        if (active) setData(result)
      } catch (requestError) {
        if (active) {
          setData(null)
          setError(requestError.message || 'Unable to load food disposal records.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    load()
    return () => {
      active = false
    }
  }, [view, refreshKey, retryKey])

  async function handleConfirm(disposal) {
    if (inFlight.current) return

    inFlight.current = true
    setBusyId(disposal.order_id)
    setMessage('')
    setActionError('')

    try {
      await confirmFoodDiscarded(disposal.order_id)
      setConfirmingId(null)
      setMessage(`Queue #${disposal.queue_number ?? '—'} (Order #${disposal.order_id}): food recorded as discarded.`)
      setRetryKey((key) => key + 1)
    } catch (requestError) {
      setActionError(requestError.message || 'Unable to record the food disposal.')
      // Reload in case someone else already confirmed it.
      setRetryKey((key) => key + 1)
    } finally {
      inFlight.current = false
      setBusyId(null)
    }
  }

  const disposals = data?.disposals || []
  const summary = data?.summary

  return (
    <section className="food-disposal" aria-labelledby="food-disposal-heading">
      <div className="food-disposal-top">
        <div>
          <h2 id="food-disposal-heading">Food to discard</h2>
          <p>
            Meals from no-show orders are thrown away, never resold or given away.
            Confirm each one after you discard it.
          </p>
        </div>

        <div className="food-disposal-tabs" role="group" aria-label="Show food disposal records">
          <button type="button" aria-pressed={view === 'pending'} onClick={() => setView('pending')}>
            Waiting{summary ? ` (${summary.pendingOrders})` : ''}
          </button>
          <button type="button" aria-pressed={view === 'discarded'} onClick={() => setView('discarded')}>
            Discarded
          </button>
        </div>
      </div>

      {message && <Alert>{message}</Alert>}
      {actionError && <Alert error>{actionError}</Alert>}

      {loading && !data && <Loading>Loading food disposal records...</Loading>}

      {!loading && error && (
        <Alert error>
          <p>{error}</p>
          <Button variant="secondary" onClick={() => setRetryKey((key) => key + 1)}>
            Try again
          </Button>
        </Alert>
      )}

      {!error && data && disposals.length === 0 && (
        <p className="food-disposal-empty">
          {view === 'pending'
            ? 'No food is waiting to be discarded.'
            : 'No food has been recorded as discarded yet.'}
        </p>
      )}

      {!error && disposals.length > 0 && (
        <ul className="food-disposal-list">
          {disposals.map((disposal) => (
            <li key={disposal.order_id} className={`food-disposal-card food-disposal-card--${disposal.status}`}>
              <div className="food-disposal-card-head">
                <strong>Queue #{disposal.queue_number ?? '—'} · Order #{disposal.order_id}</strong>
                <span className="food-disposal-status">
                  {disposal.status === 'pending' ? 'Waiting to be discarded' : 'Discarded'}
                </span>
              </div>

              <p className="food-disposal-items">{describeItems(disposal.items)}</p>
              <p className="food-disposal-meta">
                {disposal.total_quantity} {disposal.total_quantity === 1 ? 'item' : 'items'} ·{' '}
                {formatMoney(disposal.total_value)} (price paid)
                {disposal.no_show_recorded_at && ` · No-show recorded ${formatDisposalTime(disposal.no_show_recorded_at)}`}
              </p>

              {disposal.status === 'discarded' && (
                <p className="food-disposal-meta">
                  Discarded {formatDisposalTime(disposal.discarded_at)} by{' '}
                  {disposal.discarded_by_name || `staff #${disposal.discarded_by}`}
                </p>
              )}

              {disposal.status === 'pending' && canAct && (
                confirmingId === disposal.order_id ? (
                  <div className="food-disposal-confirm" role="alertdialog" aria-labelledby={`discard-title-${disposal.order_id}`}>
                    <p id={`discard-title-${disposal.order_id}`}>
                      <strong>Have you thrown this food away?</strong> This is saved with your name
                      and cannot be changed afterwards.
                    </p>
                    <div className="food-disposal-actions">
                      <Button onClick={() => handleConfirm(disposal)} disabled={busyId !== null}>
                        {busyId === disposal.order_id ? 'Saving...' : 'Yes, food discarded'}
                      </Button>
                      <Button variant="secondary" onClick={() => setConfirmingId(null)} disabled={busyId !== null}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="food-disposal-actions">
                    <Button
                      variant="secondary"
                      onClick={() => { setActionError(''); setConfirmingId(disposal.order_id) }}
                      disabled={busyId !== null}
                    >
                      Confirm food discarded
                    </Button>
                  </div>
                )
              )}
            </li>
          ))}
        </ul>
      )}

      {summary && (
        <p className="food-disposal-summary">
          Confirmed food waste so far: {summary.discardedOrders}{' '}
          {summary.discardedOrders === 1 ? 'order' : 'orders'}, {summary.discardedQuantity}{' '}
          {summary.discardedQuantity === 1 ? 'item' : 'items'}, {formatMoney(summary.discardedValue)}.
        </p>
      )}
    </section>
  )
}
