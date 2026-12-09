import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronRight,
  Flame,
  ShoppingBag,
  WifiOff,
  X,
} from 'lucide-react'
import { useOrderEvents, useStreamState } from '../hooks/useOrderEvents'
import { requestOrderFocus } from '../utils/orderFocus'
import './LiveOrderNotifications.css'

const MAX_TOASTS = 4
const DISMISS_AFTER = { confirmed: 8000, ready: 20000, 'new-order': 12000, info: 8000, alert: 15000 }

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

  if (event.type === 'order.status_changed') {
    return buildStatusToast(data, queue)
  }

  return null
}

// Pop-ups for the other things that can happen to a customer's order.
function buildStatusToast(data, queue) {
  const label = `${data.reference}${queue ? ` · ${queue}` : ''}`

  if (data.resolution_status === 'open') {
    return {
      kind: 'alert',
      title: `Action needed on ${data.reference}`,
      body: 'Your pickup needs a new choice or a refund request. Open the order to choose.',
    }
  }

  if (data.status === data.previous_status) return null

  if (data.status === 'preparing') {
    return {
      kind: 'info',
      title: 'Your order is being prepared',
      body: `${label}. We'll let you know when it's ready.`,
    }
  }

  if (data.status === 'picked_up') {
    return {
      kind: 'confirmed',
      title: 'Order picked up',
      body: `${label}. Enjoy your meal!`,
    }
  }

  if (data.status === 'no_show') {
    return {
      kind: 'alert',
      title: 'Order was not picked up',
      body: `${label} was marked as not collected. Open the order for details.`,
    }
  }

  if (data.status === 'cancelled') {
    return {
      kind: 'alert',
      title: 'Order cancelled',
      body: data.resolution_status
        ? `${data.reference} was cancelled. Open the order to see the refund status.`
        : `${data.reference} was cancelled.`,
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

let toastCounter = 0

// For the rare event without an id.
function fallbackToastId(type) {
  toastCounter += 1
  return `${type}-${toastCounter}`
}

const icons = {
  confirmed: CheckCircle2,
  ready: BellRing,
  'new-order': ShoppingBag,
  info: Flame,
  alert: AlertTriangle,
}

const stateText = {
  connecting: 'Connecting to live updates…',
  reconnecting: 'Live updates paused — reconnecting…',
  offline: "You're offline — order updates will resume when you reconnect.",
}

export default function LiveOrderNotifications({ role, onNavigate }) {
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

  function openOrder(toast) {
    dismiss(toast.id)
    requestOrderFocus(toast.orderId)
    onNavigate?.('orders')
  }

  const canOpenOrders = role === 'student' && Boolean(onNavigate)

  useOrderEvents((event) => {
    if (event.type === 'resync') return

    const toast = buildToast(event, role)
    if (!toast) return

    const id = event.id || fallbackToastId(event.type)
    const next = { ...toast, id, orderId: event.data?.order_id }

    setToasts((current) => [next, ...current.filter((item) => item.id !== id)].slice(0, MAX_TOASTS))
    setAnnouncement((current) => (
      toast.kind === 'ready' || toast.kind === 'alert'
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
                {canOpenOrders && toast.orderId && (
                  <button
                    type="button"
                    className="live-order-toast__view"
                    onClick={() => openOrder(toast)}
                  >
                    View order
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                )}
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
