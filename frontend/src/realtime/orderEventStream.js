// One shared live connection to GET /api/realtime/orders for the signed-in
// customer or cafeteria staff member. It reads the Server-Sent Events stream
// with fetch (so the token goes in the Authorization header, never the URL),
// reconnects with backoff, drops duplicate events, and tells subscribers to
// refetch from the REST API after every reconnect so nothing is missed.
import { API_ORIGIN } from '../apiConfig'

const STREAM_URL = `${API_ORIGIN}/api/realtime/orders`
const ORDER_EVENTS = new Set(['order.confirmed', 'order.ready', 'order.status_changed'])
const MAX_SEEN = 300
const MIN_DELAY = 1000
const MAX_DELAY = 30000
const STALE_AFTER = 60000

const listeners = new Set()
const statusListeners = new Set()
const seen = new Set()

let state = 'idle' // idle | connecting | live | reconnecting | offline | unavailable
let controller = null
let retryTimer = null
let staleTimer = null
let attempt = 0
let session = null
let hasConnectedBefore = false

function setState(next) {
  if (state === next) return
  state = next
  statusListeners.forEach((listener) => listener(state))
}

function emit(event) {
  listeners.forEach((listener) => {
    try {
      listener(event)
    } catch (error) {
      console.error('Live order listener failed:', error)
    }
  })
}

function remember(id) {
  if (!id) return true
  if (seen.has(id)) return false
  seen.add(id)
  if (seen.size > MAX_SEEN) {
    seen.delete(seen.values().next().value)
  }
  return true
}

function resetStaleTimer() {
  clearTimeout(staleTimer)
  // The server sends a heartbeat every 25 s; silence for longer means the
  // connection quietly died (sleeping laptop, proxy cut it).
  staleTimer = setTimeout(() => {
    if (controller) controller.abort()
  }, STALE_AFTER)
}

function handleBlock(block) {
  let type = 'message'
  let id = ''
  const data = []

  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '')

    if (field === 'event') type = value
    else if (field === 'id') id = value
    else if (field === 'data') data.push(value)
  }

  if (type === 'ready') {
    const reconnected = hasConnectedBefore
    hasConnectedBefore = true
    attempt = 0
    setState('live')
    emit({ type: 'resync', reconnected })
    return
  }

  if (!ORDER_EVENTS.has(type) || !remember(id)) return

  try {
    emit({ type, id, data: JSON.parse(data.join('\n')) })
  } catch {
    // Ignore a malformed frame; the next resync fixes the view.
  }
}

async function readStream(response, signal) {
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (!signal.aborted) {
    const { value, done } = await reader.read()
    if (done) break

    resetStaleTimer()
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, '\n')

    let end
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      handleBlock(buffer.slice(0, end))
      buffer = buffer.slice(end + 2)
    }
  }
}

function scheduleReconnect() {
  if (!session) return
  clearTimeout(retryTimer)

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setState('offline')
    return
  }

  setState(hasConnectedBefore ? 'reconnecting' : 'connecting')
  const delay = Math.min(MAX_DELAY, MIN_DELAY * 2 ** attempt) * (0.75 + Math.random() * 0.5)
  attempt += 1
  retryTimer = setTimeout(connect, delay)
}

async function connect() {
  if (!session) return

  const token = localStorage.getItem('token')
  if (!token || token !== session.token) {
    stopOrderEvents()
    return
  }

  controller?.abort()
  const current = new AbortController()
  controller = current

  try {
    const response = await fetch(STREAM_URL, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      cache: 'no-store',
      signal: current.signal,
    })

    if (response.status === 401 || response.status === 403) {
      // Expired session or an account without live updates. Pages keep
      // working through the normal REST requests.
      clearTimeout(staleTimer)
      setState('unavailable')
      return
    }

    if (!response.ok || !response.body) {
      throw new Error(`Live updates failed (HTTP ${response.status}).`)
    }

    resetStaleTimer()
    await readStream(response, current.signal)
  } catch {
    // Network error, abort or server restart: fall through to reconnect.
  }

  clearTimeout(staleTimer)
  if (controller === current && session) {
    controller = null
    scheduleReconnect()
  }
}

function handleOnline() {
  if (!session || state === 'live') return
  attempt = 0
  clearTimeout(retryTimer)
  connect()
}

function handleOffline() {
  if (!session) return
  setState('offline')
}

export function startOrderEvents(user) {
  const token = localStorage.getItem('token')
  const key = `${user?.user_id}:${user?.role}:${token}`

  if (!token || !user) {
    stopOrderEvents()
    return
  }

  if (session?.key === key) return

  stopOrderEvents()
  session = { key, token, role: user.role, userId: user.user_id }
  hasConnectedBefore = false
  attempt = 0
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
  setState('connecting')
  connect()
}

export function stopOrderEvents() {
  session = null
  clearTimeout(retryTimer)
  clearTimeout(staleTimer)
  controller?.abort()
  controller = null
  seen.clear()
  window.removeEventListener('online', handleOnline)
  window.removeEventListener('offline', handleOffline)
  setState('idle')
}

export function subscribeToOrderEvents(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function subscribeToStreamState(listener) {
  statusListeners.add(listener)
  return () => statusListeners.delete(listener)
}

export function getStreamState() {
  return state
}

export function getStreamRole() {
  return session?.role || null
}
