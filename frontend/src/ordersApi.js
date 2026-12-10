import { API_ORIGIN } from './apiConfig'

// The latest payment of an order, as shown on the receipt.
function formatPayment(payment) {
  if (!payment) return null

  let updatedAt = payment.updated_at || null
  if (updatedAt && !/(Z|[+-]\d{2}:\d{2})$/i.test(updatedAt)) {
    updatedAt += '+08:00'
  }

  return {
    referenceNumber: payment.reference_number || null,
    paymentRequestId: payment.payment_request_id || null,
    amount: payment.amount === null || payment.amount === undefined ? null : Number(payment.amount),
    receivedAmount:
      payment.received_amount === null || payment.received_amount === undefined
        ? null
        : Number(payment.received_amount),
    currency: payment.currency || 'PHP',
    status: payment.status,
    updatedAt,
  }
}

function formatOrder(order) {
  let createdAt = order.ordered_at

  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(createdAt)) {
    createdAt += '+08:00'
  }

  return {
    id: order.order_id,
    reference: `Order #${order.order_id}`,
    queueNumber: order.queue_number,
    status: order.status,
    paymentStatus: order.payment_status,
    total: Number(order.total_amount),
    pickupType: order.pickup_type || 'asap',
    scheduledPickupAt: order.scheduled_pickup_at || null,
    resolutionReason: order.resolution_reason || null,
    resolutionStatus: order.resolution_status || null,
    resolutionOutcome: order.resolution_outcome || null,
    requestedPickupAt: order.requested_pickup_at || null,
    payment: formatPayment(order.payment),

    createdAt,
    items: order.items.map((item) => ({
      id: item.order_item_id,
      menuItemId: item.menu_item_id,
      name: item.name,
      quantity: item.quantity,
      price: Number(item.unit_price),
      subtotal: Number(item.subtotal),
    })),
  }
}

export async function getOrders(id, signal) {
  const token = localStorage.getItem('token')
  let url = `${API_ORIGIN}/api/orders`

  if (id) {
    url += `/${id}`
  }
  let response

  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal,
      cache: 'no-store'
    })
  } catch (error) {
    if (error.name === 'AbortError') {
      throw error
    }

    throw new Error(
      'Unable to connect to the backend. Make sure it is running.',
      { cause: error },
    )
  }

  if (response.status === 401) {
    throw new Error('Your session has expired. Please sign in again.')
  }

  const contentType = response.headers.get('content-type') || ''

  if (!contentType.includes('application/json')) {
    if (response.status === 404) {
      throw new Error('Order history is not available on the backend yet.')
    }

    throw new Error('The order service returned an unexpected response. Please try again.')
  }

  let data

  try {
    data = await response.json()
  } catch (error) {
    throw new Error('The order service returned an unreadable response.', {
      cause: error,
    })
  }

  if (!response.ok) {
    throw new Error(data?.message || 'Unable to load orders. Please try again.')
  }

  if (id) {
    if (!data || !Array.isArray(data.items)) {
      throw new Error('The order service returned incomplete order details.')
    }

    return formatOrder(data)
  }

  if (!Array.isArray(data) || data.some((order) => !order || !Array.isArray(order.items))) {
    throw new Error('The order service returned an invalid order list.')
  }

  return data.map(formatOrder)
}

export async function verifyPayment(id) {
  const token = localStorage.getItem('token')

  const response = await fetch(
    `${API_ORIGIN}/api/orders/${id}/verify-payment`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  )

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.message || 'Unable to check payment status')
  }

  return data
}

export async function cancelOrder(id, reason = '') {
  const token = localStorage.getItem('token');

  const response = await fetch(
    `${API_ORIGIN}/api/orders/${id}/cancel`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reason }),
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Unable to cancel order');
  }

  return data;
}

// Gets the HitPay page of an unpaid order again, for a customer who left
// HitPay before paying. Returns { checkout_url } or { already_paid: true }.
export async function resumePayment(id) {
  const token = localStorage.getItem('token')
  let response

  try {
    response = await fetch(`${API_ORIGIN}/api/orders/${id}/resume-payment`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
  } catch (error) {
    throw new Error('Unable to connect to the backend. Make sure it is running.', { cause: error })
  }

  if (response.status === 401) {
    throw new Error('Your session has expired. Please sign in again.')
  }

  let data

  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    throw new Error(data?.message || 'Unable to reopen the payment page. Please try again.')
  }

  if (data?.already_paid) {
    return { alreadyPaid: true }
  }

  let url

  try {
    url = new URL(data?.checkout_url)
  } catch {
    url = null
  }

  if (!url || url.protocol !== 'https:') {
    throw new Error('Unable to reopen the payment page. Please try again.')
  }

  return { checkoutUrl: url.toString() }
}

// Checks a payment from the HitPay return link without a login, using the
// signed order ID the backend put in the link. The customer may have paid on
// their phone, which is not logged in.
export async function checkPaymentReturn(id, sig) {
  let response

  try {
    response = await fetch(`${API_ORIGIN}/api/payment-return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: String(id), sig }),
      cache: 'no-store',
    })
  } catch (error) {
    throw new Error('Unable to connect to the cafeteria system. Please try again.', { cause: error })
  }

  let data

  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok || !data) {
    throw new Error(data?.message || 'Unable to check payment status.')
  }

  return {
    id: data.order_id,
    queueNumber: data.queue_number,
    paymentStatus: data.payment_status,
    total: Number(data.total_amount),
    pickupType: data.pickup_type || 'asap',
    scheduledPickupAt: data.scheduled_pickup_at || null,
    resolutionStatus: data.needs_decision ? 'open' : null,
    guest: true,
  }
}
