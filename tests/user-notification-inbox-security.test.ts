import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const apiSource = readFileSync(
  new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
  "utf8",
);

const listSql =
  "SELECT id,kind,route_id,title,message,created_at,read_at FROM user_notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100";
const markReadSql =
  "UPDATE user_notifications SET read_at=COALESCE(read_at,datetime('now')) WHERE id=? AND user_id=?";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE user_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      route_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT
    );
    INSERT INTO user_notifications
      (id,user_id,kind,route_id,title,message,created_at,read_at)
    VALUES
      ('notification-a','merchant-a','stockout_referral','route-a','A title','A message','2026-11-21T10:00:00Z',NULL),
      ('notification-b','merchant-b','stockout_referral','route-b','B title','B message','2026-11-21T11:00:00Z',NULL);
  `);
  return db;
}

test("notification inbox SQL is tied to the authenticated user and bounded", () => {
  expect(apiSource).toContain(listSql);
  expect(apiSource).toContain(".bind(actor.id).all<");
  expect(apiSource).toContain("if (!actor) return { notifications: []");

  const db = createDatabase();
  try {
    const merchantA = db.query(listSql).all("merchant-a");
    const merchantB = db.query(listSql).all("merchant-b");
    expect(merchantA).toHaveLength(1);
    expect(merchantA[0]).toMatchObject({ id: "notification-a", user_id: "merchant-a" });
    expect(merchantB).toHaveLength(1);
    expect(merchantB[0]).toMatchObject({ id: "notification-b", user_id: "merchant-b" });
    expect(merchantA.some((row) => row.user_id !== "merchant-a")).toBe(false);
  } finally {
    db.close();
  }
});

test("mark-read SQL requires both notification ID and authenticated owner", () => {
  expect(apiSource).toContain(markReadSql);
  expect(apiSource).toContain(".bind(data.notificationId,actor.id).run()");

  const db = createDatabase();
  try {
    const denied = db.query(markReadSql).run("notification-b", "merchant-a");
    expect(denied.changes).toBe(0);
    expect(db.query("SELECT read_at FROM user_notifications WHERE id='notification-b'").get())
      .toEqual({ read_at: null });

    const accepted = db.query(markReadSql).run("notification-a", "merchant-a");
    expect(accepted.changes).toBe(1);
    expect(db.query("SELECT read_at IS NOT NULL AS is_read FROM user_notifications WHERE id='notification-a'").get())
      .toEqual({ is_read: 1 });

    expect(db.query("SELECT title,message,user_id,route_id FROM user_notifications WHERE id='notification-a'").get())
      .toEqual({
        title: "A title",
        message: "A message",
        user_id: "merchant-a",
        route_id: "route-a",
      });
  } finally {
    db.close();
  }
});
