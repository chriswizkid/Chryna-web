declare module "pg" {
  export type QueryResult<Row = Record<string, unknown>> = {
    rows: Row[];
    rowCount: number | null;
  };

  export type PoolClient = {
    query<Row = Record<string, unknown>>(
      text: string,
      values?: readonly unknown[],
    ): Promise<QueryResult<Row>>;
    release(): void;
  };

  export type PgConfig = {
    connectionString?: string;
    max?: number;
    idleTimeoutMillis?: number;
    connectionTimeoutMillis?: number;
    statement_timeout?: number;
    application_name?: string;
    ssl?: false | { rejectUnauthorized?: boolean };
  };

  export class Client {
    constructor(config?: PgConfig);
    connect(): Promise<void>;
    query<Row = Record<string, unknown>>(
      text: string,
      values?: readonly unknown[],
    ): Promise<QueryResult<Row>>;
    end(): Promise<void>;
  }

  export class Pool {
    constructor(config?: PgConfig);
    query<Row = Record<string, unknown>>(
      text: string,
      values?: readonly unknown[],
    ): Promise<QueryResult<Row>>;
    connect(): Promise<PoolClient>;
    on(event: "error", listener: (error: Error) => void): this;
    end(): Promise<void>;
  }
}
