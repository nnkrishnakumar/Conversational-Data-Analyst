import { resolve } from "node:path";
import Database from "better-sqlite3";
import type { QueryRow } from "@cda/shared";
import type { BuiltQuery } from "./queryBuilder.js";

export interface QueryResult {
  columns: string[];
  rows: QueryRow[];
}

export function executeQuery(query: BuiltQuery): QueryResult {
  const databasePath = resolve(
    process.cwd(),
    process.env.DATABASE_PATH ?? "data/analyst.sqlite"
  );
  const db = new Database(databasePath, {
    readonly: true,
    fileMustExist: true,
    timeout: 5000
  });

  try {
    db.pragma("query_only = ON");
    const rows = db.prepare(query.sql).all(...query.parameters);
    const cappedRows = rows.slice(0, 100).map(toQueryRow);
    return {
      columns: query.columns,
      rows: cappedRows
    };
  } finally {
    db.close();
  }
}

function toQueryRow(input: unknown): QueryRow {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("SQLite returned an unexpected row shape.");
  }

  const row = input as Record<string, unknown>;
  const normalized: QueryRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === null || typeof value === "string" || typeof value === "number") {
      normalized[key] = value;
    } else {
      throw new Error(`Unsupported SQLite result type for column '${key}'.`);
    }
  }
  return normalized;
}
