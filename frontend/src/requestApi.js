import { API_ORIGIN } from './apiConfig'
const API_URL = `${API_ORIGIN}/api`

export async function apiRequest(path, method = 'GET', body) {
  const token = localStorage.getItem('token')

  if (!token) {
    throw new Error('Please log in first.')
  }

  let resolvedMethod = 'GET'
  let resolvedSignal
  if (method && typeof method === 'object') {
    resolvedMethod = method.method || 'GET'
    resolvedSignal = method.signal
  } else if (typeof method === 'string') {
    resolvedMethod = method
  }

  const options = {
    method: resolvedMethod,
    headers: { Authorization: `Bearer ${token}` },
    ...(resolvedSignal ? { signal: resolvedSignal } : {}),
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

export function getSalesStats(period) {
  return apiRequest(`/staff/stats?period=${period}`)
}

export function getPickupSlots() {
  return apiRequest('/orders/pickup-slots')
}

export function chooseOrderResolution(orderId, body) {
  return apiRequest(`/orders/${orderId}/resolution`, 'POST', body)
}

export function getStaffResolutions() {
  return apiRequest('/staff/resolutions')
}

export function resolveStaffOrder(orderId, body) {
  return apiRequest(`/staff/orders/${orderId}/resolution`, 'POST', body)
}

export function closePaymentReview(paymentId) {
  return apiRequest(`/staff/payments/${paymentId}/review-resolution`, 'POST', { confirm_refund_done: true })
}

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

export function setMealFeatured(id, isFeatured) {
  return apiRequest(`/menu/${id}/featured`, 'PATCH', { is_featured: isFeatured })
}

export function getMyRatings() {
  return apiRequest('/ratings/mine')
}

export function saveFoodRating(orderId, menuItemId, rating, comment = '') {
  return apiRequest(`/ratings/orders/${orderId}/items/${menuItemId}`, 'PUT', {
    rating,
    comment: typeof comment === 'string' ? comment.trim() : '',
  })
}

export function removeFoodRating(orderId, menuItemId) {
  return apiRequest(`/ratings/orders/${orderId}/items/${menuItemId}`, 'DELETE')
}

export function getFoodDisposals(status) {
  return apiRequest(`/staff/food-disposals?status=${status}`)
}

export function confirmFoodDiscarded(orderId) {
  return apiRequest(`/staff/food-disposals/${orderId}/discard`, 'POST', { confirm_discarded: true })
}

export function getIssueDeadlines() {
  return apiRequest('/order-issues/deadlines')
}

export function getMyIssues() {
  return apiRequest('/order-issues/mine')
}

export function reportOrderIssue(orderId, report) {
  return apiRequest(`/order-issues/orders/${orderId}`, 'POST', report)
}

export function answerIssueOffer(issueId, answer) {
  return apiRequest(`/order-issues/${issueId}/response`, 'POST', { answer })
}

export function getStaffIssues(view) {
  return apiRequest(`/staff/order-issues?view=${view}`)
}

export function applyIssueAction(issueId, action) {
  return apiRequest(`/staff/order-issues/${issueId}/actions`, 'POST', action)
}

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

// The signed-in user's own account (Account settings page).
export function getMyAccount() {
  return apiRequest('/auth/me')
}

export function updateMyAccount(details) {
  return apiRequest('/auth/me', 'PUT', details)
}

export function changeMyPassword(currentPassword, newPassword) {
  return apiRequest('/auth/me/password', 'PUT', {
    current_password: currentPassword,
    new_password: newPassword,
  })
}
