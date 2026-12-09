// Lets a notification ask the Order history page to show one specific order.
// The request is kept until the page has used it, so it works whether the
// page is already open or is opened right after the click.
const FOCUS_EVENT = 'queu:focus-order'

let pendingOrderId = null

export function requestOrderFocus(orderId) {
  const id = Number(orderId)
  if (!Number.isSafeInteger(id) || id < 1) return

  pendingOrderId = id
  window.dispatchEvent(new CustomEvent(FOCUS_EVENT, { detail: id }))
}

export function peekOrderFocus() {
  return pendingOrderId
}

export function clearOrderFocus(orderId) {
  if (pendingOrderId === orderId) pendingOrderId = null
}

export function onOrderFocusRequest(handler) {
  function listener(event) {
    handler(event.detail)
  }

  window.addEventListener(FOCUS_EVENT, listener)
  return () => window.removeEventListener(FOCUS_EVENT, listener)
}
