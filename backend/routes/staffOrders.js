const express = require('express')
const pool = require('../db')
const {
  authenticateToken,
  requireRole,
} = require('../middleware/authMiddleware')
const { markOrderNoShow, getPenaltySummary, timerStartSql, manilaTimeSql } = require('../services/noShow')
const { isValidPeriod, getSalesStats } = require('../services/salesStats')
const { resolveOrder, resolvePaymentReview, listPendingResolutions } = require('../services/orderResolution')
const { runInTransaction } = require('../utils/transaction')

const router = express.Router()

// When the pickup timer starts for the orders alias `o` (see services/noShow.js).
const timerStart = timerStartSql('o')

const transitions = {
  pending: 'preparing',
  preparing: 'ready',
  ready: 'picked_up',
}

router.use(authenticateToken)

// Super admins can view the staff dashboard, but only staff update orders.
router.get('/orders', requireRole('cafeteria_staff', 'super_admin'), async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        o.order_id,
        o.queue_number,
        TO_CHAR(o.order_date, 'YYYY-MM-DD') AS order_date,
        TO_CHAR(o.ordered_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS ordered_at,
        o.status,
        o.total_amount,
        'paid' AS payment_status,
        TO_CHAR(o.ready_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS ready_at,
        -- Scheduled pickup (issue #96). Times are sent as Asia/Manila time.
        o.pickup_type,
        TO_CHAR(o.scheduled_pickup_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS') AS scheduled_pickup_at,
        TO_CHAR((o.scheduled_pickup_at - make_interval(mins => ps.prep_lead_minutes)) AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS') AS prepare_from,
        -- Decided by the server clock, not the tablet's clock:
        --   upcoming    = not time to prepare yet
        --   prepare_now = within the preparation lead time
        --   late        = pickup time has passed and the order is not ready yet
        CASE
          WHEN o.pickup_type <> 'scheduled' OR o.status NOT IN ('pending', 'preparing') THEN NULL
          WHEN CURRENT_TIMESTAMP >= o.scheduled_pickup_at THEN 'late'
          WHEN CURRENT_TIMESTAMP >= o.scheduled_pickup_at - make_interval(mins => ps.prep_lead_minutes) THEN 'prepare_now'
          ELSE 'upcoming'
        END AS prep_status,
        CASE WHEN o.status = 'ready' THEN
          ${manilaTimeSql(`${timerStart} + make_interval(mins => policy.pickup_window_minutes)`)}
        END AS pickup_deadline,
        CASE WHEN o.status = 'ready' THEN
          ${manilaTimeSql(`${timerStart} + make_interval(mins => policy.pickup_window_minutes + policy.grace_period_minutes)`)}
        END AS no_show_after,
        COALESCE(
          o.status = 'ready' AND CURRENT_TIMESTAMP >= ${timerStart} + make_interval(mins => policy.pickup_window_minutes + policy.grace_period_minutes),
          false
        ) AS can_mark_no_show,
        -- No-show outcome, only for orders marked no-show. No customer
        -- names or contact details are sent, only the penalty result.
        TO_CHAR(ns.recorded_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS no_show_recorded_at,
        ns.offense_count AS no_show_offense_count,
        policy.offense_threshold AS no_show_offense_threshold,
        ns.policy_result AS no_show_policy_result,
        TO_CHAR(cr.ends_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS restriction_ends_at,
        COALESCE((
          SELECT json_agg(
            json_build_object(
              'menu_item_id', oi.menu_item_id,
              'name', mi.name,
              'quantity', oi.quantity,
              'unit_price', oi.unit_price,
              'subtotal', oi.subtotal
            )
            ORDER BY oi.order_item_id
          )
          FROM order_items oi
          JOIN menu_items mi
            ON mi.menu_item_id = oi.menu_item_id
          WHERE oi.order_id = o.order_id
        ), '[]'::json) AS items
      FROM orders o
      LEFT JOIN no_show_policy policy ON policy.policy_id = 1
      LEFT JOIN pickup_settings ps ON ps.setting_id = 1
      LEFT JOIN no_show_records ns ON ns.order_id = o.order_id
      LEFT JOIN customer_restrictions cr ON cr.no_show_id = ns.no_show_id
      WHERE EXISTS (
        SELECT 1 FROM payments p 
        WHERE p.order_id = o.order_id AND p.status = 'paid'
      )
      -- A paid order that is waiting for a pickup decision is NOT in the
      -- preparation queue. It is listed by GET /api/staff/resolutions instead.
      AND (o.resolution_status IS NULL OR o.resolution_status = 'resolved')
      ORDER BY o.order_date DESC, o.queue_number ASC
    `)

    return res.json(result.rows)
  } catch (error) {
    console.error('Staff orders failed:', error.message)

    return res.status(500).json({
      message: 'Unable to load cafeteria orders.',
    })
  }
})

router.patch('/orders/:id/status', requireRole('cafeteria_staff'), async (req, res) => {
  const orderId = Number(req.params.id)

  if (
    !/^[1-9]\d*$/.test(req.params.id) ||
    !Number.isSafeInteger(orderId) ||
    orderId > 2147483647
  ) {
    return res.status(400).json({
      message: 'Invalid order ID.',
    })
  }

  const body = req.body

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    typeof body.status !== 'string' ||
    !Object.values(transitions).includes(body.status)
  ) {
    return res.status(400).json({
      message: 'Invalid status update request.',
    })
  }

  try {
    const existing = await pool.query(
      `SELECT o.status, o.resolution_status, p.status AS payment_status
       FROM orders o
       LEFT JOIN payments p ON p.order_id = o.order_id AND p.status = 'paid'
       WHERE o.order_id = $1
       LIMIT 1`,
      [orderId]
    )

    if (existing.rows.length === 0) {
      return res.status(404).json({
        message: 'Order not found.',
      })
    }

    const currentStatus = existing.rows[0].status
    const paymentStatus = existing.rows[0].payment_status

    if (paymentStatus !== 'paid') {
      return res.status(409).json({
        message: 'Cannot update status. Payment has not been confirmed.',
      })
    }

    // Not in the preparation queue until the customer or staff has decided.
    if (['open', 'refund_requested'].includes(existing.rows[0].resolution_status)) {
      return res.status(409).json({
        message: 'This order is waiting for a pickup decision and is not in the preparation queue.',
      })
    }

    if (transitions[currentStatus] !== body.status) {
      return res.status(409).json({
        message: 'Invalid order status transition.',
      })
    }

    const updated = await pool.query(
      `UPDATE orders
       SET status = $1,
           updated_at = CURRENT_TIMESTAMP,
           ready_at = CASE WHEN $1::varchar = 'ready' THEN CURRENT_TIMESTAMP ELSE ready_at END,
           -- Start of the missing/incorrect item report window (issue #101, migration 013).
           picked_up_at = CASE WHEN $1::varchar = 'picked_up' THEN CURRENT_TIMESTAMP ELSE picked_up_at END
       WHERE order_id = $2
         AND status = $3
         AND (resolution_status IS NULL OR resolution_status = 'resolved')
       RETURNING
         order_id,
         queue_number,
         status,
         total_amount,
         TO_CHAR(order_date, 'YYYY-MM-DD') AS order_date`,
      [body.status, orderId, currentStatus]
    )

    if (updated.rows.length === 0) {
      return res.status(409).json({
        message: 'Order status changed. Refresh and try again.',
      })
    }

    return res.json({
      message: 'Order status updated successfully.',
      order: updated.rows[0],
    })
  } catch (error) {
    console.error('Staff status update failed:', error.message)

    return res.status(500).json({
      message: 'Unable to update order status.',
    })
  }
})

function isValidId(text) {
  const id = Number(text)

  return /^[1-9]\d*$/.test(text) && Number.isSafeInteger(id) && id <= 2147483647
}

// Staff marks a ready order as not collected. Only cafeteria staff can do this.
// The backend checks the deadline and grace period itself.
router.post('/orders/:id/no-show', requireRole('cafeteria_staff'), async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({
      message: 'Invalid order ID.',
    })
  }

  // Staff must confirm that the customer did not collect the order. The
  // confirmation is checked here, not only in the browser. Anything else in
  // the body is rejected. The food is NOT marked as discarded here: it is
  // recorded as 'pending' and staff confirm the disposal later (issue #98).
  const body = req.body

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => key !== 'confirm_no_show')
  ) {
    return res.status(400).json({
      message: 'This request only accepts confirm_no_show.',
    })
  }

  if (body.confirm_no_show !== true) {
    return res.status(400).json({
      message: 'Staff confirmation is required before recording a no-show.',
    })
  }

  const orderId = Number(req.params.id)
  let client

  try {
    client = await pool.connect()
    await client.query('BEGIN')

    const result = await markOrderNoShow(client, orderId, req.user.user_id, { noShowConfirmed: true })

    if (result.error) {
      await client.query('ROLLBACK')

      const response = { message: result.error.message }

      if (result.error.no_show_after) {
        response.no_show_after = result.error.no_show_after
      }

      return res.status(result.error.status).json(response)
    }

    await client.query('COMMIT')

    let message = 'Order marked as a no-show. A warning was recorded for the customer.'

    if (result.restriction) {
      message = 'Order marked as a no-show. The customer is temporarily restricted from ordering.'
    }

    return res.json({
      message,
      order: result.order,
      no_show: result.no_show,
      restriction: result.restriction,
    })
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        console.error('No-show rollback failed:', rollbackError.message)
      }
    }

    console.error('Mark no-show failed:', error.message)

    return res.status(500).json({
      message: 'Unable to mark this order as a no-show.',
    })
  } finally {
    if (client) {
      client.release()
    }
  }
})

// Paid orders that are waiting for a pickup decision, and payments that arrived
// with the wrong amount and wait for a manual review. These are NOT in the
// preparation queue. Staff and super admins can view them.
router.get('/resolutions', requireRole('cafeteria_staff', 'super_admin'), async (req, res) => {
  try {
    return res.json(await listPendingResolutions(pool))
  } catch (error) {
    console.error('Staff resolutions failed:', error.message)

    return res.status(500).json({
      message: 'Unable to load orders that need attention.',
    })
  }
})

// Staff resolve a flagged order for the customer.
//   { "choice": "slot", "time": "10:30" }  another pickup time today
//   { "choice": "asap" }                   normal queue
//   { "choice": "refunded", "confirm_refund_done": true }
//       the refund was already made by hand in the HitPay dashboard
router.post('/orders/:id/resolution', requireRole('cafeteria_staff'), async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid order ID.' })
  }

  const body = req.body

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    typeof body.choice !== 'string' ||
    Object.keys(body).some((key) => !['choice', 'time', 'confirm_refund_done'].includes(key))
  ) {
    return res.status(400).json({ message: 'Invalid request.' })
  }

  if (body.choice === 'refunded' && body.confirm_refund_done !== true) {
    return res.status(400).json({
      message: 'Confirm that the refund was already made in HitPay.',
    })
  }

  try {
    const outcome = await runInTransaction(pool, async (client) => {
      const result = await resolveOrder(
        client,
        Number(req.params.id),
        { userId: req.user.user_id, role: 'cafeteria_staff' },
        { choice: body.choice, time: body.time }
      )

      return { commit: !result.error, value: result }
    })

    if (outcome.error) {
      return res.status(outcome.error.status).json({ message: outcome.error.message })
    }

    return res.json(outcome)
  } catch (error) {
    console.error('Staff resolution failed:', error.message)

    return res.status(500).json({ message: 'Unable to resolve this order.' })
  }
})

// Staff close a payment manual review after refunding the payment by hand in
// HitPay: { "confirm_refund_done": true }
router.post('/payments/:id/review-resolution', requireRole('cafeteria_staff'), async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid payment ID.' })
  }

  const body = req.body

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => key !== 'confirm_refund_done') ||
    body.confirm_refund_done !== true
  ) {
    return res.status(400).json({
      message: 'Confirm that the refund was already made in HitPay.',
    })
  }

  try {
    const outcome = await runInTransaction(pool, async (client) => {
      const result = await resolvePaymentReview(client, Number(req.params.id), req.user.user_id)

      return { commit: !result.error, value: result }
    })

    if (outcome.error) {
      return res.status(outcome.error.status).json({ message: outcome.error.message })
    }

    return res.json(outcome)
  } catch (error) {
    console.error('Payment review failed:', error.message)

    return res.status(500).json({ message: 'Unable to close this payment review.' })
  }
})

// Staff and super admins can look up one customer's no-show history.
router.get('/customers/:id/no-shows', requireRole('cafeteria_staff', 'super_admin'), async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({
      message: 'Invalid customer ID.',
    })
  }

  const customerId = Number(req.params.id)

  try {
    const customer = await pool.query(
      "SELECT user_id FROM users WHERE user_id = $1 AND role = 'student'",
      [customerId]
    )

    if (customer.rows.length === 0) {
      return res.status(404).json({
        message: 'Customer not found.',
      })
    }

    const summary = await getPenaltySummary(pool, customerId)

    return res.json({
      customer_id: customerId,
      ...summary,
    })
  } catch (error) {
    console.error('Customer no-show history failed:', error.message)

    return res.status(500).json({
      message: 'Unable to load no-show history.',
    })
  }
})

// GET /api/staff/stats?period=day|week|month|year
// Sales numbers, trend and top meals. Staff and super admins can view it.
router.get('/stats', requireRole('cafeteria_staff', 'super_admin'), async (req, res) => {
  const period = req.query.period || 'day'

  if (!isValidPeriod(period)) {
    return res.status(400).json({
      message: 'Period must be day, week, month or year.',
    })
  }

  try {
    const stats = await getSalesStats(pool, period)
    return res.json(stats)
  } catch (error) {
    console.error('Sales stats failed:', error.message)

    return res.status(500).json({
      message: 'Unable to load sales statistics.',
    })
  }
})

module.exports = router