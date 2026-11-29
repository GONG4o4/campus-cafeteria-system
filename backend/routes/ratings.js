// Food ratings API (issue #95). Rules: services/ratings.js. Table: migration 011.
//
//   GET    /api/ratings/summary                               public averages per menu item
//   GET    /api/ratings/mine                                  the customer's own ratings
//   PUT    /api/ratings/orders/:orderId/items/:menuItemId     rate or change a rating { "rating": 1-5 }
//   DELETE /api/ratings/orders/:orderId/items/:menuItemId     remove the customer's rating
const express = require("express");
const pool = require("../db");
const { authenticateToken, requireRole } = require("../middleware/authMiddleware");
const {
    isValidRating,
    parseId,
    saveRating,
    removeRating,
    getMyRatings,
    getRatingSummary
} = require("../services/ratings");

const router = express.Router();

// Reads and checks :orderId and :menuItemId. Sends a 400 and returns null if invalid.
function readIds(req, res) {
    const orderId = parseId(req.params.orderId);
    const menuItemId = parseId(req.params.menuItemId);

    if (orderId === null || menuItemId === null) {
        res.status(400).json({ message: "Invalid order or menu item ID." });
        return null;
    }

    return { orderId, menuItemId };
}

router.get("/summary", async (req, res) => {
    try {
        const items = await getRatingSummary(pool);
        return res.json({ items });
    } catch (error) {
        console.error("Rating summary failed:", error.message);
        return res.status(500).json({ message: "Unable to load ratings." });
    }
});

router.get("/mine", authenticateToken, requireRole("student"), async (req, res) => {
    try {
        const ratings = await getMyRatings(pool, req.user.user_id);
        return res.json({ ratings });
    } catch (error) {
        console.error("My ratings failed:", error.message);
        return res.status(500).json({ message: "Unable to load your ratings." });
    }
});

router.put(
    "/orders/:orderId/items/:menuItemId",
    authenticateToken,
    requireRole("student"),
    async (req, res) => {
        const ids = readIds(req, res);
        if (!ids) return;

        const body = req.body;

        if (
            !body ||
            typeof body !== "object" ||
            Array.isArray(body) ||
            Object.keys(body).some((key) => key !== "rating") ||
            !isValidRating(body.rating)
        ) {
            return res.status(400).json({
                message: "Send a rating from 1 to 5 whole stars, for example { \"rating\": 4 }."
            });
        }

        try {
            const result = await saveRating(pool, req.user.user_id, ids.orderId, ids.menuItemId, body.rating);

            if (result.error) {
                return res.status(result.error.status).json({ message: result.error.message });
            }

            return res.json({ rating: result.rating });
        } catch (error) {
            console.error("Saving rating failed:", error.message);
            return res.status(500).json({ message: "Unable to save your rating. Please try again." });
        }
    }
);

router.delete(
    "/orders/:orderId/items/:menuItemId",
    authenticateToken,
    requireRole("student"),
    async (req, res) => {
        const ids = readIds(req, res);
        if (!ids) return;

        try {
            const removed = await removeRating(pool, req.user.user_id, ids.orderId, ids.menuItemId);

            if (!removed) {
                return res.status(404).json({ message: "You have not rated this meal for this order." });
            }

            return res.json({ message: "Your rating was removed." });
        } catch (error) {
            console.error("Removing rating failed:", error.message);
            return res.status(500).json({ message: "Unable to remove your rating. Please try again." });
        }
    }
);

module.exports = router;
