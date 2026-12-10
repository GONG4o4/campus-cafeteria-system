const express = require("express");
const pool = require("../db");
const { authenticateToken, requireRole } = require("../middleware/authMiddleware");
const { createPaymentRequest, getPaymentRequest } = require("../services/hitpay");
const { buildPaymentReturnUrl } = require("../services/paymentLink");
const { verifyLatestPayment } = require("../services/paymentVerify");
const { resolveOrder } = require("../services/orderResolution");
const { runInTransaction } = require("../utils/transaction");
const { notifyOrderChanged } = require("../services/orderEvents");
const { findActiveRestriction, getPenaltySummary, getPolicy, cancelExpiredUnpaidOrders } = require("../services/noShow");
const { UNPAID_WINDOW_MINUTES, getTodaySlots, checkScheduledPickup } = require("../services/pickupSchedule");

const router = express.Router();

const MAX_UNPAID_ORDERS = 2;
let cancellationReasonReady = false;

async function ensureCancellationReasonColumn(db) {
    if (cancellationReasonReady) return;
    await db.query(`
        ALTER TABLE public.orders
        ADD COLUMN IF NOT EXISTS cancellation_reason TEXT
    `);
    cancellationReasonReady = true;
}

const orderSelect = `
    SELECT o.order_id, o.queue_number, o.status, o.total_amount, o.order_date,
           TO_CHAR((o.ordered_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS ordered_at,
           o.pickup_type,
           TO_CHAR(o.scheduled_pickup_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS') AS scheduled_pickup_at,
           o.resolution_reason,
           o.resolution_status,
           o.resolution_outcome,
           TO_CHAR(o.requested_pickup_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS') AS requested_pickup_at,
           COALESCE((
               SELECT p.status
               FROM payments p
               WHERE p.order_id = o.order_id
               ORDER BY p.payment_id DESC
               LIMIT 1
           ), 'unpaid') AS payment_status,
           -- Latest payment, for the customer's receipt. Once a payment is
           -- paid, updated_at only changes again if it is refunded.
           (
               SELECT json_build_object(
                   'reference_number', p.reference_number,
                   'payment_request_id', p.checkout_session_id,
                   'amount', p.amount,
                   'received_amount', p.received_amount,
                   'currency', p.currency,
                   'status', p.status,
                   'updated_at', TO_CHAR((p.updated_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS.MS')
               )
               FROM payments p
               WHERE p.order_id = o.order_id
               ORDER BY p.payment_id DESC
               LIMIT 1
           ) AS payment,
           COALESCE((
               SELECT json_agg(json_build_object(
                   'order_item_id', i.order_item_id,
                   'menu_item_id', i.menu_item_id,
                   'name', m.name,
                   'quantity', i.quantity,
                   'unit_price', i.unit_price,
                   'subtotal', i.subtotal
               ) ORDER BY i.order_item_id)
               FROM order_items i
               JOIN menu_items m ON m.menu_item_id = i.menu_item_id
               WHERE i.order_id = o.order_id
           ), '[]'::json) AS items
    FROM orders o
    WHERE o.user_id = $1`;

router.get("/", authenticateToken, requireRole("student"), async (req, res) => {
    try {
        await cancelExpiredUnpaidOrders(pool, req.user.user_id);
        const result = await pool.query(
            `${orderSelect} ORDER BY o.ordered_at DESC, o.order_id DESC`,
            [req.user.user_id]
        );

        return res.json(result.rows);
    } catch (error) {
        console.error("Order history failed:", error.message);
        return res.status(500).json({
            message: "Unable to load your orders. Please try again."
        });
    }
});

router.get("/no-show-policy", authenticateToken, requireRole("student"), async (req, res) => {
    try {
        const policy = await getPolicy(pool);
        return res.json(policy);
    } catch (error) {
        console.error("No-show policy failed:", error.message);
        return res.status(500).json({
            message: "Unable to load the pickup policy. Please try again."
        });
    }
});

router.get("/pickup-slots", authenticateToken, requireRole("student"), async (req, res) => {
    try {
        const data = await getTodaySlots(pool);
        return res.json(data);
    } catch (error) {
        console.error("Pickup slots failed:", error.message);
        return res.status(500).json({
            message: "Unable to load pickup times. Please try again."
        });
    }
});

router.get("/penalty-status", authenticateToken, requireRole("student"), async (req, res) => {
    try {
        const summary = await getPenaltySummary(pool, req.user.user_id);
        return res.json(summary);
    } catch (error) {
        console.error("Penalty status failed:", error.message);
        return res.status(500).json({
            message: "Unable to load your account status. Please try again."
        });
    }
});

router.get("/:id", authenticateToken, requireRole("student"), async (req, res) => {
    const id = Number(req.params.id);

    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || id > 2147483647) {
        return res.status(400).json({ message: "Invalid order ID" });
    }

    try {
        const result = await pool.query(
            `${orderSelect} AND o.order_id = $2`,
            [req.user.user_id, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Order not found" });
        }

        return res.json(result.rows[0]);
    } catch (error) {
        console.error("Order details failed:", error.message);
        return res.status(500).json({
            message: "Unable to load this order. Please try again."
        });
    }
});

router.post("/:id/verify-payment", authenticateToken, requireRole("student"), async (req, res) => {
    const id = Number(req.params.id);

    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || id > 2147483647) {
        return res.status(400).json({ message: "Invalid order ID" });
    }

    try {
        const verified = await verifyLatestPayment(id, req.user.user_id);

        if (!verified.found) {
            return res.status(404).json({ message: "Payment not found for this order" });
        }

        const result = verified.outcome;

        if (result === "pending") {
            return res.json({ payment_status: "pending" });
        }

        if (result === "paid" || result === "already_paid") {
            return res.json({ payment_status: "paid" });
        }

        if (result === "paid_needs_resolution") {
            return res.json({ payment_status: "paid", resolution_status: "open" });
        }

        if (result === "manual_review" || result === "already_handled") {
            return res.json({ payment_status: "manual_review" });
        }

        if (result !== "not_found") {
            return res.json({ payment_status: result });
        }

        return res.status(400).json({ message: "Payment could not be confirmed" });
    } catch (error) {
        console.error("Payment verify failed:", error.message);
        return res.status(500).json({ message: "Unable to check payment status. Please try again." });
    }
});

// Sends an unpaid order back to its existing HitPay payment page, for a
// customer who left HitPay (for example with the Back button) before paying.
// No new payment request is created, so the order cannot be charged twice.
router.post("/:id/resume-payment", authenticateToken, requireRole("student"), async (req, res) => {
    const id = Number(req.params.id);

    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || id > 2147483647) {
        return res.status(400).json({ message: "Invalid order ID" });
    }

    try {
        const result = await pool.query(
            `SELECT o.status AS order_status,
                    o.resolution_status,
                    o.ordered_at >= CURRENT_TIMESTAMP - make_interval(mins => $3) AS within_window,
                    p.checkout_session_id,
                    p.status AS payment_status
             FROM orders o
             LEFT JOIN LATERAL (
                 SELECT checkout_session_id, status
                 FROM payments
                 WHERE order_id = o.order_id
                 ORDER BY payment_id DESC
                 LIMIT 1
             ) p ON TRUE
             WHERE o.order_id = $1 AND o.user_id = $2`,
            [id, req.user.user_id, UNPAID_WINDOW_MINUTES]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Order not found" });
        }

        const order = result.rows[0];

        if (
            order.order_status !== "pending" ||
            order.resolution_status !== null ||
            order.payment_status !== "pending" ||
            !order.checkout_session_id
        ) {
            return res.status(409).json({
                message: "This order is no longer waiting for payment. Refresh your orders to see its status."
            });
        }

        if (!order.within_window) {
            return res.status(409).json({
                message: `The ${UNPAID_WINDOW_MINUTES}-minute payment time for this order has run out. Please cancel it and place a new order.`,
                code: "PAYMENT_WINDOW_EXPIRED"
            });
        }

        const hitpayPayment = await getPaymentRequest(order.checkout_session_id);

        // Paid on HitPay but not recorded yet (missed webhook): record it now.
        if (hitpayPayment.status === "completed") {
            const verified = await verifyLatestPayment(id, req.user.user_id);
            return res.json({ already_paid: true, payment_status: verified.outcome });
        }

        const url = typeof hitpayPayment.url === "string" ? hitpayPayment.url : "";

        if (hitpayPayment.status !== "pending" || !/^https:\/\//i.test(url)) {
            return res.status(409).json({
                message: "This payment link is no longer available. Please cancel this order and place a new one.",
                code: "PAYMENT_LINK_UNAVAILABLE"
            });
        }

        return res.json({ checkout_url: url });
    } catch (error) {
        console.error("Resume payment failed:", error.message);
        return res.status(500).json({ message: "Unable to reopen the payment page. Please try again." });
    }
});

router.post("/:id/resolution", authenticateToken, requireRole("student"), async (req, res) => {
    const id = Number(req.params.id);

    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || id > 2147483647) {
        return res.status(400).json({ message: "Invalid order ID" });
    }

    const body = req.body;

    if (!body || typeof body !== "object" || Array.isArray(body) ||
        typeof body.choice !== "string" ||
        Object.keys(body).some((key) => key !== "choice" && key !== "time")) {
        return res.status(400).json({ message: "Invalid request." });
    }

    try {
        const outcome = await runInTransaction(pool, async (client) => {
            const result = await resolveOrder(
                client,
                id,
                { userId: req.user.user_id, role: "student" },
                { choice: body.choice, time: body.time }
            );

            return { commit: !result.error, value: result };
        });

        if (outcome.error) {
            return res.status(outcome.error.status).json({ message: outcome.error.message });
        }

        notifyOrderChanged(id, {
            actorUserId: req.user.user_id,
            requeued: Boolean(outcome.outcome) && outcome.outcome !== "refunded",
        });

        return res.json(outcome);
    } catch (error) {
        console.error("Order resolution failed:", error.message);
        return res.status(500).json({ message: "Unable to save your choice. Please try again." });
    }
});

const toCents = (price) => {
     const [whole, fraction = ""] = String(price).trim().split(".");
     return BigInt(whole) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, "0"));
};

const toAmount = (cents) => {
    return `${cents /100n}.${String(cents % 100n).padStart(2, "0")}`;
};

router.post("/", authenticateToken, requireRole("student"), async (req, res) => {
    const items = req.body?.items;

    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
        return res.status(400).json({
            message: "Invalid or empty cart"
            });
        }

        if (req.body?.acknowledge_no_show_policy !== true) {
            return res.status(400).json({
                message: "Please confirm that you have read the pickup and no-show policy before placing your order.",
                code: "NO_SHOW_POLICY_NOT_ACKNOWLEDGED"
            });
        }

        const pickup = req.body?.pickup === undefined ? { type: "asap" } : req.body.pickup;

        if (!pickup || typeof pickup !== "object" || !["asap", "scheduled"].includes(pickup.type)) {
            return res.status(400).json({
                message: "Choose ASAP or a scheduled pickup time.",
                code: "INVALID_PICKUP"
            });
        }

        const expectedTotalRaw = req.body?.expected_total;
        if (
            expectedTotalRaw !== undefined &&
            !/^\d{1,10}(\.\d{1,2})?$/.test(String(expectedTotalRaw).trim())
        ) {
            return res.status(400).json({
                message: "Invalid expected order total",
                code: "INVALID_EXPECTED_TOTAL"
            });
        }

        const seenIds = new Set();

        for (const item of items) {
            if (!item || !Number.isInteger(item.menu_item_id) || item.menu_item_id <= 0 || item.menu_item_id > 2147483647 || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100 || seenIds.has(item.menu_item_id)
                ) {
                    return res.status(400).json({
                         message: "Invalid menu item ID or quantity"
                         });
                    }
                seenIds.add(item.menu_item_id);
            }

        let createdOrder = null;

        try {
            const txOutcome = await runInTransaction(pool, async (client) => {
                const restriction = await findActiveRestriction(client, req.user.user_id);

                if (restriction) {
                    return {
                        commit: false,
                        value: {
                            error: {
                                status: 403,
                                body: {
                                    message: `Your account cannot place orders until ${restriction.ends_at} because of uncollected orders.`,
                                    code: "ORDERING_RESTRICTED",
                                    restriction: restriction
                                }
                            }
                        }
                    };
                }

                await client.query(
                    "SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE",
                    [req.user.user_id]
                );

                const unpaidResult = await client.query(
                    `SELECT COUNT(*)::int AS count
                     FROM orders o
                     WHERE o.user_id = $1
                       AND o.status = 'pending'
                       AND o.ordered_at >= CURRENT_TIMESTAMP - make_interval(mins => $2)
                       AND NOT EXISTS (
                           SELECT 1 FROM payments p
                           WHERE p.order_id = o.order_id AND p.status = 'paid'
                       )`,
                    [req.user.user_id, UNPAID_WINDOW_MINUTES]
                );

                if (unpaidResult.rows[0].count >= MAX_UNPAID_ORDERS) {
                    return {
                        commit: false,
                        value: {
                            error: {
                                status: 429,
                                body: {
                                    message: `You already have ${MAX_UNPAID_ORDERS} unpaid orders. Please complete payment in your open HitPay tab or cancel an unpaid order in Order History before placing a new order.`,
                                    code: "TOO_MANY_UNPAID_ORDERS"
                                }
                            }
                        }
                    };
                }

                let scheduledAt = null;

                if (pickup.type === "scheduled") {
                    const check = await checkScheduledPickup(client, pickup.time);

                    if (check.error) {
                        return {
                            commit: false,
                            value: {
                                error: {
                                    status: check.full ? 409 : 400,
                                    body: {
                                        message: check.error,
                                        code: check.full ? "PICKUP_SLOT_FULL" : "INVALID_PICKUP_TIME"
                                    }
                                }
                            }
                        };
                    }

                    scheduledAt = check.scheduledAt;
                }

                const ids = items.map((item) => item.menu_item_id);
                const menuResult = await client.query(
                    `SELECT menu_item_id, price, is_available, name
                    FROM menu_items
                    WHERE menu_item_id = ANY($1::int[])
                    ORDER BY menu_item_id
                    FOR SHARE`,
                    [ids]
                );
                const menuMap = new Map(
                    menuResult.rows.map((item) => [item.menu_item_id, item])
                );
                let totalCents = 0n;
                const orderItems = [];
                const unavailableNames = [];
                let missingItem = false;

                for (const item of items) {
                    const menuItem = menuMap.get(item.menu_item_id);
                    if (!menuItem) {
                        missingItem = true;
                        continue;
                    }
                    if (!menuItem.is_available) {
                        unavailableNames.push(menuItem.name);
                        continue;
                    }

                    const unitCents = toCents(menuItem.price);
                    const subtotalCents = unitCents * BigInt(item.quantity);

                    totalCents += subtotalCents;

                    orderItems.push({
                        menu_item_id: item.menu_item_id,
                        name: menuItem.name,
                        quantity: item.quantity,
                        unit_price: toAmount(unitCents),
                        subtotal: toAmount(subtotalCents)
                    });
                }

                if (missingItem || unavailableNames.length > 0) {
                    const message = unavailableNames.length > 0
                        ? `${unavailableNames.join(", ")} ${unavailableNames.length === 1 ? "is" : "are"} currently unavailable.`
                        : "Menu item does not exist or is unavailable";
                    return {
                        commit: false,
                        value: {
                            error: {
                                status: 400,
                                body: { message, code: "ITEM_UNAVAILABLE" }
                            }
                        }
                    };
                }

                if (totalCents <= 0n) {
                    return {
                        commit: false,
                        value: {
                            error: {
                                status: 400,
                                body: { message: "Order total must be greater than zero" }
                            }
                        }
                    };
                }

                if (totalCents > 9999999999n) {
                    return {
                        commit: false,
                        value: {
                            error: {
                                status: 400,
                                body: { message: "Order total exceeds the allowed amount" }
                            }
                        }
                    };
                }

                if (expectedTotalRaw !== undefined && toCents(expectedTotalRaw) !== totalCents) {
                    return {
                        commit: false,
                        value: {
                            error: {
                                status: 409,
                                body: {
                                    message: `Menu prices were updated. Your new order total is ₱${toAmount(totalCents)}. Please review the updated total and try again.`,
                                    code: "PRICE_CHANGED",
                                    total_amount: toAmount(totalCents)
                                }
                            }
                        }
                    };
                }

                const dateResult = await client.query(
                    `SELECT TO_CHAR(
                        (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date, 'YYYY-MM-DD') AS order_date`
                );

                const orderDate = dateResult.rows[0].order_date;

                const policy = await getPolicy(client);

                const orderResult = await client.query(
                    `INSERT INTO orders (user_id, total_amount, order_date, no_show_ack_at, no_show_policy_version,
                                         pickup_type, scheduled_pickup_at)
                    VALUES ($1, $2, $3, CURRENT_TIMESTAMP, $4, $5, $6)
                    RETURNING order_id, status, total_amount, order_date`,
                    [
                        req.user.user_id, toAmount(totalCents), orderDate, policy.policy_version,
                        pickup.type, scheduledAt
                    ]
                );

                const order = orderResult.rows[0];

                for (const item of orderItems) {
                    await client.query(
                        `INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price, subtotal) VALUES ($1, $2, $3, $4, $5)`,
                        [
                            order.order_id, item.menu_item_id, item.quantity, item.unit_price, item.subtotal
                        ]
                    );
                }

                return { commit: true, value: { order } };
            });

            if (txOutcome.error) {
                return res.status(txOutcome.error.status).json(txOutcome.error.body);
            }

            createdOrder = txOutcome.order;

            const redirectUrl = buildPaymentReturnUrl(createdOrder.order_id);

            const hitpayData = await createPaymentRequest(
                createdOrder.order_id,
                createdOrder.total_amount,
                redirectUrl
            );

            await pool.query(
                `INSERT INTO payments (order_id, checkout_session_id, reference_number, amount, currency, status)
                 VALUES ($1, $2, $3, $4, $5, 'pending')`,
                [
                    createdOrder.order_id,
                    hitpayData.paymentRequestId,
                    hitpayData.referenceNumber,
                    createdOrder.total_amount,
                    hitpayData.currency || process.env.HITPAY_CURRENCY || 'PHP'
                ]
            );

            return res.status(201).json({
                message: "Order created. Please complete payment.",
                order_id: createdOrder.order_id,
                checkout_url: hitpayData.checkoutUrl,
                total_amount: createdOrder.total_amount
            });
        } catch (error) {
            if (createdOrder) {
                try {
                    await pool.query(
                        `UPDATE orders
                         SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
                         WHERE order_id = $1 AND status = 'pending'`,
                        [createdOrder.order_id]
                    );
                } catch (cancelError) {
                    console.error("Compensating order cancel failed:", cancelError.message);
                }
            }

            console.error("Order creation failed: ", error.message);

            return res.status(500).json({
                message: "Failed to create order"
            });
        }
});

router.patch("/:id/cancel", authenticateToken, requireRole("student"), async (req, res) => {
  const id = Number(req.params.id);

  if (
    !/^[1-9]\d*$/.test(req.params.id) ||
    !Number.isSafeInteger(id) ||
    id > 2147483647
  ) {
    return res.status(400).json({ message: "Invalid order ID" });
  }

  try {
    const outcome = await runInTransaction(pool, async (client) => {
      const existing = await client.query(
        `SELECT order_id, status, pickup_type, scheduled_pickup_at, resolution_status
         FROM orders
         WHERE order_id = $1 AND user_id = $2
         FOR UPDATE`,
        [id, req.user.user_id]
      );

      if (existing.rows.length === 0) {
        return { commit: false, value: { error: { status: 404, message: "Order not found" } } };
      }

      const order = existing.rows[0];

      if (order.resolution_status === "refund_requested") {
        return {
          commit: false,
          value: {
            error: {
              status: 409,
              message: "Your refund request has already been sent. Please wait for the cafeteria staff."
            }
          }
        };
      }

      if (order.resolution_status === "open") {
        return {
          commit: false,
          value: {
            error: {
              status: 409,
              message: "This order needs a pickup decision. Choose another time, ASAP or a refund."
            }
          }
        };
      }

      if (order.status !== "pending") {
        return {
          commit: false,
          value: { error: { status: 409, message: "Only pending orders can be cancelled" } }
        };
      }

      const paymentsResult = await client.query(
        `SELECT payment_id, status
         FROM payments
         WHERE order_id = $1
         ORDER BY payment_id DESC
         FOR UPDATE`,
        [id]
      );

      const hasManualReview = paymentsResult.rows.some((row) => row.status === "manual_review");
      if (hasManualReview) {
        return {
          commit: false,
          value: {
            error: {
              status: 409,
              message: "This order's payment is being reviewed by cafeteria staff and cannot be cancelled here."
            }
          }
        };
      }

      await ensureCancellationReasonColumn(client);
      const rawReason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 400) : "";
      const customerReason = rawReason || null;

      const paidPayment = paymentsResult.rows.find((row) => row.status === "paid");

      if (paidPayment) {
        const flagged = await client.query(
          `UPDATE orders
           SET resolution_reason = 'customer_cancelled',
               resolution_status = 'refund_requested',
               cancellation_reason = $2,
               resolution_opened_at = CURRENT_TIMESTAMP,
               requested_pickup_at = CASE WHEN pickup_type = 'scheduled' THEN scheduled_pickup_at END,
               updated_at = CURRENT_TIMESTAMP
           WHERE order_id = $1
           RETURNING order_id, status, resolution_status, resolution_reason, cancellation_reason`,
          [id, customerReason]
        );

        await client.query(
          `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details)
           VALUES ($1, 'order_cancellation_refund_requested', 'order', $2, $3)`,
          [
            req.user.user_id,
            id,
            JSON.stringify({
              payment_id: paidPayment.payment_id,
              pickup_type: order.pickup_type,
              customer_reason: customerReason
            })
          ]
        );

        return {
          commit: true,
          value: {
            message: "Cancellation requested. Your order was removed from the kitchen queue and sent to cafeteria staff for a manual refund.",
            refund_requested: true,
            order: flagged.rows[0]
          }
        };
      }

      const updated = await client.query(
        `UPDATE orders
         SET status = 'cancelled',
             cancellation_reason = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE order_id = $1
         RETURNING order_id, status, cancellation_reason`,
        [id, customerReason]
      );

      await client.query(
        `UPDATE payments
         SET status = 'cancelled',
             updated_at = CURRENT_TIMESTAMP
         WHERE order_id = $1
           AND status IN ('unpaid', 'pending')`,
        [id]
      );

      return {
        commit: true,
        value: {
          message: "Order cancelled successfully",
          refund_requested: false,
          order: updated.rows[0]
        }
      };
    });

    if (outcome.error) {
      return res.status(outcome.error.status).json({ message: outcome.error.message });
    }

    notifyOrderChanged(id, { actorUserId: req.user.user_id, previousStatus: "pending" });

    return res.json(outcome);
  } catch (error) {
    console.error("Order cancellation failed:", error.message);

    return res.status(500).json({
      message: "Failed to cancel order"
    });
  }
});

module.exports = router;
