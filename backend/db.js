const { Pool } = require("pg");
require("dotenv").config({ path: __dirname + "/.env" });

const rawConnectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

function buildPoolConfig(urlString) {
  const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/i.test(urlString);
  if (isLocal) {
    return { connectionString: urlString, max: 3 };
  }

  let cleanedUrl = urlString;
  try {
    const parsed = new URL(urlString);
    parsed.searchParams.delete("sslmode");
    cleanedUrl = parsed.toString();
  } catch {
    cleanedUrl = urlString;
  }

  return {
    connectionString: cleanedUrl,
    max: 3,
    ssl: { rejectUnauthorized: false },
  };
}

const pool = rawConnectionString
  ? new Pool(buildPoolConfig(rawConnectionString))
  : new Pool({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
    });

module.exports = pool;
