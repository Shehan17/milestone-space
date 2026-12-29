// Stands in for @tauri-apps/plugin-sql: an empty database in memory. Never opens a file.
import { DatabaseSync } from "node:sqlite";

export const raw = new DatabaseSync(":memory:");
raw.exec("PRAGMA foreign_keys = ON");

function prepare(sql) {
  const statement = raw.prepare(sql);
  statement.setAllowUnknownNamedParameters(true);
  return statement;
}
/** The plugin numbers its parameters ($1, $2...); to SQLite those are names. */
const named = (values = []) => Object.fromEntries(values.map((value, i) => [`$${i + 1}`, value ?? null]));

export default class Database {
  static async load() {
    return new Database();
  }
  async select(sql, values) {
    return prepare(sql).all(named(values)).map((row) => ({ ...row }));
  }
  async execute(sql, values) {
    // Backups: there is no file to copy to.
    if (sql.startsWith("VACUUM INTO")) return { rowsAffected: 0 };
    if (!values?.length) {
      raw.exec(sql);
      return { rowsAffected: 0 };
    }
    const result = prepare(sql).run(named(values));
    return { rowsAffected: Number(result.changes), lastInsertId: Number(result.lastInsertRowid) };
  }
  async close() {}
}
