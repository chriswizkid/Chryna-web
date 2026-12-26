import "server-only";
import { Pool } from "pg";
import { isMockModeForced, isValidPostgresUrl } from "@/lib/integration-config";

type DashboardGlobal = typeof globalThis & {
  chrynaDashboardPool?: Pool;
  chrynaDashboardDbMocked?: boolean;
};

const dashboardGlobal = globalThis as DashboardGlobal;

function createMockPool(): Pool {
  const emptyResult = async <Row = Record<string, unknown>>() => ({
    rows: [] as Row[],
    rowCount: 0,
  });
  const mockPool: Pool = {
    query: emptyResult,
    connect: async () => ({
      query: emptyResult,
      release: () => {},
    }),
    on: () => mockPool,
    end: async () => {},
  };
  return mockPool;
}

export function isDatabaseMocked(): boolean {
  if (dashboardGlobal.chrynaDashboardDbMocked !== undefined) {
    return dashboardGlobal.chrynaDashboardDbMocked;
  }
  return isMockModeForced() || !isValidPostgresUrl(process.env.DATABASE_URL);
}

export function getDb(): Pool {
  if (dashboardGlobal.chrynaDashboardPool) {
    return dashboardGlobal.chrynaDashboardPool;
  }

  const connectionString = process.env.DATABASE_URL;
  if (isMockModeForced() || !isValidPostgresUrl(connectionString)) {
    console.warn("[Chryna Dashboard] Using safe in-memory mock database (no valid DATABASE_URL or mock mode enabled)");
    const mock = createMockPool();
    dashboardGlobal.chrynaDashboardPool = mock;
    dashboardGlobal.chrynaDashboardDbMocked = true;
    return mock;
  }

  try {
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
    dashboardGlobal.chrynaDashboardDbMocked = false;
    return pool;
  } catch (error) {
    console.warn(
      "[Chryna Dashboard] PostgreSQL unavailable — using in-memory mock database:",
      error instanceof Error ? error.message : String(error),
    );
    const mock = createMockPool();
    dashboardGlobal.chrynaDashboardPool = mock;
    dashboardGlobal.chrynaDashboardDbMocked = true;
    return mock;
  }
}
