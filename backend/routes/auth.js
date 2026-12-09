const express = require("express");
const router = express.Router();
const pool = require("../db");
require("dotenv").config();
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { createPasswordReset, consumePasswordReset } = require("../services/passwordReset");
const { sendPasswordResetEmail } = require("../services/mailer");
const { authenticateToken } = require("../middleware/authMiddleware");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WMSU_STUDENT_EMAIL_PATTERN = /^[a-z]{2}\d{9}@wmsu\.edu\.ph$/i;
const GENERIC_RESET_MESSAGE =
  "If an active account exists for that email, a password reset link has been sent.";

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const result = await pool.query(
      `SELECT user_id, fname, lname, email, password, role, is_active
       FROM users
       WHERE email = $1`,
      [email]
    );

    const user = result.rows[0];

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    if (user.is_active === false) {
      return res.status(403).json({
        message: "This account has been deactivated. Please contact the administrator.",
      });
    }

    const token = jwt.sign(
      { user_id: user.user_id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    return res.status(200).json({
      message: "Login successful",
      token,
      user: {
        user_id: user.user_id,
        fname: user.fname,
        lname: user.lname,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
});

router.post("/register", async (req, res) => {
      try {
     const { fname, lname, email, password } = req.body;
if (!fname || !lname || !email || !password) {
  return res.status(400).json({
    message: "First name, last name, email, and password are required",
  });
}

const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

if (!WMSU_STUDENT_EMAIL_PATTERN.test(normalizedEmail)) {
  return res.status(400).json({
    message: "Please use your WMSU student email: 2 letters and 9 digits, like xx000000000@wmsu.edu.ph.",
  });
}

if (typeof password !== "string" || password.length < 8 || password.length > 72) {
  return res.status(400).json({
    message: "Password must be 8 to 72 characters.",
  });
}

  const setting = await pool.query(
  "SELECT setting_value FROM system_settings WHERE setting_key = 'allow_registration'"
);

if (setting.rows.length > 0 && setting.rows[0].setting_value === false) {
  return res.status(403).json({
    message: "New account registration is currently closed.",
  });
}

  const existingUser = await pool.query(
  "SELECT user_id FROM users WHERE LOWER(email) = $1",
  [normalizedEmail]
);

if (existingUser.rows.length > 0) {
  return res.status(409).json({
    message: "Email is already registered",
  });
}
const hashedPassword = await bcrypt.hash(password, 10);
const result = await pool.query(
  `INSERT INTO users (fname, lname, email, password, role)
   VALUES ($1, $2, $3, $4, $5)
   RETURNING user_id, fname, lname, email, role, created_at`,
  [fname.trim(), lname.trim(), normalizedEmail, hashedPassword, "student"]
);
return res.status(201).json({
  message: "Account created successfully",
  user: result.rows[0],
});
}

   catch (error) {
    console.error("Registration error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }

});

router.post("/forgot-password", async (req, res) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";

    if (!EMAIL_PATTERN.test(email)) {
      return res.status(400).json({
        message: "Please enter a valid email address.",
      });
    }

    const result = await createPasswordReset(pool, email);

    if (result.created) {
      await sendPasswordResetEmail({
        to: result.email,
        resetUrl: result.resetUrl,
        expiresInMinutes: result.expiresInMinutes,
      });
    }

    return res.status(200).json({
      message: GENERIC_RESET_MESSAGE,
    });
  } catch (error) {
    console.error("Forgot password error:", error);

    return res.status(500).json({
      message: "Unable to process password reset request right now.",
    });
  }
});

router.post("/reset-password", async (req, res) => {
  try {
    const token = req.body?.token;
    const password = req.body?.password;

    const outcome = await consumePasswordReset(pool, token, password);

    if (outcome.error) {
      return res.status(outcome.error.status).json({
        message: outcome.error.message,
      });
    }

    return res.status(200).json({
      message: "Password updated successfully. You can now sign in with your new password.",
      email: outcome.email,
    });
  } catch (error) {
    console.error("Reset password error:", error);

    return res.status(500).json({
      message: "Unable to reset password right now. Please try again.",
    });
  }
});

// ---- Account settings (the signed-in user's own account) ----

const NAME_MAX_LENGTH = 100;

const cleanName = (value) =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";

const publicAccount = (row) => ({
  user_id: row.user_id,
  fname: row.fname,
  lname: row.lname,
  email: row.email,
  role: row.role,
  created_at: row.created_at,
});

router.get("/me", authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT user_id, fname, lname, email, role, created_at
       FROM users
       WHERE user_id = $1`,
      [req.user.user_id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Account not found." });
    }

    return res.json({ user: publicAccount(result.rows[0]) });
  } catch (error) {
    console.error("Load account error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
});

router.put("/me", authenticateToken, async (req, res) => {
  try {
    const fname = cleanName(req.body?.fname);
    const lname = cleanName(req.body?.lname);

    if (!fname || !lname) {
      return res.status(400).json({ message: "First name and last name are required." });
    }

    if (fname.length > NAME_MAX_LENGTH || lname.length > NAME_MAX_LENGTH) {
      return res.status(400).json({
        message: `Names can be at most ${NAME_MAX_LENGTH} characters.`,
      });
    }

    const result = await pool.query(
      `UPDATE users
       SET fname = $1, lname = $2
       WHERE user_id = $3
       RETURNING user_id, fname, lname, email, role, created_at`,
      [fname, lname, req.user.user_id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Account not found." });
    }

    return res.json({
      message: "Your details were saved.",
      user: publicAccount(result.rows[0]),
    });
  } catch (error) {
    console.error("Update account error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
});

router.put("/me/password", authenticateToken, async (req, res) => {
  const currentPassword = req.body?.current_password;
  const newPassword = req.body?.new_password;

  if (typeof currentPassword !== "string" || currentPassword === "") {
    return res.status(400).json({ message: "Enter your current password." });
  }

  if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 72) {
    return res.status(400).json({ message: "New password must be 8 to 72 characters." });
  }

  if (newPassword === currentPassword) {
    return res.status(400).json({
      message: "Your new password must be different from your current password.",
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      "SELECT user_id, email, password FROM users WHERE user_id = $1 FOR UPDATE",
      [req.user.user_id]
    );
    const account = result.rows[0];

    if (!account) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Account not found." });
    }

    // 400, not 401: a wrong current password must not look like an expired session.
    if (!(await bcrypt.compare(currentPassword, account.password))) {
      await client.query("ROLLBACK");
      return res.status(400).json({ message: "Your current password is incorrect." });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await client.query("UPDATE users SET password = $1 WHERE user_id = $2", [
      hashedPassword,
      account.user_id,
    ]);

    // Any unused "forgot password" links stop working once the password changes
    // (skipped on databases that have not run migration 015 yet).
    const resetTable = await client.query(
      "SELECT to_regclass('public.password_reset_tokens') IS NOT NULL AS present"
    );

    if (resetTable.rows[0].present) {
      await client.query(
        `UPDATE password_reset_tokens
         SET used_at = CURRENT_TIMESTAMP
         WHERE user_id = $1
           AND used_at IS NULL`,
        [account.user_id]
      );
    }

    await client.query(
      `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details)
       VALUES ($1, 'password_changed', 'user', $1, $2)`,
      [account.user_id, JSON.stringify({ email: account.email })]
    );

    await client.query("COMMIT");

    return res.json({ message: "Your password was changed." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Change password error:", error);
    return res.status(500).json({ message: "Internal server error" });
  } finally {
    client.release();
  }
});

module.exports = router;
