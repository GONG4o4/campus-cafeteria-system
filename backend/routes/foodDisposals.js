// Food disposal for no-show orders (issue #98). Rules: services/foodDisposal.js.
//
//   GET  /api/staff/food-disposals?status=pending|discarded   list + waste totals
//   POST /api/staff/food-disposals/:orderId/discard           body { "confirm_discarded": true }
//
// Staff and super admins can view. Only cafeteria staff can confirm, and a
// confirmed record cannot be changed through the API.
const express = require('express')
const pool = require('../db')
const { authenticateToken, requireRole } = require('../middleware/authMiddleware')
const { listDisposals, getWasteSummary, confirmDiscarded } = require('../services/foodDisposal')
const { runInTransaction } = require('../utils/transaction')

const router = express.Router()

function parseId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null
  const id = Number(value)
  return Number.isSafeInteger(id) && id <= 2147483647 ? id : null
}

router.get(
  '/food-disposals',
  authenticateToken,
  requireRole('cafeteria_staff', 'super_admin'),
  async (req, res) => {
    const status = req.query.status === undefined ? 'pending' : req.query.status

    if (status !== 'pending' && status !== 'discarded') {
      return res.status(400).json({ message: 'Status must be pending or discarded.' })
    }

    try {
      const [disposals, summary] = await Promise.all([
        listDisposals(pool, status),
        getWasteSummary(pool),
      ])

      return res.json({ status, disposals, summary })
    } catch (error) {
      console.error('Food disposal list failed:', error.message)
      return res.status(500).json({ message: 'Unable to load food disposal records.' })
    }
  }
)

router.post(
  '/food-disposals/:orderId/discard',
  authenticateToken,
  requireRole('cafeteria_staff'),
  async (req, res) => {
    const orderId = parseId(req.params.orderId)

    if (orderId === null) {
      return res.status(400).json({ message: 'Invalid order ID.' })
    }

    // Staff confirm that they have physically thrown the food away.
    // The staff member always comes from the login, never from the body.
    const body = req.body

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => key !== 'confirm_discarded') ||
      body.confirm_discarded !== true
    ) {
      return res.status(400).json({
        message: 'Confirm that the food was thrown away by sending { "confirm_discarded": true }.',
      })
    }

    try {
      const result = await runInTransaction(pool, async (client) => {
        const outcome = await confirmDiscarded(client, orderId, req.user.user_id)
        return { commit: !outcome.error, value: outcome }
      })

      if (result.error) {
        return res.status(result.error.status).json({ message: result.error.message })
      }

      return res.json({
        message: 'Food recorded as discarded.',
        disposal: result.disposal,
      })
    } catch (error) {
      console.error('Confirm food discarded failed:', error.message)
      return res.status(500).json({ message: 'Unable to record the food disposal. Please try again.' })
    }
  }
)

module.exports = router
