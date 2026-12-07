process.on('unhandledRejection', (reason) => {
    console.error('UNHANDLED REJECTION:', reason);
});
process.on('uncaughtException', (err) => {
    console.error('UNCAUGHT EXCEPTION:', err);
});

const express = require("express");
const path = require("path");
const cors = require("cors");
const pool = require("./db");
require("dotenv").config();

const auth = require("./routes/auth");
const authTest = require("./routes/authTest");
const menu = require("./routes/menu");
const orders = require("./routes/orders");
const staffOrders = require("./routes/staffOrders");
const staffAnalytics = require("./routes/staffAnalytics");
const foodDisposals = require("./routes/foodDisposals");
const payments = require("./routes/payments");
const admin = require("./routes/admin");
const feedback = require("./routes/feedback");
const ratings = require("./routes/ratings");
const orderIssues = require("./routes/orderIssues");
const paymentReturn = require("./routes/paymentReturn");

const {
    authenticateToken,
    requireRole
} = require("./middleware/authMiddleware");

const app = express();
app.set("trust proxy", 1);

// Frontend addresses allowed to call this API. Set CORS_ORIGINS to a
// comma-separated list (e.g. your Vercel URL); defaults to CLIENT_URL.
const allowedOrigins = (process.env.CORS_ORIGINS || process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(cors({
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use("/api/payments", express.raw({ type: "application/json" }), payments);

app.use(express.json());

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.use("/api/auth", auth);
app.use("/api/auth", authTest);
app.use("/api/menu", menu);
app.use("/api/orders", orders);
app.use("/api/payment-return", paymentReturn);
app.use("/api/staff", staffOrders);
app.use("/api/staff", staffAnalytics);
app.use("/api/staff", foodDisposals);
app.use("/api/admin", admin);
app.use("/api/feedback", feedback);
app.use("/api/ratings", ratings);
app.use("/api", orderIssues);

app.get("/api/health", (req, res) => {
    res.json({ message: "Backend is working" });
});

app.get("/api/test/protected", authenticateToken, (req, res) => {
    res.json({
        message: "You are Authenticated!!!",
        user: req.user
    });
});

app.get(
    "/api/test/staff-only",
    authenticateToken,
    requireRole("cafeteria_staff"),
    (req, res) => {
        res.json({
            message: "Welcome, Staff!!!"
        });
    }
);

const PORT = process.env.PORT || 3000;

// On Vercel the app is imported by api/index.js instead of listening itself.
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });

    pool.query("SELECT NOW()", (err, result) => {
        if (err) {
            console.error("Database connection failed:", err.message);
        } else {
            console.log("Database connected!");
            console.log("Database time:", result.rows[0].now);
        }
    });
}

module.exports = app;
