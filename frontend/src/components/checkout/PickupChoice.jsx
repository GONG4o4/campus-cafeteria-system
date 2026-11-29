import { useEffect, useRef, useState } from 'react'
import { getPickupSlots } from '../../requestApi'
import { formatPickupClock, isPickupTimeAvailable } from '../../utils/pickup'

// Lets the customer choose ASAP or a pickup time later today.
// pickup = { type: 'asap' } or { type: 'scheduled', time: '10:30' }
// The backend checks the time again, so this list is only a helper.
export default function PickupChoice({ pickup, onChange, disabled }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [notice, setNotice] = useState('')

  // The loader below runs after an await, so it must see the customer's
  // CURRENT choice, not the one from when the request started.
  const latest = useRef({ pickup, onChange })

  useEffect(() => {
    latest.current = { pickup, onChange }
  })

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError('')

      try {
        const result = await getPickupSlots()

        if (!cancelled) {
          setData(result)

          // The list changed. If the chosen time is no longer on it (it
          // passed, or someone took the last place), do not keep sending it.
          const current = latest.current.pickup

          if (
            current.type === 'scheduled' &&
            current.time &&
            !isPickupTimeAvailable(result.slots, current.time)
          ) {
            latest.current.onChange({ type: 'scheduled', time: '' })
            setNotice(`${formatPickupClock(current.time)} is no longer available. Please choose another time.`)
          }
        }
      } catch (requestError) {
        if (!cancelled) setError(requestError.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()

    return () => {
      cancelled = true
    }
  }, [reload])

  const openSlots = data ? data.slots.filter((slot) => !slot.full) : []
  const selectedSlot = data && pickup.type === 'scheduled'
    ? data.slots.find((slot) => slot.time === pickup.time && !slot.full)
    : null

  function chooseScheduled() {
    // Pick the first open time so the order can be placed right away.
    setNotice('')
    onChange({ type: 'scheduled', time: openSlots.length > 0 ? openSlots[0].time : '' })
  }

  function formatHours() {
    if (!data) return ''

    return `${formatPickupClock(data.open_time)} to ${formatPickupClock(data.close_time)}`
  }

  return (
    <section className="pickup-choice" aria-labelledby="pickup-choice-title">
      <h2 id="pickup-choice-title">When will you pick up?</h2>

      <div className="pickup-choice-options" role="radiogroup" aria-label="Pickup time">
        <label className={pickup.type === 'asap' ? 'pickup-option pickup-option--selected' : 'pickup-option'}>
          <input
            type="radio"
            name="pickup-type"
            checked={pickup.type === 'asap'}
            disabled={disabled}
            onChange={() => {
              setNotice('')
              onChange({ type: 'asap' })
            }}
          />
          <span>
            <strong>ASAP</strong>
            <small>Join the queue now and pick up when your order is Ready.</small>
          </span>
        </label>

        <label className={pickup.type === 'scheduled' ? 'pickup-option pickup-option--selected' : 'pickup-option'}>
          <input
            type="radio"
            name="pickup-type"
            checked={pickup.type === 'scheduled'}
            disabled={disabled || loading || openSlots.length === 0}
            onChange={chooseScheduled}
          />
          <span>
            <strong>Schedule for later today</strong>
            <small>Order during class and pick up at the time you choose.</small>
          </span>
        </label>
      </div>

      {loading && <p className="pickup-choice-note">Loading pickup times...</p>}

      {error && (
        <p className="pickup-choice-note pickup-choice-note--error">
          {error}{' '}
          <button
            type="button"
            className="pickup-choice-link"
            onClick={() => {
              setNotice('')
              setReload(reload + 1)
            }}
          >
            Try again
          </button>
        </p>
      )}

      {!loading && !error && openSlots.length === 0 && (
        <p className="pickup-choice-note">
          Scheduled pickup is not available for the rest of today (cafeteria hours: {formatHours()}).
          You can still order ASAP.
        </p>
      )}

      {pickup.type === 'scheduled' && data && openSlots.length > 0 && (
        <div className="pickup-choice-time">
          <label htmlFor="pickup-time">Pickup time today</label>
          <select
            id="pickup-time"
            value={pickup.time}
            disabled={disabled}
            onChange={(event) => {
              setNotice('')
              onChange({ type: 'scheduled', time: event.target.value })
            }}
          >
            {/* Shown while no valid time is chosen, so the box never displays
                a time that is not the one that would be sent. */}
            <option value="" disabled>Choose a time</option>
            {data.slots.map((slot) => (
              <option key={slot.time} value={slot.time} disabled={slot.full}>
                {slot.label}{slot.full ? ' (full)' : ` (${slot.remaining} left)`}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="pickup-choice-link"
            disabled={disabled}
            onClick={() => {
              setNotice('')
              setReload(reload + 1)
            }}
          >
            Refresh times
          </button>
        </div>
      )}

      {notice && (
        <p className="pickup-choice-note pickup-choice-note--error" role="alert">
          {notice}
        </p>
      )}

      <p className="pickup-choice-summary" aria-live="polite">
        {pickup.type === 'asap' && (
          <>Pickup: <strong>ASAP</strong>, as soon as your order is Ready.</>
        )}
        {pickup.type === 'scheduled' && selectedSlot && (
          <>
            Pickup: <strong>Today at {selectedSlot.label}</strong>. This is your requested
            collection time; we will prepare your order before then. Please still check that
            it shows Ready when you arrive.
          </>
        )}
      </p>
    </section>
  )
}
