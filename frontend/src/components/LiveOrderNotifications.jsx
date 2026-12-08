import { useEffect, useRef, useState } from 'react'
import { BellRing, CheckCircle2, ShoppingBag, WifiOff, X } from 'lucide-react'
import { useOrderEvents, useStreamState } from '../hooks/useOrderEvents'
import './LiveOrderNotifications.css'

const MAX_TOASTS = 4
const DISMISS_AFTER = { confirmed: 8000, ready: 20000, 'new-order': 12000 }

function pickupLabel(data) {
  if (data.pickup_type !== 'scheduled' || !data.scheduled_pickup_at) return 'ASAP'

  const time = new Date(`${data.scheduled_pickup_at}+08:00`)
  if (Number.isNaN(time.getTime())) return 'Scheduled'

  return `Scheduled ${time.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })}`
}

function itemsLabel(items = []) {
  const shown = items.slice(0, 3).map((item) => `${item.quantity}× ${item.name}`)
  const more = items.length - shown.length
  return more > 0 ? `${shown.join(', ')} +${more} more` : shown.join(', ')
}

function buildToast(event, role) {
  const data = event.data
  const queue = data.queue_number ? `Queue no. ${data.queue_number}` : null

  if (role === 'cafeteria_staff') {
    if (event.type !== 'order.confirmed') return null
    return {
      kind: 'new-order',
      title: `New order ${data.reference}${queue ? ` · ${queue}` : ''}`,
      body: [pickupLabel(data), itemsLabel(data.items)].filter(Boolean).join(' · '),
    }
  }

  if (event.type === 'order.confirmed') {
    return {
      kind: 'confirmed',
      title: 'Order confirmed',
      body: `${data.reference}${queue ? ` · ${queue}` : ''}. We'll let you know when it's ready.`,
    }
  }

  if (event.type === 'order.ready') {
    return {
      kind: 'ready',
      title: 'Your order is ready for pickup!',
      body: `${data.reference}${queue ? ` · ${queue}` : ''}. Please collect it at the counter.`,
    }
  }

  return null
}

// Browser notifications are optional: shown only when the person already
// allowed them for this site and the tab is in the background. Permission is
// never requested here.
function showSystemNotification(toast) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    if (document.visibilityState === 'visible') return
    new Notification(toast.title, { body: toast.body, tag: toast.id })
  } catch {
    // Some browsers only allow notifications from a service worker.
  }
}

const icons = { confirmed: CheckCircle2, ready: BellRing, 'new-order': ShoppingBag }

const stateText = {
  connecting: 'Connecting to live updates…',
  reconnecting: 'Live updates paused — reconnecting…',
  offline: "You're offline — order updates will resume when you reconnect.",
}

export default function LiveOrderNotifications({ role }) {
  const [toasts, setToasts] = useState([])
  const [announcement, setAnnouncement] = useState({ polite: '', urgent: '' })
  const timers = useRef(new Map())
  const streamState = useStreamState()
  const [showConnecting, setShowConnecting] = useState(false)

  function dismiss(id) {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }

  useOrderEvents((event) => {
    if (event.type === 'resync') return

    const toast = buildToast(event, role)
    if (!toast) return

    const id = event.id || `${event.type}-${Date.now()}`
    const next = { ...toast, id }

    setToasts((current) => [next, ...current.filter((item) => item.id !== id)].slice(0, MAX_TOASTS))
    setAnnouncement((current) => (
      toast.kind === 'ready'
        ? { ...current, urgent: `${toast.title} ${toast.body}` }
        : { ...current, polite: `${toast.title}. ${toast.body}` }
    ))
    clearTimeout(timers.current.get(id))
    timers.current.set(id, setTimeout(() => dismiss(id), DISMISS_AFTER[toast.kind] || 8000))
    showSystemNotification(next)
  })

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach((timer) => clearTimeout(timer))
      pending.clear()
    }
  }, [])

  // Only mention a slow first connection; a quick one should be invisible.
  useEffect(() => {
    if (streamState !== 'connecting') return undefined
    const timer = setTimeout(() => setShowConnecting(true), 4000)
    return () => {
      clearTimeout(timer)
      setShowConnecting(false)
    }
  }, [streamState])

  const indicator = streamState === 'connecting' && !showConnecting ? null : stateText[streamState]

  return (
    <>
      <div className="live-order-sr" role="status" aria-live="polite" aria-atomic="true">
        {announcement.polite}
      </div>
      <div className="live-order-sr" role="alert" aria-live="assertive" aria-atomic="true">
        {announcement.urgent}
      </div>

      <div className="live-order-toasts" aria-label="Order notifications">
        {toasts.map((toast) => {
          const Icon = icons[toast.kind] || CheckCircle2
          return (
            <div key={toast.id} className={`live-order-toast live-order-toast--${toast.kind}`}>
              <Icon className="live-order-toast__icon" aria-hidden="true" size={22} />
              <div className="live-order-toast__text">
                <p className="live-order-toast__title">{toast.title}</p>
                {toast.body && <p className="live-order-toast__body">{toast.body}</p>}
              </div>
              <button
                type="button"
                className="live-order-toast__close"
                onClick={() => dismiss(toast.id)}
                aria-label={`Dismiss: ${toast.title}`}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>

      {indicator && (
        <p className={`live-order-status live-order-status--${streamState}`} role="status">
          <WifiOff size={14} aria-hidden="true" />
          <span>{indicator}</span>
        </p>
      )}
    </>
  )
}
