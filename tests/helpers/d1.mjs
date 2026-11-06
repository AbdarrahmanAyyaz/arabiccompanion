import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function createTestD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(
    readFileSync(
      new URL("../../drizzle/0000_shared_learning.sql", import.meta.url),
      "utf8",
    ).replaceAll("--> statement-breakpoint", ""),
  );
  function statement(sql, values = []) {
    return {
      sql,
      values,
      bind(...args) {
        return statement(sql, args);
      },
      async first() {
        return sqlite.prepare(sql).get(...values) ?? null;
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...values) };
      },
      async run() {
        const r = sqlite.prepare(sql).run(...values);
        return { results: [], meta: { changes: Number(r.changes) } };
      },
    };
  }
  return {
    prepare: statement,
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
    close() {
      sqlite.close();
    },
  };
}
