// Runs during the Vercel build. Sets up the Neon database the first time
// (database/schema.sql + every migration), applies new migrations on later
// deploys, adds sample menu items to an empty menu, and creates the first
// super admin from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD if none exists.
// Skips everything when no database is connected.
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcrypt");

if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
    console.log("[migrate] No DATABASE_URL set, skipping database setup.");
    process.exit(0);
}

const pool = require("../db");
const DB_DIR = path.join(__dirname, "..", "..", "database");

// schema.sql is a pg_dump file: drop psql-only commands, ownership changes
// (Neon has no "postgres" role) and the old local test data blocks.
function cleanDump(sql) {
    const out = [];
    let inCopy = false;

    for (const line of sql.split(/\r?\n/)) {
        if (inCopy) {
            if (line === "\\.") inCopy = false;
            continue;
        }
        if (/^COPY .* FROM stdin;$/.test(line)) {
            inCopy = true;
            continue;
        }
        if (line.startsWith("\\")) continue;
        if (/OWNER TO /.test(line)) continue;
        out.push(line);
    }

    return out.join("\n");
}

async function main() {
    const client = await pool.connect();

    try {
        await client.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
            name text PRIMARY KEY,
            applied_at timestamptz NOT NULL DEFAULT now()
        )`);

        const applied = new Set(
            (await client.query("SELECT name FROM public.schema_migrations")).rows.map((r) => r.name)
        );

        const files = ["schema.sql"].concat(
            fs.readdirSync(path.join(DB_DIR, "migrations"))
                .filter((f) => /^\d+_.*\.sql$/.test(f))
                .sort()
                .map((f) => "migrations/" + f)
        );

        for (const file of files) {
            if (applied.has(file)) continue;

            let sql = fs.readFileSync(path.join(DB_DIR, file), "utf8");
            sql = file === "schema.sql" ? cleanDump(sql) : sql.replace(/^.*OWNER TO .*$/gm, "");

            console.log(`[migrate] applying ${file}`);
            await client.query(sql);
            // schema.sql's pg_dump header clears search_path for this session
            await client.query("SET search_path TO public");
            await client.query("INSERT INTO public.schema_migrations (name) VALUES ($1)", [file]);
        }

        const menuCount = (await client.query("SELECT COUNT(*)::int AS n FROM public.menu_items")).rows[0].n;

        if (menuCount === 0) {
            console.log("[migrate] adding sample menu items");
            await client.query(
                `INSERT INTO public.menu_items (name, description, price, is_available, category)
                 VALUES ('Sample Chicken Adobo Rice', 'Sample item for testing', 75.00, true, 'rice_meals'),
                        ('Sample Pancit Canton', 'Sample item for testing', 45.00, true, 'snacks'),
                        ('Sample Iced Tea', 'Sample item for testing', 20.00, true, 'drinks')`
            );
        }

        const email = (process.env.SUPER_ADMIN_EMAIL || "").trim();
        const password = process.env.SUPER_ADMIN_PASSWORD || "";
        const admins = (await client.query(
            "SELECT 1 FROM public.users WHERE role = 'super_admin' AND is_active = true"
        )).rows.length;

        if (admins === 0 && email && password.length >= 12) {
            const hash = await bcrypt.hash(password, 10);
            const created = await client.query(
                `INSERT INTO public.users (fname, lname, email, password, role)
                 VALUES ('System', 'Admin', $1, $2, 'super_admin')
                 ON CONFLICT (email) DO NOTHING
                 RETURNING user_id`,
                [email, hash]
            );
            console.log(created.rows.length ? "[migrate] super admin created" : "[migrate] super admin email already used");
        } else if (admins === 0) {
            console.log("[migrate] no super admin yet: set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (12+ chars) and redeploy");
        }

        console.log("[migrate] done");
    } finally {
        client.release();
        await pool.end();
    }
}

main().catch((error) => {
    console.error("[migrate] failed:", error.message);
    process.exit(1);
});
