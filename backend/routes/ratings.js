const express = require("express");
const pool = require("../db");
const { authenticateToken, requireRole } = require("../middleware/authMiddleware");
const {
    isValidRating,
    cleanComment,
    parseId,
    saveRating,
    removeRating,
    getMyRatings,
    getRatingSummary
} = require("../services/ratings");

const router = express.Router();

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

        const allowedKeys = new Set(["rating", "comment"]);
        const comment = body && typeof body === "object" ? cleanComment(body.comment) : null;

        if (
            !body ||
            typeof body !== "object" ||
            Array.isArray(body) ||
            Object.keys(body).some((key) => !allowedKeys.has(key)) ||
            !isValidRating(body.rating) ||
            comment === undefined
        ) {
            return res.status(400).json({
                message: "Send a rating from 1 to 5 stars and an optional comment (up to 400 characters)."
            });
        }

        try {
            const result = await saveRating(pool, req.user.user_id, ids.orderId, ids.menuItemId, body.rating, comment);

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
