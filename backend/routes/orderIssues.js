// Missing and incorrect item reports (issue #101). Rules: services/orderIssues.js.
//
// Customer (student):
//   GET  /api/order-issues/mine                         my reports
//   GET  /api/order-issues/deadlines                    report window per picked-up order
//   POST /api/order-issues/orders/:orderId              report an item { order_item_id, issue_type, quantity, description? }
//   GET  /api/order-issues/:issueId                     one of my reports, with its history
//   POST /api/order-issues/:issueId/response            { "answer": "accept" | "decline" }
//   POST /api/order-issues/:issueId/photos              optional photo (JPG/PNG/WebP body, max 3 MB)
//   GET  /api/order-issues/:issueId/photos/:photoId     photo (the customer who reported, or staff)
//
// Staff:
//   GET  /api/staff/order-issues?view=active|closed     cafeteria staff, super admin
//   GET  /api/staff/order-issues/:issueId               cafeteria staff, super admin
//   POST /api/staff/order-issues/:issueId/actions       cafeteria staff only
const express = require("express");
const fs = require("fs");
const pool = require("../db");
const { authenticateToken, requireRole } = require("../middleware/authMiddleware");
const { runInTransaction } = require("../utils/transaction");
const issues = require("../services/orderIssues");
const photos = require("../services/orderIssuePhotos");

const router = express.Router();

function parseId(value) {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
    const id = Number(value);
    return Number.isSafeInteger(id) && id <= 2147483647 ? id : null;
}

function readIdParam(req, res, name) {
    const id = parseId(req.params[name]);
    if (id === null) {
        res.status(400).json({ message: "Invalid ID." });
    }
    return id;
}

function sendError(res, result) {
    const { status, message, ...extra } = result.error;
    return res.status(status).json({ message, ...extra });
}

const student = [authenticateToken, requireRole("student")];
const staffView = [authenticateToken, requireRole("cafeteria_staff", "super_admin")];
const staffAct = [authenticateToken, requireRole("cafeteria_staff")];

// ---------------- customer ----------------

router.get("/order-issues/mine", ...student, async (req, res) => {
    try {
        return res.json({ issues: await issues.listMyIssues(pool, req.user.user_id) });
    } catch (error) {
        console.error("My order issues failed:", error.message);
        return res.status(500).json({ message: "Unable to load your reports." });
    }
});

router.get("/order-issues/deadlines", ...student, async (req, res) => {
    try {
        return res.json(await issues.getReportDeadlines(pool, req.user.user_id));
    } catch (error) {
        console.error("Order issue deadlines failed:", error.message);
        return res.status(500).json({ message: "Unable to check the report window." });
    }
});

router.post("/order-issues/orders/:orderId", ...student, async (req, res) => {
    const orderId = readIdParam(req, res, "orderId");
    if (orderId === null) return;

    const report = issues.readReport(req.body);
    if (report.error) return sendError(res, report);

    try {
        const result = await runInTransaction(pool, async (client) => {
            const outcome = await issues.createIssue(client, req.user.user_id, orderId, report.value);
            return { commit: !outcome.error, value: outcome };
        });

        if (result.error) return sendError(res, result);

        const issue = await issues.getIssueForCustomer(pool, req.user.user_id, result.issueId);
        return res.status(201).json({ message: "Your report was sent to the cafeteria staff.", issue });
    } catch (error) {
        console.error("Create order issue failed:", error.message);
        return res.status(500).json({ message: "Unable to send your report. Please try again." });
    }
});

router.get("/order-issues/:issueId", ...student, async (req, res) => {
    const issueId = readIdParam(req, res, "issueId");
    if (issueId === null) return;

    try {
        const issue = await issues.getIssueForCustomer(pool, req.user.user_id, issueId);
        if (!issue) return res.status(404).json({ message: "Report not found." });
        return res.json({ issue });
    } catch (error) {
        console.error("Order issue failed:", error.message);
        return res.status(500).json({ message: "Unable to load this report." });
    }
});

router.post("/order-issues/:issueId/response", ...student, async (req, res) => {
    const issueId = readIdParam(req, res, "issueId");
    if (issueId === null) return;

    const body = req.body;
    if (!body || typeof body !== "object" || Object.keys(body).some((key) => key !== "answer") ||
        (body.answer !== "accept" && body.answer !== "decline")) {
        return res.status(400).json({ message: "Answer with { \"answer\": \"accept\" } or { \"answer\": \"decline\" }." });
    }

    try {
        const result = await runInTransaction(pool, async (client) => {
            const outcome = await issues.respondToOffer(client, req.user.user_id, issueId, body.answer);
            return { commit: !outcome.error, value: outcome };
        });

        if (result.error) return sendError(res, result);

        const issue = await issues.getIssueForCustomer(pool, req.user.user_id, issueId);
        return res.json({ unchanged: result.unchanged === true, issue });
    } catch (error) {
        console.error("Order issue response failed:", error.message);
        return res.status(500).json({ message: "Unable to save your answer. Please try again." });
    }
});

const readPhoto = express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: photos.MAX_PHOTO_BYTES });

function readPhotoBody(req, res, next) {
    readPhoto(req, res, (error) => {
        if (error) {
            if (error.type === "entity.too.large") {
                return res.status(413).json({ message: "The photo must be 3 MB or smaller." });
            }
            return res.status(400).json({ message: "Unable to read the photo." });
        }
        next();
    });
}

router.post("/order-issues/:issueId/photos", ...student, readPhotoBody, async (req, res) => {
    const issueId = readIdParam(req, res, "issueId");
    if (issueId === null) return;

    try {
        const result = await runInTransaction(pool, async (client) => {
            const outcome = await photos.savePhoto(client, req.user.user_id, issueId, req.body);
            return { commit: !outcome.error, value: outcome };
        });

        if (result.error) return sendError(res, result);

        return res.status(201).json({ message: "Photo added.", photo_id: result.photoId });
    } catch (error) {
        console.error("Order issue photo failed:", error.message);
        return res.status(500).json({ message: "Unable to save the photo." });
    }
});

router.get(
    "/order-issues/:issueId/photos/:photoId",
    authenticateToken,
    requireRole("student", "cafeteria_staff", "super_admin"),
    async (req, res) => {
        const issueId = readIdParam(req, res, "issueId");
        if (issueId === null) return;
        const photoId = readIdParam(req, res, "photoId");
        if (photoId === null) return;

        try {
            const photo = await photos.findPhoto(pool, { userId: req.user.user_id, role: req.user.role }, issueId, photoId);
            if (!photo) return res.status(404).json({ message: "Photo not found." });

            const data = await fs.promises.readFile(photo.filePath);
            res.set("Content-Type", photo.mimeType);
            res.set("Cache-Control", "private, no-store");
            res.set("X-Content-Type-Options", "nosniff");
            return res.send(data);
        } catch (error) {
            console.error("Order issue photo read failed:", error.message);
            return res.status(404).json({ message: "Photo not found." });
        }
    }
);

// ---------------- staff ----------------

router.get("/staff/order-issues", ...staffView, async (req, res) => {
    const view = req.query.view === undefined ? "active" : req.query.view;

    if (view !== "active" && view !== "closed") {
        return res.status(400).json({ message: "View must be active or closed." });
    }

    try {
        return res.json({ view, issues: await issues.listIssuesForStaff(pool, view) });
    } catch (error) {
        console.error("Staff order issues failed:", error.message);
        return res.status(500).json({ message: "Unable to load order issues." });
    }
});

router.get("/staff/order-issues/:issueId", ...staffView, async (req, res) => {
    const issueId = readIdParam(req, res, "issueId");
    if (issueId === null) return;

    try {
        const issue = await issues.getIssueForStaff(pool, issueId);
        if (!issue) return res.status(404).json({ message: "Report not found." });
        return res.json({ issue });
    } catch (error) {
        console.error("Staff order issue failed:", error.message);
        return res.status(500).json({ message: "Unable to load this report." });
    }
});

router.post("/staff/order-issues/:issueId/actions", ...staffAct, async (req, res) => {
    const issueId = readIdParam(req, res, "issueId");
    if (issueId === null) return;

    const input = issues.readStaffAction(req.body);
    if (input.error) return sendError(res, input);

    try {
        const result = await runInTransaction(pool, async (client) => {
            const outcome = await issues.applyStaffAction(client, issueId, req.user.user_id, input.value);
            return { commit: !outcome.error, value: outcome };
        });

        if (result.error) return sendError(res, result);

        const issue = await issues.getIssueForStaff(pool, issueId);
        return res.json({ unchanged: result.unchanged === true, issue });
    } catch (error) {
        console.error("Staff order issue action failed:", error.message);
        return res.status(500).json({ message: "Unable to update this report. Please try again." });
    }
});

module.exports = router;
