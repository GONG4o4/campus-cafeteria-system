const jwt = require("jsonwebtoken");
const pool = require("../db");

const authenticateToken = async (req, res, next) => {
    const authHeader = req.get("Authorization");

    if (!authHeader) {
        return res.status(401).json({
            message: "Unauthorized"
        });
    }

    const parts = authHeader.split(" ");
    const token = parts[1];

    if (
        parts.length !== 2 ||
        parts[0].toLowerCase() !== "bearer" ||
        !token
    ) {
        return res.status(401).json({
            message: "Unauthorized"
        });
    }

    if (!process.env.JWT_SECRET) {
        return res.status(500).json({
            message: "Internal server error"
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ["HS256"]
        });

        if (
            !decoded ||
            typeof decoded !== "object" ||
            !Number.isInteger(decoded.user_id) ||
            decoded.user_id <= 0 ||
            typeof decoded.role !== "string" ||
            !Number.isInteger(decoded.exp)
        ) {
            return res.status(401).json({
                message: "Unauthorized"
            });
        }
    } catch (error) {
        return res.status(401).json({
            message: "Unauthorized"
        });
    }

    try {
        const userResult = await pool.query(
            "SELECT user_id, role, is_active FROM users WHERE user_id = $1",
            [decoded.user_id]
        );

        const dbUser = userResult.rows[0];

        if (!dbUser) {
            return res.status(401).json({
                message: "Unauthorized"
            });
        }

        if (dbUser.is_active === false) {
            return res.status(403).json({
                message: "This account has been deactivated. Please contact the administrator."
            });
        }

        req.user = {
            user_id: dbUser.user_id,
            role: dbUser.role
        };
        req.tokenExpiresAt = decoded.exp;

        next();
    } catch (dbError) {
        console.error("Auth account check failed:", dbError.message);
        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

const requireRole = (...allowedRoles) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                message: "Unauthorized"
            });
        }

        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: "Forbidden"
            });
        }

        next();
    };
};

module.exports = {
    authenticateToken,
    requireRole,

    authenticate: authenticateToken,
    authorizeRoles: requireRole
};
