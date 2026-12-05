import { API_ORIGIN } from './apiConfig'
function isSafeCheckoutUrl(value) {
  if (typeof value !== 'string' || !value) return false

  try {
    const url = new URL(value)
    if (url.protocol === 'https:') return true
    return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  } catch {
    return false
  }
}

export async function createCheckoutSession(
  items,
  acknowledgedNoShowPolicy,
  pickup = { type: 'asap' },
  expectedTotal,
) {
  if (acknowledgedNoShowPolicy !== true) {
    throw new Error('Please confirm the pickup and no-show policy before placing your order.')
  }

  const token = localStorage.getItem('token')

  if (!token) {
    throw new Error('Please log in before placing your order.')
  }

  const payload = {
    items: items.map((item) => ({
      menu_item_id: item.menu_item_id,
      quantity: item.quantity,
    })),
    acknowledge_no_show_policy: true,
    pickup,
  }

  if (Number.isFinite(expectedTotal)) {
    payload.expected_total = Number(expectedTotal).toFixed(2)
  }

  let response

  try {
    response = await fetch(`${API_ORIGIN}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    })
  } catch (cause) {
    const error = new Error(
      'Could not connect to the backend server. It may have crashed. Check the terminal.',
      { cause },
    )
    error.orderStatusUnknown = true
    throw error
  }

  if (response.status === 401) {
    throw new Error('Your session has expired. Please log in again.')
  }

  let data

  try {
    data = await response.json()
  } catch (cause) {
    const error = new Error(
      'The order service returned an unreadable response. Check the terminal.',
      { cause },
    )
    error.orderStatusUnknown = true
    throw error
  }

  if (!response.ok) {
    throw new Error(data?.message || 'Failed to initialize payment.')
  }

  if (
    response.status !== 201 ||
    !Number.isInteger(data?.order_id) ||
    data.order_id < 1 ||
    !isSafeCheckoutUrl(data?.checkout_url)
  ) {
    const error = new Error(
      'Your checkout session could not be confirmed. Check order history before placing another order.',
    )
    error.orderStatusUnknown = true
    throw error
  }

  return data
}
