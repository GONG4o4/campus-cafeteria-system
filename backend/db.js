const { Pool } = require("pg");
require("dotenv").config({ path: __dirname + "/.env" });

// On Vercel (Neon Postgres) the connection comes from DATABASE_URL /
// POSTGRES_URL. Locally it falls back to the DB_* settings in backend/.env.
const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

const pool = connectionString
  ? new Pool({ connectionString, max: 3 })
  : new Pool({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
    });

module.exports = pool;
