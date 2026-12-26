import "server-only";
import { Client, Pool, type PoolClient, type QueryResult } from "pg";
import { getDatabaseStatus, getDatabaseUrl, type DatabaseStatusReason } from "@/lib/integration-config";

type DashboardGlobal = typeof globalThis & {
  chrynaDashboardPool?: Pool;
  chrynaDashboardPoolUrl?: string;
};

const dashboardGlobal = globalThis as DashboardGlobal;

function isCloudflareWorkersRuntime(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.userAgent === "string" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

function getSslOption(connectionString: string): false | { rejectUnauthorized: boolean } {
  if (process.env.PGSSLMODE === "disable") return false;
  try {
    const parsed = new URL(connectionString);
    if (parsed.searchParams.get("sslmode") === "disable") return false;
  } catch {
    // ignore URL parse error; caller already validated
  }
  return { rejectUnauthorized: true };
}

function createMockPool(): Pool {
  const emptyResult = async <Row = Record<string, unknown>>(): Promise<QueryResult<Row>> => ({
    rows: [],
    rowCount: 0,
  });
  const mockPool: Pool = {
    query: emptyResult,
    connect: async (): Promise<PoolClient> => ({
      query: emptyResult,
      release: () => {},
    }),
    on: () => mockPool,
    end: async () => {},
  };
  return mockPool;
}

function createWorkerClientPool(connectionString: string): Pool {
  const ssl = getSslOption(connectionString);
  const makeClient = () =>
    new Client({
      connectionString,
      ssl,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 10_000,
      application_name: "ChrynaDashboard",
    });

  const workerPool: Pool = {
    async query<Row = Record<string, unknown>>(text: string, values?: readonly unknown[]) {
      const client = makeClient();
      await client.connect();
      try {
        return await client.query<Row>(text, values);
      } finally {
        await client.end().catch(() => {});
      }
    },
    async connect(): Promise<PoolClient> {
      const client = makeClient();
      await client.connect();
      return {
        query: <Row = Record<string, unknown>>(text: string, values?: readonly unknown[]) =>
          client.query<Row>(text, values),
        release: () => {
          void client.end().catch(() => {});
        },
      };
    },
    on: () => workerPool,
    end: async () => {},
  };

  return workerPool;
}

/**
 * Checks live environment variables on every call so Cloudflare Workers isolates
 * never get permanently stuck in mock mode if env bindings arrive after module init.
 */
export function isDatabaseMocked(): boolean {
  return !getDatabaseStatus().configured;
}

export function getDatabaseMockReason(): DatabaseStatusReason {
  return getDatabaseStatus().reason;
}

export function describeDatabaseReason(reason: DatabaseStatusReason): string {
  switch (reason) {
    case "mock_mode_forced":
      return "CHRYNA_MOCK_MODE is set to true in your Cloudflare environment variables. Remove it or set it to false, then redeploy.";
    case "missing_database_url":
      return "DATABASE_URL is missing in your Cloudflare Worker environment variables. Add your Neon connection string there and redeploy.";
    case "invalid_database_url":
      return "DATABASE_URL is set, but is not a valid postgres:// or postgresql:// URL. Check for typos or extra text in Cloudflare.";
    default:
      return "Database is connected.";
  }
}

export function describeDatabaseError(err: unknown, fallback: string): string {
  const e = err as { code?: string; message?: string } | null;
  const code = typeof e?.code === "string" ? e.code : "";
  const rawMessage = typeof e?.message === "string" ? e.message : "";
  const safeMessage = rawMessage
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-db-url]")
    .slice(0, 180);

  if (code === "42P01") {
    const missing = rawMessage.match(/relation "([^"]+)" does not exist/i)?.[1];
    return missing
      ? `Missing table "${missing}" in the database Cloudflare is connected to. Verify your Neon DATABASE_URL points to the same branch where you ran the SQL files.`
      : "A required database table is missing in the connected Neon branch. Run migrations 007–010 on the same branch referenced by DATABASE_URL.";
  }
  if (code === "42703") {
    return "Database column mismatch. Re-run the latest SQL migration files in Neon SQL Editor on the branch used by DATABASE_URL.";
  }
  if (code === "28P01") {
    return "Database authentication failed. Check the username/password in your Cloudflare DATABASE_URL secret.";
  }
  if (code === "3D000") {
    return "Database name does not exist on that Neon server. Check your Cloudflare DATABASE_URL secret.";
  }
  if (
    code === "ENOTFOUND" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    /timeout|connection terminated/i.test(rawMessage)
  ) {
    return "Could not reach Neon PostgreSQL from the server. Check your DATABASE_URL host and try again.";
  }
  if (safeMessage) {
    return `${fallback} (${code || "DB_ERROR"}: ${safeMessage})`;
  }
  return fallback;
}

export function getDb(): Pool {
  const status = getDatabaseStatus();
  const connectionString = getDatabaseUrl();
  if (!status.configured || !connectionString) {
    return createMockPool();
  }

  // On Cloudflare Workers, avoid reusing a TCP Pool across requests (prevents cross-request I/O errors).
  if (isCloudflareWorkersRuntime()) {
    return createWorkerClientPool(connectionString);
  }

  if (dashboardGlobal.chrynaDashboardPool && dashboardGlobal.chrynaDashboardPoolUrl === connectionString) {
    return dashboardGlobal.chrynaDashboardPool;
  }

  try {
    if (dashboardGlobal.chrynaDashboardPool) {
      void dashboardGlobal.chrynaDashboardPool.end().catch(() => {});
    }
    const pool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX || 4),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: "ChrynaDashboard",
      ssl: getSslOption(connectionString),
    });

    pool.on("error", (error) => {
      console.error("[Chryna Dashboard] PostgreSQL pool error:", error.message);
    });

    dashboardGlobal.chrynaDashboardPool = pool;
    dashboardGlobal.chrynaDashboardPoolUrl = connectionString;
    return pool;
  } catch (error) {
    console.warn(
      "[Chryna Dashboard] PostgreSQL unavailable:",
      error instanceof Error ? error.message : String(error),
    );
    return createMockPool();
  }
}
