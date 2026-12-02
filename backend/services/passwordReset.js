const crypto = require("crypto");
const bcrypt = require("bcrypt");
const { runInTransaction } = require("../utils/transaction");

const RESET_TTL_MINUTES = 15;
const COOLDOWN_SECONDS = 60;
const TOKEN_HEX_PATTERN = /^[0-9a-f]{64}$/i;

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function buildResetUrl(token) {
  const base = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
  return `${base}/reset-password?token=${encodeURIComponent(token)}`;
}

async function createPasswordReset(pool, email) {
  const normalizedEmail = email.trim().toLowerCase();

  return runInTransaction(pool, async (client) => {
    const userResult = await client.query(
      `SELECT user_id, email, is_active
       FROM users
       WHERE LOWER(email) = $1
       FOR UPDATE`,
      [normalizedEmail]
    );

    if (userResult.rows.length === 0 || userResult.rows[0].is_active === false) {
      return { commit: false, value: { created: false } };
    }

    const user = userResult.rows[0];

    const recentResult = await client.query(
      `SELECT reset_id
       FROM password_reset_tokens
       WHERE user_id = $1
         AND created_at > CURRENT_TIMESTAMP - make_interval(secs => $2)
       LIMIT 1`,
      [user.user_id, COOLDOWN_SECONDS]
    );

    if (recentResult.rows.length > 0) {
      return { commit: false, value: { created: false, throttled: true } };
    }

    await client.query(
      `UPDATE password_reset_tokens
       SET used_at = CURRENT_TIMESTAMP
       WHERE user_id = $1
         AND used_at IS NULL`,
      [user.user_id]
    );

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);

    await client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, CURRENT_TIMESTAMP + make_interval(mins => $3))`,
      [user.user_id, tokenHash, RESET_TTL_MINUTES]
    );

    return {
      commit: true,
      value: {
        created: true,
        email: user.email,
        token: rawToken,
        resetUrl: buildResetUrl(rawToken),
        expiresInMinutes: RESET_TTL_MINUTES,
      },
    };
  });
}

async function consumePasswordReset(pool, token, newPassword) {
  if (typeof token !== "string" || !TOKEN_HEX_PATTERN.test(token.trim())) {
    return { error: { status: 400, message: "This password reset link is invalid or has expired." } };
  }

  if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 72) {
    return { error: { status: 400, message: "Password must be 8 to 72 characters." } };
  }

  const tokenHash = hashToken(token.trim());
  const hashedPassword = await bcrypt.hash(newPassword, 10);

  return runInTransaction(pool, async (client) => {
    const tokenResult = await client.query(
      `SELECT r.reset_id, r.user_id, r.expires_at, r.used_at, u.email, u.is_active
       FROM password_reset_tokens r
       JOIN users u ON u.user_id = r.user_id
       WHERE r.token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    if (tokenResult.rows.length === 0) {
      return {
        commit: false,
        value: { error: { status: 400, message: "This password reset link is invalid or has expired." } },
      };
    }

    const record = tokenResult.rows[0];

    if (record.used_at !== null || new Date(record.expires_at) <= new Date()) {
      return {
        commit: false,
        value: { error: { status: 400, message: "This password reset link is invalid or has expired." } },
      };
    }

    if (record.is_active === false) {
      return {
        commit: false,
        value: {
          error: {
            status: 403,
            message: "This account has been deactivated. Please contact the administrator.",
          },
        },
      };
    }

    await client.query(
      "UPDATE users SET password = $1 WHERE user_id = $2",
      [hashedPassword, record.user_id]
    );

    await client.query(
      `UPDATE password_reset_tokens
       SET used_at = CURRENT_TIMESTAMP
       WHERE user_id = $1
         AND used_at IS NULL`,
      [record.user_id]
    );

    await client.query(
      `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details)
       VALUES ($1, 'password_reset_completed', 'user', $1, $2)`,
      [record.user_id, JSON.stringify({ email: record.email })]
    );

    return {
      commit: true,
      value: { ok: true, email: record.email },
    };
  });
}

module.exports = {
  createPasswordReset,
  consumePasswordReset,
};
