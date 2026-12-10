const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const pool = require("../db");
const { authenticateToken, requireRole } = require("../middleware/authMiddleware");
const { getBestSellers, BEST_SELLER_DAYS } = require("../services/bestSellers");
const { getTopPicks, TOP_PICKS_LIMIT } = require("../services/topPicks");
const { ensureMenuPhotosAndCleanNames } = require("../services/menuSeedPhotos");

const IMAGE_ID_PATTERN = /^meal-\d+-[0-9a-f]{12}\.(jpg|png|webp)$/;
const IMAGE_CONTENT_TYPES = {
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp"
};

let menuImagesTableReady = false;
async function ensureMenuImagesTable() {
    if (menuImagesTableReady) return;
    await pool.query(
        `CREATE TABLE IF NOT EXISTS public.menu_images (
            image_id character varying(64) PRIMARY KEY,
            content_type character varying(32) NOT NULL,
            data bytea NOT NULL,
            created_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`
    );
    menuImagesTableReady = true;
}

const router = express.Router();

const CATEGORIES = ["rice_meals", "snacks", "drinks", "desserts"];

const parseMenuId = (value) => {
    if (!/^[1-9]\d*$/.test(value)) {
        return null;
    }

    const id = Number(value);

    return Number.isSafeInteger(id) && id <= 2147483647
        ? id
        : null;
};

const cleanImageUrl = (value) => {
    if (typeof value === "string") {
        return value.trim() || null;
    }

    return value;
};

const isValidImageUrl = (value) => {
    if (value === null) {
        return true;
    }

    if (typeof value !== "string" || value.length > 500) {
        return false;
    }

    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
};

// Extra photos shown in the customer's photo gallery, after the main image_url.
const MAX_GALLERY_PHOTOS = 4;

// undefined = not sent (PUT keeps the saved photos), null = clear them.
const cleanGallery = (value) => {
    if (value === undefined) {
        return undefined;
    }

    if (value === null) {
        return [];
    }

    if (!Array.isArray(value)) {
        return value;
    }

    return value.map((url) => (typeof url === "string" ? url.trim() : url));
};

const isValidGallery = (value) => {
    if (value === undefined) {
        return true;
    }

    return (
        Array.isArray(value) &&
        value.length <= MAX_GALLERY_PHOTOS &&
        value.every((url) => typeof url === "string" && url !== "" && isValidImageUrl(url))
    );
};

router.get("/", async (req, res) => {
    try {
        await ensureMenuPhotosAndCleanNames(pool);
        const result = await pool.query(
            "SELECT * FROM menu_items ORDER BY menu_item_id ASC"
        );

        return res.status(200).json(result.rows);

    } catch (error) {
        console.error("Failed to retrieve menu items:", error.message);

        return res.status(500).json({
            message: "Failed to retrieve menu items"
        });
    }
});

router.get("/best-sellers", async (req, res) => {
    try {
        const items = await getBestSellers(pool);

        return res.status(200).json({
            items,
            period: {
                type: "rolling_days",
                days: BEST_SELLER_DAYS
            }
        });
    } catch (error) {
        console.error("Failed to load best sellers:", error.message);

        return res.status(500).json({
            message: "Failed to load best sellers"
        });
    }
});

router.get("/top-picks", async (req, res) => {
    try {
        const items = await getTopPicks(pool);

        return res.status(200).json({
            items,
            limit: TOP_PICKS_LIMIT
        });
    } catch (error) {
        console.error("Failed to load top picks:", error.message);

        return res.status(500).json({
            message: "Failed to load top picks"
        });
    }
});

router.get("/images/:imageId", async (req, res) => {
    const imageId = req.params.imageId;

    if (!IMAGE_ID_PATTERN.test(imageId)) {
        return res.status(400).json({ message: "Invalid image ID" });
    }

    try {
        await ensureMenuImagesTable();
        const result = await pool.query(
            "SELECT content_type, data FROM menu_images WHERE image_id = $1",
            [imageId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Image not found" });
        }

        res.set("Content-Type", result.rows[0].content_type);
        res.set("Cache-Control", "public, max-age=31536000, immutable");
        return res.status(200).send(result.rows[0].data);
    } catch (error) {
        console.error("Failed to load meal image:", error.message);
        return res.status(500).json({ message: "Unable to load image." });
    }
});

router.get("/:id", async (req, res) => {
    const id = parseMenuId(req.params.id);

    if (id === null) {
        return res.status(400).json({
            message: "Invalid menu item ID"
        });
    }

    try {
        const result = await pool.query(
            "SELECT * FROM menu_items WHERE menu_item_id = $1",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Menu item not found"
            });
        }

        return res.status(200).json(result.rows[0]);

    } catch (error) {
        console.error("Failed to retrieve menu item:", error.message);

        return res.status(500).json({
            message: "Failed to retrieve menu item"
        });
    }
});

router.post("/", authenticateToken, requireRole("cafeteria_staff", "super_admin"), async (req, res) => {
    const {
        name,
        description = null,
        price,
        is_available = true,
        image_url = null,
        gallery_urls,
        category = "rice_meals"
    } = req.body || {};

    const imageUrl = cleanImageUrl(image_url);
    const galleryUrls = cleanGallery(gallery_urls);

    if (
        typeof name !== "string" ||
        !name.trim() ||
        name.trim().length > 100 ||
        (description !== null && typeof description !== "string") ||
        typeof is_available !== "boolean" ||
        !["string", "number"].includes(typeof price) ||
        !/^\d{1,8}(\.\d{1,2})?$/.test(String(price)) ||
        !isValidImageUrl(imageUrl) ||
        !isValidGallery(galleryUrls) ||
        !CATEGORIES.includes(category)
    ) {
        return res.status(400).json({
            message: "Invalid menu item information"
        });
    }

    try {
        const result = await pool.query(
            `INSERT INTO menu_items
             (name, description, price, is_available, image_url, category, gallery_urls)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING *`,
            [
                name.trim(),
                description,
                String(price),
                is_available,
                imageUrl,
                category,
                galleryUrls || []
            ]
        );

        return res.status(201).json({
            message: "Menu item created successfully",
            item: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to create menu item:", error.message);

        return res.status(500).json({
            message: "Failed to create menu item"
        });
    }
});

router.put("/:id", authenticateToken, requireRole("cafeteria_staff", "super_admin"), async (req, res) => {
    const id = parseMenuId(req.params.id);

    if (id === null) {
        return res.status(400).json({
            message: "Invalid menu item ID"
        });
    }

    const {
        name,
        description = null,
        price,
        is_available = true,
        image_url = null,
        gallery_urls,
        category = "rice_meals"
    } = req.body || {};

    const imageUrl = cleanImageUrl(image_url);
    const galleryUrls = cleanGallery(gallery_urls);

    if (
        typeof name !== "string" ||
        !name.trim() ||
        name.trim().length > 100 ||
        (description !== null && typeof description !== "string") ||
        typeof is_available !== "boolean" ||
        !["string", "number"].includes(typeof price) ||
        !/^\d{1,8}(\.\d{1,2})?$/.test(String(price)) ||
        !isValidImageUrl(imageUrl) ||
        !isValidGallery(galleryUrls) ||
        !CATEGORIES.includes(category)
    ) {
        return res.status(400).json({
            message: "Invalid menu item information"
        });
    }

    try {
        const result = await pool.query(
            `UPDATE menu_items
             SET name = $1,
                 description = $2,
                 price = $3,
                 is_available = $4,
                 image_url = $5,
                 category = $7,
                 gallery_urls = COALESCE($8::text[], gallery_urls),
                 updated_at = CURRENT_TIMESTAMP
             WHERE menu_item_id = $6
             RETURNING *`,
            [
                name.trim(),
                description,
                String(price),
                is_available,
                imageUrl,
                id,
                category,
                galleryUrls === undefined ? null : galleryUrls
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Menu item not found"
            });
        }

        return res.status(200).json({
            message: "Menu item updated successfully",
            item: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to update menu item:", error.message);

        return res.status(500).json({
            message: "Failed to update menu item"
        });
    }
});

const UPLOAD_FOLDER = path.join(__dirname, "..", "uploads", "menu");
const MAX_IMAGE_SIZE = "2mb";

const readImage = express.raw({
    type: ["image/jpeg", "image/png", "image/webp"],
    limit: MAX_IMAGE_SIZE
});

function readImageBody(req, res, next) {
    readImage(req, res, (error) => {
        if (error) {
            if (error.type === "entity.too.large") {
                return res.status(413).json({ message: "The photo must be 2 MB or smaller." });
            }

            return res.status(400).json({ message: "Unable to read the photo." });
        }

        next();
    });
}

function getImageExtension(buffer) {
    if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return "jpg";
    }

    if (
        buffer.length > 8 &&
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
    ) {
        return "png";
    }

    if (
        buffer.length > 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
        return "webp";
    }

    return null;
}

router.post(
    "/upload-image",
    authenticateToken,
    requireRole("cafeteria_staff", "super_admin"),
    readImageBody,
    async (req, res) => {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
            return res.status(400).json({ message: "Choose a JPG, PNG or WebP photo." });
        }

        const extension = getImageExtension(req.body);

        if (!extension) {
            return res.status(400).json({ message: "The file is not a JPG, PNG or WebP photo." });
        }

        const fileName = `meal-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${extension}`;
        const contentType = IMAGE_CONTENT_TYPES[extension] || "image/jpeg";

        try {
            await ensureMenuImagesTable();
            await pool.query(
                `INSERT INTO menu_images (image_id, content_type, data)
                 VALUES ($1, $2, $3)`,
                [fileName, contentType, req.body]
            );
        } catch (error) {
            console.error("Failed to save meal photo:", error.message);
            return res.status(500).json({ message: "Unable to save the photo." });
        }

        const forwardedProto = (req.get("x-forwarded-proto") || "").split(",")[0].trim();
        const protocol = forwardedProto || req.protocol || "https";
        const host = req.get("x-forwarded-host") || req.get("host");

        return res.status(201).json({
            message: "Photo uploaded",
            image_url: `${protocol}://${host}/api/menu/images/${fileName}`
        });
    }
);

router.patch("/:id/featured", authenticateToken, requireRole("cafeteria_staff", "super_admin"), async (req, res) => {
    const id = parseMenuId(req.params.id);

    if (id === null) {
        return res.status(400).json({
            message: "Invalid menu item ID"
        });
    }

    const isFeatured = req.body ? req.body.is_featured : undefined;

    if (typeof isFeatured !== "boolean") {
        return res.status(400).json({
            message: "is_featured must be true or false"
        });
    }

    try {
        const result = await pool.query(
            `UPDATE menu_items
             SET is_featured = $1,
                 updated_at = CURRENT_TIMESTAMP
             WHERE menu_item_id = $2
             RETURNING *`,
            [isFeatured, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Menu item not found"
            });
        }

        return res.status(200).json({
            message: isFeatured ? "Meal is now featured" : "Meal is no longer featured",
            item: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to update featured meal:", error.message);

        return res.status(500).json({
            message: "Failed to update featured meal"
        });
    }
});

router.delete("/:id", authenticateToken, requireRole("cafeteria_staff", "super_admin"), async (req, res) => {
    const id = parseMenuId(req.params.id);

    if (id === null) {
        return res.status(400).json({
            message: "Invalid menu item ID"
        });
    }

    try {
        const result = await pool.query(
            "DELETE FROM menu_items WHERE menu_item_id = $1 RETURNING *",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Menu item not found"
            });
        }

        return res.status(200).json({
            message: "Menu item deleted successfully",
            item: result.rows[0]
        });

    } catch (error) {
        if (error.code === "23503") {
            return res.status(409).json({
                message: "Cannot delete menu item because it is referenced by existing orders"
            });
        }

        console.error("Failed to delete menu item:", error.message);

        return res.status(500).json({
            message: "Failed to delete menu item"
        });
    }
});

module.exports = router;
