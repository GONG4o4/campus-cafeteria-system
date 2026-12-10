const path = require("path");
const crypto = require("crypto");

const PHOTO_FOLDER = path.join(__dirname, "..", "private_uploads", "order-issues");
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const MAX_PHOTOS_PER_REPORT = 3;
const STAFF_ROLES = ["cafeteria_staff", "super_admin"];

const MIME_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

let photoDataColumnReady = false;
async function ensurePhotoDataColumn(db) {
    if (photoDataColumnReady) return;
    await db.query("ALTER TABLE public.order_issue_photos ADD COLUMN IF NOT EXISTS data bytea");
    photoDataColumnReady = true;
}

function getImageExtension(buffer) {
    if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return "jpg";
    }

    if (buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
        return "png";
    }

    if (buffer.length > 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
        return "webp";
    }

    return null;
}

async function savePhoto(client, userId, issueId, buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        return { error: { status: 400, message: "Choose a JPG, PNG or WebP photo." } };
    }

    if (buffer.length > MAX_PHOTO_BYTES) {
        return { error: { status: 413, message: "The photo must be 3 MB or smaller." } };
    }

    const extension = getImageExtension(buffer);

    if (!extension) {
        return { error: { status: 400, message: "The file is not a JPG, PNG or WebP photo." } };
    }

    const issue = await client.query(
        "SELECT user_id, status FROM order_issues WHERE issue_id = $1 FOR UPDATE",
        [issueId]
    );

    if (issue.rows.length === 0 || issue.rows[0].user_id !== userId) {
        return { error: { status: 404, message: "Report not found." } };
    }

    if (issue.rows[0].status !== "open" && issue.rows[0].status !== "under_review") {
        return { error: { status: 409, message: "Photos can only be added while the report is being checked." } };
    }

    const count = await client.query("SELECT COUNT(*)::int AS n FROM order_issue_photos WHERE issue_id = $1", [issueId]);

    if (count.rows[0].n >= MAX_PHOTOS_PER_REPORT) {
        return { error: { status: 409, message: `You can add up to ${MAX_PHOTOS_PER_REPORT} photos to a report.` } };
    }

    await ensurePhotoDataColumn(client);
    const fileName = `issue-${issueId}-${crypto.randomBytes(12).toString("hex")}.${extension}`;

    const inserted = await client.query(
        `INSERT INTO order_issue_photos (issue_id, file_name, mime_type, size_bytes, data)
         VALUES ($1, $2, $3, $4, $5) RETURNING photo_id`,
        [issueId, fileName, MIME_TYPES[extension], buffer.length, buffer]
    );
    return { photoId: inserted.rows[0].photo_id };
}

async function findPhoto(db, viewer, issueId, photoId, folder = PHOTO_FOLDER) {
    await ensurePhotoDataColumn(db);
    const result = await db.query(
        `SELECT p.file_name, p.mime_type, p.data, i.user_id
         FROM order_issue_photos p
         JOIN order_issues i ON i.issue_id = p.issue_id
         WHERE p.photo_id = $1 AND p.issue_id = $2`,
        [photoId, issueId]
    );

    if (result.rows.length === 0) return null;

    const row = result.rows[0];
    const allowed = STAFF_ROLES.includes(viewer.role) || (viewer.role === "student" && row.user_id === viewer.userId);

    if (!allowed) return null;

    return {
        data: row.data || null,
        filePath: path.join(folder, path.basename(row.file_name)),
        mimeType: row.mime_type
    };
}

module.exports = {
    PHOTO_FOLDER,
    MAX_PHOTO_BYTES,
    MAX_PHOTOS_PER_REPORT,
    getImageExtension,
    savePhoto,
    findPhoto
};
