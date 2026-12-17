import pg from "pg";

const { Pool } = pg;
let pool;

export const databaseAvailable = Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);

export function db() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!connectionString) throw new Error("Database not configured");
    pool = new Pool({connectionString, max: 4, connectionTimeoutMillis: 8_000, idleTimeoutMillis: 30_000});
    pool.on("error", error => console.error("Workspace pool:", error.code || error.name));
  }
  return pool;
}

export async function transaction(work) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
