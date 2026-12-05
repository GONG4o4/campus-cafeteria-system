const bcrypt = require("bcrypt");
const pool = require("../db");

// Creates the first super admin from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD
// when none exists. Runs when the server starts (not during the Vercel build,
// because Vercel's Secret variables are only readable while the app runs).
// Safe to call many times: it does nothing once a super admin exists.
async function ensureSuperAdmin() {
    const email = (process.env.SUPER_ADMIN_EMAIL || "").trim();
    const password = process.env.SUPER_ADMIN_PASSWORD || "";

    if (!email || password.length < 12 || password.length > 72) {
        return;
    }

    const admins = await pool.query(
        "SELECT 1 FROM public.users WHERE role = 'super_admin' AND is_active = true LIMIT 1"
    );

    if (admins.rows.length > 0) {
        return;
    }

    const hash = await bcrypt.hash(password, 10);
    const created = await pool.query(
        `INSERT INTO public.users (fname, lname, email, password, role)
         VALUES ('System', 'Admin', $1, $2, 'super_admin')
         ON CONFLICT (email) DO NOTHING
         RETURNING user_id`,
        [email, hash]
    );

    console.log(created.rows.length ? "Super admin created." : "Super admin email is already used by another account.");
}

module.exports = { ensureSuperAdmin };
