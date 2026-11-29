import { useState } from 'react'
import Button from '../ui/Button'
import { Alert } from '../ui/Feedback'
import { chooseOrderResolution, getPickupSlots } from '../../requestApi'
import { getResolutionMessage } from '../../utils/resolution'
import './PickupResolution.css'

// Shown to the customer for a PAID order whose pickup could not be honoured.
// The pickup time is never changed for them: they choose another time, ASAP,
// or ask for a refund (staff refund it by hand in HitPay).
export default function PickupResolution({ order, onResolved }) {
  const [mode, setMode] = useState('') // '', 'slot', 'refund'
  const [slots, setSlots] = useState([])
  const [time, setTime] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refundRequested = order.resolutionStatus === 'refund_requested'

  async function send(body) {
    if (busy) return

    setBusy(true)
    setError('')

    try {
      await chooseOrderResolution(order.id, body)
      await onResolved()
    } catch (requestError) {
      setError(requestError.message || 'Unable to save your choice. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function openSlotChoice() {
    setMode('slot')
    setError('')
    setTime('')

    try {
      const data = await getPickupSlots()
      setSlots(data.slots.filter((slot) => !slot.full))
    } catch (requestError) {
      setSlots([])
      setError(requestError.message || 'Unable to load pickup times.')
    }
  }

  return (
    <section className="pickup-resolution" aria-label="Pickup decision needed">
      <h3>{refundRequested ? 'Refund requested' : 'Action needed'}</h3>
      <p>
        {getResolutionMessage(order.resolutionReason, order.resolutionStatus, order.requestedPickupAt)}
      </p>

      {error && <Alert error>{error}</Alert>}

      {!refundRequested && mode === '' && (
        <div className="pickup-resolution-actions">
          <Button onClick={openSlotChoice} disabled={busy}>
            Choose another time
          </Button>
          <Button variant="secondary" onClick={() => send({ choice: 'asap' })} disabled={busy}>
            {busy ? 'Saving...' : 'Pick up ASAP'}
          </Button>
          <Button variant="secondary" onClick={() => setMode('refund')} disabled={busy}>
            Request a refund
          </Button>
        </div>
      )}

      {!refundRequested && mode === 'slot' && (
        <div className="pickup-resolution-form">
          <label htmlFor={`resolution-time-${order.id}`}>Pickup time today</label>
          <select
            id={`resolution-time-${order.id}`}
            value={time}
            onChange={(event) => setTime(event.target.value)}
            disabled={busy}
          >
            <option value="" disabled>Choose a time</option>
            {slots.map((slot) => (
              <option key={slot.time} value={slot.time}>
                {slot.label} ({slot.remaining} left)
              </option>
            ))}
          </select>
          {slots.length === 0 && !error && (
            <p className="pickup-resolution-note">No pickup times are open right now. Choose ASAP or a refund.</p>
          )}
          <div className="pickup-resolution-actions">
            <Button onClick={() => send({ choice: 'slot', time })} disabled={busy || !time}>
              {busy ? 'Saving...' : 'Confirm this time'}
            </Button>
            <Button variant="secondary" onClick={() => setMode('')} disabled={busy}>
              Back
            </Button>
          </div>
        </div>
      )}

      {!refundRequested && mode === 'refund' && (
        <div className="pickup-resolution-form" role="alertdialog" aria-label="Confirm refund request">
          <p>
            Your order will not be prepared. The cafeteria staff will refund your payment by hand
            through HitPay. Request a refund?
          </p>
          <div className="pickup-resolution-actions">
            <Button onClick={() => send({ choice: 'refund' })} disabled={busy}>
              {busy ? 'Sending...' : 'Yes, request a refund'}
            </Button>
            <Button variant="secondary" onClick={() => setMode('')} disabled={busy}>
              Back
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
