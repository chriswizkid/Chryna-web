declare module "pg" {
  export type QueryResult<Row = Record<string, unknown>> = {
    rows: Row[];
    rowCount: number | null;
  };

  export class Pool {
    constructor(config?: {
      connectionString?: string;
      max?: number;
      idleTimeoutMillis?: number;
      connectionTimeoutMillis?: number;
      application_name?: string;
      ssl?: false | { rejectUnauthorized?: boolean };
    });
    query<Row = Record<string, unknown>>(
      text: string,
      values?: readonly unknown[],
    ): Promise<QueryResult<Row>>;
    connect(): Promise<{
      query<Row = Record<string, unknown>>(
        text: string,
        values?: readonly unknown[],
      ): Promise<QueryResult<Row>>;
      release(): void;
    }>;
    on(event: "error", listener: (error: Error) => void): this;
    end(): Promise<void>;
  }
}
