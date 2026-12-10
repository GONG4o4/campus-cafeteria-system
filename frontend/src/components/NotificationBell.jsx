import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { registerModal } from '../utils/modalStack'
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Flame,
  PackageCheck,
  ShieldAlert,
  X,
} from 'lucide-react'
import { apiRequest, getMyIssues } from '../requestApi'
import { getOrders } from '../ordersApi'
import { useLiveRefresh } from '../hooks/useOrderEvents'
import { requestOrderFocus } from '../utils/orderFocus'
import './NotificationBell.css'

const POLL_INTERVAL_MS = 8000

function formatDateTime(value) {
  if (!value) return ''

  return new Date(value).toLocaleString('en-PH', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatDate(value) {
  if (!value) return ''

  return new Date(value).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function summarizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) return 'Your meal order'
  const first = items[0].name
  if (items.length === 1) return first
  return `${first} + ${items.length - 1} more`
}

function buildIssueNotifications(issues) {
  if (!Array.isArray(issues)) return []

  const list = []
  const closedByOrder = new Map()

  for (const issue of issues) {
    if (issue.status === 'awaiting_customer') {
      list.push({
        id: `issue-offer-${issue.issue_id}`,
        orderId: issue.order_id,
        priority: 1,
        tone: 'restricted',
        icon: 'alert',
        title: `Cafeteria responded to Order #${issue.order_id} issue`,
        text: `${issue.item_name}: Tap to review the cafeteria's offer and confirm.`,
        cta: 'Review & confirm in My orders',
      })
    } else if (issue.status === 'under_review' && issue.refund_status === 'pending') {
      list.push({
        id: `issue-refund-${issue.issue_id}`,
        orderId: issue.order_id,
        priority: 3,
        tone: 'warning',
        icon: 'payment',
        title: `Refund processing for Order #${issue.order_id}`,
        text: `₱${Number(issue.refund_amount || 0).toFixed(2)} refund is being processed for ${issue.item_name}.`,
        cta: 'View issue details',
      })
    } else if (issue.status === 'resolved' || issue.status === 'rejected') {
      const updated = issue.updated_at ? new Date(issue.updated_at).getTime() : 0
      const recent = Number.isFinite(updated) && Date.now() - updated < 24 * 60 * 60 * 1000
      if (recent) {
        const entry = closedByOrder.get(issue.order_id) || {
          orderId: issue.order_id,
          count: 0,
          latestId: issue.issue_id,
          itemName: issue.item_name,
          allResolved: true,
        }
        entry.count += 1
        if (issue.status !== 'resolved') entry.allResolved = false
        closedByOrder.set(issue.order_id, entry)
      }
    }
  }

  for (const entry of closedByOrder.values()) {
    list.push({
      id: `issue-done-order-${entry.orderId}-${entry.count}`,
      orderId: entry.orderId,
      priority: 5,
      tone: 'warning',
      icon: entry.allResolved ? 'ready' : 'alert',
      title:
        entry.count > 1
          ? `Order #${entry.orderId}: ${entry.count} issues ${entry.allResolved ? 'resolved' : 'updated'}`
          : `Order #${entry.orderId} issue ${entry.allResolved ? 'resolved' : 'updated'}`,
      text: `${entry.itemName} — tap to view the outcome.`,
      cta: 'View in My orders',
    })
  }

  return list
}

function buildOrderNotifications(orders) {
  if (!Array.isArray(orders)) return []

  const list = []

  for (const order of orders) {
    const queueLabel = order.queueNumber ? `Queue #${order.queueNumber}` : order.reference
    const mealText = summarizeItems(order.items)

    if (order.resolutionStatus === 'open') {
      list.push({
        id: `order-res-${order.id}`,
        orderId: order.id,
        priority: 1,
        tone: 'restricted',
        icon: 'alert',
        title: `Action needed on ${order.reference}`,
        text: 'Your scheduled pickup needs a new choice or refund request.',
        cta: 'Choose an option in My orders',
      })
      continue
    }

    if (order.status === 'ready') {
      list.push({
        id: `order-ready-${order.id}`,
        orderId: order.id,
        priority: 2,
        tone: 'ready',
        icon: 'ready',
        title: `${order.reference} is ready for pickup!`,
        text: `${queueLabel} · ${mealText}. Pick up your meal at the cafeteria counter.`,
        cta: 'View order & queue number',
      })
      continue
    }

    if (order.paymentStatus === 'manual_review') {
      list.push({
        id: `order-review-${order.id}`,
        orderId: order.id,
        priority: 3,
        tone: 'warning',
        icon: 'payment',
        title: `${order.reference} payment under review`,
        text: 'Cafeteria staff are verifying your payment details.',
        cta: 'Check status in My orders',
      })
      continue
    }

    if (order.resolutionStatus === 'refund_requested') {
      list.push({
        id: `order-refund-${order.id}`,
        orderId: order.id,
        priority: 4,
        tone: 'info',
        icon: 'payment',
        title: `Refund requested for ${order.reference}`,
        text: 'Removed from the kitchen queue. Staff are processing your manual refund.',
        cta: 'View refund status',
      })
      continue
    }

    if (order.status === 'preparing') {
      list.push({
        id: `order-prep-${order.id}`,
        orderId: order.id,
        priority: 5,
        tone: 'info',
        icon: 'preparing',
        title: `${order.reference} is being prepared`,
        text: `${queueLabel} · ${mealText}. We'll notify you once it's ready for pickup.`,
        cta: 'Track in My orders',
      })
      continue
    }

    if (order.status === 'pending' && order.paymentStatus === 'pending') {
      list.push({
        id: `order-unpaid-${order.id}`,
        orderId: order.id,
        priority: 6,
        tone: 'warning',
        icon: 'payment',
        title: `${order.reference} is awaiting payment`,
        text: `${mealText} · Payment has not been confirmed yet.`,
        cta: 'View or cancel in My orders',
      })
    }
  }

  return list.sort((a, b) => a.priority - b.priority)
}

function OrderNotifIcon({ kind }) {
  if (kind === 'ready') return <PackageCheck size={19} strokeWidth={2} />
  if (kind === 'preparing') return <Flame size={19} strokeWidth={2} />
  if (kind === 'payment') return <CreditCard size={19} strokeWidth={2} />
  return <AlertTriangle size={19} strokeWidth={2} />
}

function getDismissedStorageKey(user) {
  return `queu:dismissed-notifs:${user?.user_id || user?.email || 'student'}`
}

function readDismissedIds(storageKey) {
  try {
    const raw = localStorage.getItem(storageKey)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeDismissedIds(storageKey, ids) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(ids.slice(-200)))
  } catch {
    // ignore storage quota errors
  }
}

const BUBBLE_ROTATE_MS = 5000

function isSessionExpiredError(err) {
  const message = String(err?.message || err || '')
  return /session.*expired|please log in|unauthorized|invalid.*token|token.*expired/i.test(message)
}

function isTokenExpiredClientSide() {
  try {
    const token = localStorage.getItem('token')
    if (!token) return true
    const parts = token.split('.')
    if (parts.length !== 3) return false
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(base64))
    if (typeof payload?.exp === 'number' && payload.exp * 1000 <= Date.now()) {
      return true
    }
    return false
  } catch {
    return false
  }
}

function buildSessionExpiredBubble() {
  return {
    notifId: 'session-expired',
    isSessionExpired: true,
    eyebrow: 'Session expired',
    title: 'Your session has expired',
    text: 'Please sign in again to continue receiving live order updates.',
    cta: 'Sign in again',
    orderId: null,
    targetPage: 'login',
  }
}

function buildBubbleItemFromNotif(notif, eyebrow = 'New update') {
  return {
    notifId: notif.id,
    eyebrow,
    title: notif.title,
    text: notif.text,
    cta: notif.cta || 'View in My orders',
    orderId: notif.orderId || null,
    targetPage: 'orders',
  }
}

function buildPenaltyBubbleItem(penalty, penaltyId, eyebrow = 'Account alert') {
  if (!penalty || !penaltyId) return null
  const restriction = penalty.active_restriction || null
  const recentCount = penalty.recent_no_show_count || 0
  const threshold = penalty.offense_threshold || 3
  const windowDays = penalty.offense_window_days || 30
  const restrictionDays = penalty.restriction_days || 7

  return {
    notifId: penaltyId,
    isPenalty: true,
    eyebrow,
    title: restriction
      ? 'Ordering is paused on your account'
      : 'Please pick up your orders on time',
    text: restriction
      ? `Paused until ${formatDateTime(restriction.ends_at)} (${recentCount} uncollected ${recentCount === 1 ? 'order' : 'orders'} in the last ${windowDays} days).`
      : `You have ${recentCount} of ${threshold} allowed no-shows in the last ${windowDays} days. Reaching ${threshold} pauses ordering for ${restrictionDays} days.`,
    cta: 'View violation details & penalties',
    orderId: null,
    targetPage: 'orders',
  }
}

function buildUnpaidViolationBubbleItem(unpaidCount, unpaidId, eyebrow = 'Violation warning') {
  if (!unpaidCount || !unpaidId) return null
  return {
    notifId: unpaidId,
    isPenalty: true,
    eyebrow,
    title: 'Unpaid order violation warning',
    text: `You left ${unpaidCount} ${unpaidCount === 1 ? 'order' : 'orders'} unpaid past the end of the day. Unpaid orders are automatically cancelled.`,
    cta: 'View violation details',
    orderId: null,
    targetPage: 'orders',
  }
}

export default function NotificationBell({ user, onNavigate }) {
  const storageKey = getDismissedStorageKey(user)
  const [status, setStatus] = useState(null)
  const [orders, setOrders] = useState([])
  const [issues, setIssues] = useState([])
  const [dismissedState, setDismissedState] = useState(() => ({
    key: storageKey,
    ids: readDismissedIds(storageKey),
  }))
  const dismissedIds =
    dismissedState.key === storageKey ? dismissedState.ids : readDismissedIds(storageKey)
  const [open, setOpen] = useState(false)
  const [ringing, setRinging] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [bubbleState, setBubbleState] = useState(null)
  const wrapRef = useRef(null)
  const ringTimerRef = useRef(null)
  const prevIdsRef = useRef(null)
  const prevCountRef = useRef(null)
  const sessionNotifiedRef = useRef(false)
  const dismissedIdsRef = useRef(dismissedIds)
  const [liveKey, setLiveKey] = useState(0)

  useEffect(() => {
    dismissedIdsRef.current = dismissedIds
  }, [dismissedIds])

  const dismissNotification = useCallback(
    (notifId) => {
      if (!notifId) return
      setDismissedState((prev) => {
        const base = prev.key === storageKey ? prev.ids : readDismissedIds(storageKey)
        if (base.includes(notifId)) return { key: storageKey, ids: base }
        const next = [...base, notifId].slice(-200)
        dismissedIdsRef.current = next
        writeDismissedIds(storageKey, next)
        return { key: storageKey, ids: next }
      })
    },
    [storageKey],
  )

  const showBubbleQueue = useCallback((items) => {
    if (!Array.isArray(items) || items.length === 0) {
      setBubbleState(null)
      return
    }
    setBubbleState({ items, index: 0 })
  }, [])

  useEffect(() => {
    if (!bubbleState || open) return

    const timer = setTimeout(() => {
      setBubbleState((current) => {
        if (!current) return null
        if (current.index + 1 < current.items.length) {
          return { ...current, index: current.index + 1 }
        }
        return null
      })
    }, BUBBLE_ROTATE_MS)

    return () => clearTimeout(timer)
  }, [bubbleState, open])

  const isStudent = Boolean(user && user.role === 'student')

  // Reload the moment a live order update (or a reconnect) arrives, instead
  // of waiting for the next poll.
  useLiveRefresh(() => setLiveKey((key) => key + 1), { delay: 300 })

  const triggerRing = useCallback(() => {
    setRinging(false)
    requestAnimationFrame(() => {
      setRinging(true)
    })
    if (ringTimerRef.current) {
      clearTimeout(ringTimerRef.current)
    }
    ringTimerRef.current = setTimeout(() => {
      setRinging(false)
    }, 520)
  }, [])

  useEffect(() => {
    if (!isStudent) {
      return
    }

    let active = true
    let controller = null

    function markSessionExpired() {
      setSessionExpired(true)
      if (!sessionNotifiedRef.current) {
        sessionNotifiedRef.current = true
        triggerRing()
        showBubbleQueue([buildSessionExpiredBubble()])
      }
    }

    async function loadNotifications() {
      if (isTokenExpiredClientSide()) {
        markSessionExpired()
        return
      }
      if (controller) controller.abort()
      controller = new AbortController()

      const [penaltyResult, ordersResult, issuesResult] = await Promise.allSettled([
        apiRequest('/orders/penalty-status', { method: 'GET', signal: controller.signal }),
        getOrders(undefined, controller.signal),
        getMyIssues(),
      ])

      if (!active) return

      const expiredFromApi = [penaltyResult, ordersResult, issuesResult].some(
        (result) => result.status === 'rejected' && isSessionExpiredError(result.reason),
      )

      if (expiredFromApi) {
        markSessionExpired()
        return
      }

      if (sessionNotifiedRef.current) {
        sessionNotifiedRef.current = false
      }
      setSessionExpired(false)

      const nextPenalty = penaltyResult.status === 'fulfilled' ? penaltyResult.value : null
      const nextOrders =
        ordersResult.status === 'fulfilled' && Array.isArray(ordersResult.value)
          ? ordersResult.value
          : null
      const nextIssues =
        issuesResult.status === 'fulfilled' && Array.isArray(issuesResult.value?.issues)
          ? issuesResult.value.issues
          : null

      if (nextPenalty) setStatus(nextPenalty)
      if (nextOrders) setOrders(nextOrders)
      if (nextIssues) setIssues(nextIssues)

      const dismissedSet = new Set(dismissedIdsRef.current)
      const nextPenaltyId =
        nextPenalty && (nextPenalty.active_restriction || nextPenalty.recent_no_show_count > 0)
          ? `penalty:${nextPenalty.active_restriction ? nextPenalty.active_restriction.ends_at : 'warn'}:${nextPenalty.recent_no_show_count || 0}`
          : null
      const penaltyCount = nextPenaltyId && !dismissedSet.has(nextPenaltyId) ? 1 : 0
      const nextUnpaidCount = nextPenalty?.unpaid_violation_count || 0
      const nextUnpaidId = nextUnpaidCount > 0 ? `unpaid-violation:${nextUnpaidCount}` : null
      const unpaidAlertCount = nextUnpaidId && !dismissedSet.has(nextUnpaidId) ? 1 : 0
      const orderNotifs = nextOrders ? buildOrderNotifications(nextOrders) : []
      const issueNotifs = nextIssues ? buildIssueNotifications(nextIssues) : []
      const allLiveNotifs = [...issueNotifs, ...orderNotifs]
        .filter((item) => !dismissedSet.has(item.id))
        .sort((a, b) => a.priority - b.priority)
      const totalNow = penaltyCount + unpaidAlertCount + allLiveNotifs.length
      const nextIdSet = new Set(allLiveNotifs.map((item) => item.id))

      if (prevIdsRef.current === null) {
        prevIdsRef.current = nextIdSet
        try {
          const userEmail = String(user?.email || '').trim().toLowerCase()
          const greetKey = `queu:bell-greeted:${user?.user_id || userEmail || 'student'}`
          let pendingGreeting = null
          const rawPending = sessionStorage.getItem('queu:pending-greeting')
          if (rawPending) {
            try {
              const parsed = JSON.parse(rawPending)
              if (!parsed?.email || parsed.email === userEmail) {
                pendingGreeting = parsed
                sessionStorage.removeItem('queu:pending-greeting')
              }
            } catch {
              sessionStorage.removeItem('queu:pending-greeting')
            }
          }

          const shouldGreet = Boolean(pendingGreeting) || !sessionStorage.getItem(greetKey)
          if (shouldGreet) {
            sessionStorage.setItem(greetKey, '1')
            const firstName = user?.fname || 'there'
            const isNewAccount = pendingGreeting?.type === 'new'
            const greetEyebrow = isNewAccount
              ? `Welcome, ${firstName}!`
              : `Welcome back, ${firstName}!`
            const queue = []
            if (penaltyCount > 0) {
              const penaltyBubble = buildPenaltyBubbleItem(nextPenalty, nextPenaltyId, greetEyebrow)
              if (penaltyBubble) queue.push(penaltyBubble)
            }
            if (unpaidAlertCount > 0) {
              const unpaidBubble = buildUnpaidViolationBubbleItem(nextUnpaidCount, nextUnpaidId, greetEyebrow)
              if (unpaidBubble) queue.push(unpaidBubble)
            }
            for (const item of allLiveNotifs) {
              queue.push(buildBubbleItemFromNotif(item, greetEyebrow))
            }
            if (queue.length === 0) {
              queue.push({
                notifId: null,
                eyebrow: greetEyebrow,
                title: isNewAccount ? 'Your account is ready' : 'You are all caught up',
                text: isNewAccount
                  ? 'Browse the cafeteria menu and place your first order anytime.'
                  : 'Order updates and cafeteria replies will pop up right here.',
                cta: 'Browse menu',
                orderId: null,
                targetPage: 'menu',
              })
            }
            showBubbleQueue(queue)
            triggerRing()
          }
        } catch {
          // ignore storage errors
        }
      } else {
        const brandNewItems = allLiveNotifs.filter((item) => !prevIdsRef.current.has(item.id))
        prevIdsRef.current = nextIdSet
        if (brandNewItems.length > 0) {
          triggerRing()
          const queue = []
          if (penaltyCount > 0) {
            const penaltyBubble = buildPenaltyBubbleItem(nextPenalty, nextPenaltyId, 'Account alert')
            if (penaltyBubble) queue.push(penaltyBubble)
          }
          for (const item of allLiveNotifs) {
            queue.push(buildBubbleItemFromNotif(item, 'New update'))
          }
          showBubbleQueue(queue)
        } else if (prevCountRef.current !== null && totalNow > prevCountRef.current) {
          triggerRing()
          if (penaltyCount > 0 || unpaidAlertCount > 0) {
            const queue = []
            if (penaltyCount > 0) {
              const penaltyBubble = buildPenaltyBubbleItem(nextPenalty, nextPenaltyId, 'Account alert')
              if (penaltyBubble) queue.push(penaltyBubble)
            }
            if (unpaidAlertCount > 0) {
              const unpaidBubble = buildUnpaidViolationBubbleItem(nextUnpaidCount, nextUnpaidId, 'Violation warning')
              if (unpaidBubble) queue.push(unpaidBubble)
            }
            for (const item of allLiveNotifs) {
              queue.push(buildBubbleItemFromNotif(item, 'Update'))
            }
            showBubbleQueue(queue)
          }
        }
      }
      prevCountRef.current = totalNow
    }

    loadNotifications()

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadNotifications()
      }
    }, POLL_INTERVAL_MS)

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        loadNotifications()
      }
    }

    window.addEventListener('focus', loadNotifications)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      active = false
      if (controller) controller.abort()
      clearInterval(intervalId)
      window.removeEventListener('focus', loadNotifications)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [isStudent, user?.user_id, user?.email, user?.fname, triggerRing, showBubbleQueue, liveKey])

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event) {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    const unregister = registerModal('notif-dropdown', () => setOpen(false))

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      unregister()
    }
  }, [open])

  const isSuspended = Boolean(status?.active_restriction)

  useEffect(() => {
    if (!isSuspended) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [isSuspended])

  useEffect(() => {
    if (!detailOpen || isSuspended) return

    const opener = document.activeElement
    const unregister = registerModal('notif-detail-modal', () => setDetailOpen(false))
    return () => {
      unregister()
      if (opener instanceof HTMLElement) {
        opener.focus()
      }
    }
  }, [detailOpen, isSuspended])

  useEffect(() => {
    return () => {
      if (ringTimerRef.current) {
        clearTimeout(ringTimerRef.current)
      }
    }
  }, [])

  if (!isStudent) {
    return null
  }

  const restriction = status?.active_restriction || null
  const recentCount = status?.recent_no_show_count || 0
  const unpaidViolationCount = status?.unpaid_violation_count || 0
  const threshold = status?.offense_threshold || 3
  const windowDays = status?.offense_window_days || 30
  const restrictionDays = status?.restriction_days || 7
  const history = Array.isArray(status?.history) ? status.history : []
  const unpaidViolations = Array.isArray(status?.unpaid_violations) ? status.unpaid_violations : []

  const dismissedSet = new Set(dismissedIds)
  const penaltyNotifId =
    Boolean(restriction) || recentCount > 0
      ? `penalty:${restriction ? restriction.ends_at : 'warn'}:${recentCount}`
      : null
  const unpaidNotifId = unpaidViolationCount > 0 ? `unpaid-violation:${unpaidViolationCount}` : null
  const hasPenaltyAlert = Boolean(penaltyNotifId) && !dismissedSet.has(penaltyNotifId)
  const hasUnpaidAlert = Boolean(unpaidNotifId) && !dismissedSet.has(unpaidNotifId)
  const orderNotifications = [
    ...buildIssueNotifications(issues),
    ...buildOrderNotifications(orders),
  ]
    .filter((notif) => !dismissedSet.has(notif.id))
    .sort((a, b) => a.priority - b.priority)
  const totalCount =
    (sessionExpired ? 1 : 0) +
    (hasPenaltyAlert ? 1 : 0) +
    (hasUnpaidAlert ? 1 : 0) +
    orderNotifications.length
  const hasReadyOrder = orderNotifications.some((n) => n.tone === 'ready')
  const hasUrgentOrder = sessionExpired || orderNotifications.some((n) => n.tone === 'restricted')

  const badgeText = totalCount > 9 ? '9+' : totalCount > 0 ? String(totalCount) : ''
  const progressPercent = Math.min(100, Math.round((recentCount / Math.max(1, threshold)) * 100))

  const bellToneClass =
    restriction || hasUrgentOrder
      ? 'notif-bell-btn--restricted'
      : hasReadyOrder
        ? 'notif-bell-btn--ready'
        : totalCount > 0
          ? 'notif-bell-btn--warning'
          : ''

  const badgeToneClass =
    restriction || hasUrgentOrder
      ? 'notif-bell-badge notif-bell-badge--restricted'
      : hasReadyOrder
        ? 'notif-bell-badge notif-bell-badge--ready'
        : 'notif-bell-badge'

  const activeBubble =
    bubbleState && bubbleState.items[bubbleState.index]
      ? bubbleState.items[bubbleState.index]
      : null

  function handleToggle() {
    setBubbleState(null)
    triggerRing()
    setOpen((prev) => !prev)
  }

  function handleOpenDetail(dismissPenalty = false, dismissNotifId = null) {
    if (dismissPenalty && penaltyNotifId) {
      dismissNotification(penaltyNotifId)
    }
    if (dismissNotifId) {
      dismissNotification(dismissNotifId)
    }
    setOpen(false)
    setDetailOpen(true)
  }

  function handleSignInAgain() {
    setOpen(false)
    setBubbleState(null)
    try {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
    } catch {
      // ignore storage errors
    }
    if (typeof window !== 'undefined') {
      window.location.assign('/login')
    } else {
      onNavigate?.('login')
    }
  }

  function handleOpenOrder(orderId, notifId = null) {
    if (notifId) {
      dismissNotification(notifId)
    }
    setOpen(false)
    requestOrderFocus(orderId)
    onNavigate?.('orders')
  }

  return (
    <>
      <div className="notif-bell-wrap" ref={wrapRef}>
        <button
          type="button"
          className={[
            'notif-bell-btn',
            open ? 'notif-bell-btn--open' : '',
            bellToneClass,
            ringing ? 'notif-bell-btn--ringing' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-label={
            totalCount > 0
              ? `Notifications: ${totalCount} active ${totalCount === 1 ? 'alert' : 'alerts'}`
              : 'Notifications'
          }
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={handleToggle}
        >
          <Bell size={18} strokeWidth={2} className="notif-bell-icon" aria-hidden="true" />
          {totalCount > 0 && (
            <span className={badgeToneClass} aria-hidden="true">
              {badgeText}
            </span>
          )}
        </button>

        {activeBubble && !open && (
          <div className="notif-bell-popup" role="status" aria-live="polite">
            <button
              key={activeBubble.notifId || bubbleState.index}
              type="button"
              className="notif-bell-popup-body"
              onClick={() => {
                const targetOrderId = activeBubble.orderId
                const targetNotifId = activeBubble.notifId
                const targetPage = activeBubble.targetPage || 'orders'
                const isPenaltyBubble = Boolean(activeBubble.isPenalty)
                const isExpiredBubble = Boolean(activeBubble.isSessionExpired)
                setBubbleState(null)
                if (isExpiredBubble) {
                  handleSignInAgain()
                } else if (isPenaltyBubble) {
                  handleOpenDetail(false, targetNotifId)
                } else if (targetOrderId) {
                  handleOpenOrder(targetOrderId, targetNotifId)
                } else {
                  if (targetNotifId) dismissNotification(targetNotifId)
                  onNavigate?.(targetPage)
                }
              }}
            >
              <span className="notif-bell-popup-eyebrow">
                {activeBubble.eyebrow}
                {bubbleState.items.length > 1
                  ? ` · ${bubbleState.index + 1} of ${bubbleState.items.length}`
                  : ''}
              </span>
              <strong className="notif-bell-popup-title">{activeBubble.title}</strong>
              <span className="notif-bell-popup-text">{activeBubble.text}</span>
              <span className="notif-bell-popup-cta">
                {activeBubble.cta}
                <ChevronRight size={13} strokeWidth={2.4} aria-hidden="true" />
              </span>
            </button>
            <button
              type="button"
              className="notif-bell-popup-close"
              onClick={() => setBubbleState(null)}
              aria-label="Dismiss notification"
            >
              <X size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        )}

        {open && (
          <div className="notif-dropdown" role="region" aria-label="Account notifications">
            <div className="notif-dropdown-header">
              <span>Notifications</span>
              <span
                className={
                  restriction || hasUrgentOrder
                    ? 'notif-status-pill notif-status-pill--restricted'
                    : hasReadyOrder
                      ? 'notif-status-pill notif-status-pill--ready'
                      : totalCount > 0
                        ? 'notif-status-pill notif-status-pill--warning'
                        : 'notif-status-pill notif-status-pill--clear'
                }
              >
                {sessionExpired
                  ? 'Session expired'
                  : restriction
                    ? 'Restricted'
                    : hasUrgentOrder
                      ? 'Action needed'
                      : hasReadyOrder
                        ? 'Order ready'
                        : totalCount > 0
                          ? `${totalCount} ${totalCount === 1 ? 'update' : 'updates'}`
                          : 'All clear'}
              </span>
            </div>

            <div className="notif-dropdown-body">
              {totalCount > 0 ? (
                <div className="notif-list">
                  {sessionExpired && (
                    <button
                      type="button"
                      className="notif-item notif-item--restricted"
                      onClick={handleSignInAgain}
                    >
                      <span className="notif-item-icon" aria-hidden="true">
                        <ShieldAlert size={19} strokeWidth={2} />
                      </span>
                      <span className="notif-item-content">
                        <strong>Your session has expired</strong>
                        <span className="notif-item-text">
                          Please sign in again to keep receiving live order updates and manage your
                          orders.
                        </span>
                        <span className="notif-item-cta">
                          Sign in again
                          <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
                        </span>
                      </span>
                    </button>
                  )}

                  {hasPenaltyAlert && (
                    <button
                      type="button"
                      className={
                        restriction
                          ? 'notif-item notif-item--restricted'
                          : 'notif-item notif-item--warning'
                      }
                      onClick={() => handleOpenDetail(true)}
                    >
                      <span className="notif-item-icon" aria-hidden="true">
                        {restriction ? (
                          <ShieldAlert size={19} strokeWidth={2} />
                        ) : (
                          <AlertTriangle size={19} strokeWidth={2} />
                        )}
                      </span>
                      <span className="notif-item-content">
                        <strong>
                          {restriction
                            ? 'Ordering is paused on your account'
                            : 'Please pick up your orders on time'}
                        </strong>
                        <span className="notif-item-text">
                          {restriction
                            ? `Paused until ${formatDateTime(restriction.ends_at)} (${recentCount} uncollected ${recentCount === 1 ? 'order' : 'orders'} in the last ${windowDays} days).`
                            : `You have ${recentCount} of ${threshold} allowed no-shows in the last ${windowDays} days. Reaching ${threshold} pauses ordering for ${restrictionDays} days.`}
                        </span>
                        <span className="notif-item-cta">
                          View violation details & penalties
                          <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
                        </span>
                      </span>
                    </button>
                  )}

                  {hasUnpaidAlert && (
                    <button
                      type="button"
                      className="notif-item notif-item--warning"
                      onClick={() => handleOpenDetail(false, unpaidNotifId)}
                    >
                      <span className="notif-item-icon" aria-hidden="true">
                        <AlertTriangle size={19} strokeWidth={2} />
                      </span>
                      <span className="notif-item-content">
                        <strong>Unpaid order violation warning</strong>
                        <span className="notif-item-text">
                          You left {unpaidViolationCount}{' '}
                          {unpaidViolationCount === 1 ? 'order' : 'orders'} unpaid past the end of
                          the day. Unpaid orders are automatically cancelled. Please complete
                          payment promptly.
                        </span>
                        <span className="notif-item-cta">
                          View violation details
                          <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
                        </span>
                      </span>
                    </button>
                  )}

                  {orderNotifications.map((notif) => (
                    <button
                      key={notif.id}
                      type="button"
                      className={`notif-item notif-item--${notif.tone}`}
                      onClick={() => handleOpenOrder(notif.orderId, notif.id)}
                    >
                      <span className="notif-item-icon" aria-hidden="true">
                        <OrderNotifIcon kind={notif.icon} />
                      </span>
                      <span className="notif-item-content">
                        <strong>{notif.title}</strong>
                        <span className="notif-item-text">{notif.text}</span>
                        <span className="notif-item-cta">
                          {notif.cta}
                          <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="notif-empty">
                  <CheckCircle2
                    size={24}
                    strokeWidth={1.8}
                    className="notif-empty-icon"
                    aria-hidden="true"
                  />
                  <strong>You&apos;re all caught up</strong>
                  <p>No active order alerts, pickup warnings, or account penalties.</p>
                </div>
              )}

              {!hasPenaltyAlert && (
                <div className="notif-dropdown-footer">
                  <button
                    type="button"
                    className="notif-policy-link"
                    onClick={() => handleOpenDetail(false)}
                  >
                    {recentCount > 0 || history.length > 0
                      ? 'View violation details & policy'
                      : 'View pickup & penalty policy'}
                    <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {(detailOpen || isSuspended) &&
        createPortal(
          <div
            className={`notif-modal-backdrop${isSuspended ? ' notif-modal-backdrop--lockout' : ''}`}
            role="presentation"
            onClick={(event) => {
              if (!isSuspended && event.target === event.currentTarget) {
                setDetailOpen(false)
              }
            }}
          >
            <div
              className="notif-modal"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="notif-modal-title"
            >
              <div className="notif-modal-header">
                <div>
                  <p className="notif-modal-eyebrow">
                    {isSuspended ? 'Account Suspended' : 'Account Standing'}
                  </p>
                  <h2 id="notif-modal-title">
                    {isSuspended ? 'Access Temporarily Suspended' : 'Violations & Penalties'}
                  </h2>
                </div>
                {!isSuspended && (
                  <button
                    type="button"
                    className="notif-modal-close"
                    aria-label="Close violations and penalties dialog"
                    onClick={() => setDetailOpen(false)}
                  >
                    <X size={18} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="notif-modal-body">
                <section
                  className={
                    restriction
                      ? 'notif-summary-card notif-summary-card--restricted'
                      : recentCount > 0
                        ? 'notif-summary-card notif-summary-card--warning'
                        : 'notif-summary-card notif-summary-card--clear'
                  }
                >
                  <div className="notif-summary-top">
                    <span className="notif-summary-icon" aria-hidden="true">
                      {restriction ? (
                        <ShieldAlert size={22} strokeWidth={2} />
                      ) : recentCount > 0 ? (
                        <AlertTriangle size={22} strokeWidth={2} />
                      ) : (
                        <CheckCircle2 size={22} strokeWidth={2} />
                      )}
                    </span>
                    <div>
                      <h3>
                        {restriction
                          ? 'Your account is temporarily suspended'
                          : recentCount > 0
                            ? 'Pickup warning active'
                            : 'Account in good standing'}
                      </h3>
                      <p>
                        {restriction
                          ? `You committed ${recentCount} of ${threshold} allowed no-show violations within ${windowDays} days. You cannot browse the site or place orders until ${formatDateTime(restriction.ends_at)}.`
                          : recentCount > 0
                            ? `You have ${recentCount} of ${threshold} allowed no-shows in the last ${windowDays} days.`
                            : `You have 0 no-shows in the last ${windowDays} days.`}
                      </p>
                    </div>
                  </div>

                  <div className="notif-meter">
                    <div className="notif-meter-labels">
                      <span>No-show strikes ({windowDays}-day window)</span>
                      <strong>
                        {recentCount} / {threshold}
                      </strong>
                    </div>
                    <div
                      className="notif-meter-track"
                      role="progressbar"
                      aria-valuenow={recentCount}
                      aria-valuemin={0}
                      aria-valuemax={threshold}
                    >
                      <div
                        className={
                          restriction || recentCount >= threshold
                            ? 'notif-meter-fill notif-meter-fill--restricted'
                            : 'notif-meter-fill'
                        }
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>

                  {restriction && (
                    <div className="notif-restriction-box">
                      <div>
                        <span>Penalty reason</span>
                        <strong>{restriction.reason}</strong>
                      </div>
                      <div>
                        <span>Paused from</span>
                        <strong>{formatDateTime(restriction.starts_at)}</strong>
                      </div>
                      <div>
                        <span>Ordering resumes</span>
                        <strong>{formatDateTime(restriction.ends_at)}</strong>
                      </div>
                    </div>
                  )}
                </section>

                <section className="notif-rules-section">
                  <h3>Offense Penalties</h3>
                  <div className="notif-rules-grid">
                    <div className="notif-rule-card">
                      <span className="notif-rule-badge notif-rule-badge--warning">
                        {threshold > 2 ? `1st – ${threshold - 1}nd Offense` : 'Before Threshold'}
                      </span>
                      <strong>Warning Notice</strong>
                      <p>
                        Recorded as a no-show violation within the rolling {windowDays}-day window.
                        Ordering remains available, but additional no-shows count toward a pause.
                      </p>
                    </div>
                    <div className="notif-rule-card">
                      <span className="notif-rule-badge notif-rule-badge--restricted">
                        {threshold} Offenses in {windowDays} Days
                      </span>
                      <strong>{restrictionDays}-Day Ordering Pause</strong>
                      <p>
                        New meal orders are blocked for {restrictionDays} days. Previously
                        uncollected paid orders are subject to cafeteria disposal policy.
                      </p>
                    </div>
                  </div>
                </section>

                <section className="notif-history-section">
                  <div className="notif-history-heading">
                    <h3>Recorded Violations</h3>
                    <span>
                      {history.length + unpaidViolations.length}{' '}
                      {history.length + unpaidViolations.length === 1 ? 'record' : 'records'}
                    </span>
                  </div>

                  {history.length === 0 && unpaidViolations.length === 0 ? (
                    <p className="notif-history-empty">
                      No violations have been recorded on your account.
                    </p>
                  ) : (
                    <ul className="notif-history-list">
                      {unpaidViolations.map((item) => (
                        <li key={`unpaid-${item.violation_id}`} className="notif-history-item">
                          <div className="notif-history-top">
                            <div>
                              <strong>Order #{item.order_id}</strong>
                              <span className="notif-violation-type">
                                Unpaid order (Auto-cancelled at end of day)
                              </span>
                            </div>
                            <span className="notif-penalty-tag notif-penalty-tag--warning">
                              Warning issued
                            </span>
                          </div>
                          <div className="notif-history-meta">
                            <span>
                              <Calendar size={13} aria-hidden="true" />
                              Order date: {formatDate(item.order_date)}
                            </span>
                            <span>
                              <Clock size={13} aria-hidden="true" />
                              Recorded: {formatDateTime(item.recorded_at)}
                            </span>
                          </div>
                        </li>
                      ))}
                      {history.map((item) => {
                        const isRestrictedResult = item.policy_result === 'restricted'
                        return (
                          <li key={item.no_show_id} className="notif-history-item">
                            <div className="notif-history-top">
                              <div>
                                <strong>
                                  Order #{item.order_id}
                                  {item.queue_number ? ` · Queue #${item.queue_number}` : ''}
                                </strong>
                                <span className="notif-violation-type">
                                  Uncollected order (No-show)
                                </span>
                              </div>
                              <span
                                className={
                                  isRestrictedResult
                                    ? 'notif-penalty-tag notif-penalty-tag--restricted'
                                    : 'notif-penalty-tag notif-penalty-tag--warning'
                                }
                              >
                                {isRestrictedResult
                                  ? `Offense #${item.offense_count} · ${restrictionDays}-day pause`
                                  : `Offense #${item.offense_count} · Warning issued`}
                              </span>
                            </div>

                            <div className="notif-history-meta">
                              <span>
                                <Calendar size={13} aria-hidden="true" />
                                Order date: {formatDate(item.order_date)}
                              </span>
                              <span>
                                <Clock size={13} aria-hidden="true" />
                                Recorded: {formatDateTime(item.recorded_at)}
                              </span>
                              <span
                                className={
                                  item.counts_toward_policy
                                    ? 'notif-window-tag notif-window-tag--active'
                                    : 'notif-window-tag'
                                }
                              >
                                {item.counts_toward_policy
                                  ? `Active in ${windowDays}-day window`
                                  : 'Expired'}
                              </span>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              </div>

              <div className={`notif-modal-footer${isSuspended ? ' notif-modal-footer--lockout' : ''}`}>
                {isSuspended ? (
                  <>
                    <p className="notif-lockout-note">
                      Browsing and ordering are disabled until your suspension is lifted.
                    </p>
                    <button
                      type="button"
                      className="notif-modal-done"
                      onClick={handleSignInAgain}
                    >
                      Log out
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="notif-modal-done"
                    onClick={() => setDetailOpen(false)}
                  >
                    Close
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
