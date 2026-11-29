// Small helper for logged-in requests to the backend.
// Sends the saved token and turns error responses into readable messages.
const API_URL = 'http://localhost:3000/api'

export async function apiRequest(path, method = 'GET', body) {
  const token = localStorage.getItem('token')

  if (!token) {
    throw new Error('Please log in first.')
  }

  const options = {
    method,
    headers: { Authorization: `Bearer ${token}` },
  }

  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json'
    options.body = JSON.stringify(body)
  }

  let response

  try {
    response = await fetch(API_URL + path, options)
  } catch {
    throw new Error('Unable to connect to the backend. Make sure it is running.')
  }

  let data

  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (response.status === 401) {
    throw new Error('Your session has expired. Please log in again.')
  }

  if (!response.ok) {
    throw new Error(data?.message || `The request failed (HTTP ${response.status}).`)
  }

  return data
}

// ---- Sales statistics ----
export function getSalesStats(period) {
  return apiRequest(`/staff/stats?period=${period}`)
}

// ---- Scheduled pickup ----
export function getPickupSlots() {
  return apiRequest('/orders/pickup-slots')
}

// ---- Payment resolution (paid orders whose pickup could not be honoured) ----
// Customer: { choice: 'slot', time: '10:30' } | { choice: 'asap' } | { choice: 'refund' }
export function chooseOrderResolution(orderId, body) {
  return apiRequest(`/orders/${orderId}/resolution`, 'POST', body)
}

// Staff: orders waiting for a decision + payments waiting for a manual review.
export function getStaffResolutions() {
  return apiRequest('/staff/resolutions')
}

// Staff: { choice: 'slot', time } | { choice: 'asap' } | { choice: 'refunded', confirm_refund_done: true }
export function resolveStaffOrder(orderId, body) {
  return apiRequest(`/staff/orders/${orderId}/resolution`, 'POST', body)
}

// Staff: the wrong-amount payment was refunded by hand in HitPay.
export function closePaymentReview(paymentId) {
  return apiRequest(`/staff/payments/${paymentId}/review-resolution`, 'POST', { confirm_refund_done: true })
}

// ---- Feedback and reports ----
export function sendFeedback(feedback) {
  return apiRequest('/feedback', 'POST', feedback)
}

export function getMyFeedback() {
  return apiRequest('/feedback/mine')
}

export function getAllFeedback(type, status) {
  return apiRequest(`/feedback?type=${type}&status=${status}`)
}

export function setFeedbackStatus(id, status) {
  return apiRequest(`/feedback/${id}/status`, 'PATCH', { status })
}

// ---- Featured meals ----
export function setMealFeatured(id, isFeatured) {
  return apiRequest(`/menu/${id}/featured`, 'PATCH', { is_featured: isFeatured })
}

// ---- Food ratings (issue #95) ----
export function getMyRatings() {
  return apiRequest('/ratings/mine')
}

export function saveFoodRating(orderId, menuItemId, rating) {
  return apiRequest(`/ratings/orders/${orderId}/items/${menuItemId}`, 'PUT', { rating })
}

export function removeFoodRating(orderId, menuItemId) {
  return apiRequest(`/ratings/orders/${orderId}/items/${menuItemId}`, 'DELETE')
}

// ---- Food disposal for no-show orders (issue #98) ----
// status: 'pending' or 'discarded'
export function getFoodDisposals(status) {
  return apiRequest(`/staff/food-disposals?status=${status}`)
}

export function confirmFoodDiscarded(orderId) {
  return apiRequest(`/staff/food-disposals/${orderId}/discard`, 'POST', { confirm_discarded: true })
}

// ---- Missing / incorrect item reports (issue #101) ----
export function getIssueDeadlines() {
  return apiRequest('/order-issues/deadlines')
}

export function getMyIssues() {
  return apiRequest('/order-issues/mine')
}

// report: { order_item_id, issue_type: 'missing' | 'incorrect', quantity, description? }
export function reportOrderIssue(orderId, report) {
  return apiRequest(`/order-issues/orders/${orderId}`, 'POST', report)
}

// answer: 'accept' or 'decline'
export function answerIssueOffer(issueId, answer) {
  return apiRequest(`/order-issues/${issueId}/response`, 'POST', { answer })
}

export function getStaffIssues(view) {
  return apiRequest(`/staff/order-issues?view=${view}`)
}

// action: { action: 'start_review' | 'offer_replacement' | 'offer_alternative' | 'start_refund' | 'confirm_refund' | 'reject', ... }
export function applyIssueAction(issueId, action) {
  return apiRequest(`/staff/order-issues/${issueId}/actions`, 'POST', action)
}

// The photo file is sent as the request body, like the meal photo upload.
export async function uploadIssuePhoto(issueId, file) {
  const token = localStorage.getItem('token')
  let response

  try {
    response = await fetch(`${API_URL}/order-issues/${issueId}/photos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': file.type },
      body: file,
    })
  } catch {
    throw new Error('Unable to connect to the backend. Make sure it is running.')
  }

  let data
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    throw new Error(data?.message || 'Unable to upload the photo.')
  }

  return data
}

// Photos are private, so they are loaded with the login token and shown from memory.
// Returns a temporary object URL; call URL.revokeObjectURL when done.
export async function loadIssuePhoto(issueId, photoId) {
  const token = localStorage.getItem('token')
  const response = await fetch(`${API_URL}/order-issues/${issueId}/photos/${photoId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!response.ok) {
    throw new Error('Unable to load the photo.')
  }

  return URL.createObjectURL(await response.blob())
}
