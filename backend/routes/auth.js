const express = require("express");
const router = express.Router();
const pool = require("../db");
require("dotenv").config();
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { createPasswordReset, consumePasswordReset } = require("../services/passwordReset");
const { sendPasswordResetEmail } = require("../services/mailer");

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
    message: "Please use a valid WMSU student email (e.g., ty202501342@wmsu.edu.ph).",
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

module.exports = router;
