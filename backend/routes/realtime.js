const express = require("express");
const { authenticateToken } = require("../middleware/authMiddleware");
const { openStream } = require("../services/realtime");

const router = express.Router();

// Live order events for the signed-in customer or cafeteria staff member.
// Send the usual "Authorization: Bearer <token>" header; tokens are never
// accepted in the URL, so they do not end up in proxy or access logs.
router.get("/orders", authenticateToken, openStream);

module.exports = router;
