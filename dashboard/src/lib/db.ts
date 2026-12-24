import "server-only";
import { Pool } from "pg";

type DashboardGlobal = typeof globalThis & {
  chrynaDashboardPool?: Pool;
};

const dashboardGlobal = globalThis as DashboardGlobal;

export function getDb() {
  if (dashboardGlobal.chrynaDashboardPool) {
    return dashboardGlobal.chrynaDashboardPool;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is missing from the dashboard environment.");
  }

  const pool = new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX || 4),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    application_name: "ChrynaDashboard",
    ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: true },
  });

  pool.on("error", (error) => {
    console.error("[Chryna Dashboard] PostgreSQL pool error:", error.message);
  });

  dashboardGlobal.chrynaDashboardPool = pool;
  return pool;
}
