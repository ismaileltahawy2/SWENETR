import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const routeSource = readFileSync(
  resolve(import.meta.dir, "../src/lib/api/route.functions.ts"),
  "utf8",
);

test("stockout notification INSERT bindings match their SQL placeholders", () => {
  const notificationStatements = [
    ...routeSource.matchAll(
      /db\.prepare\(\s*"(INSERT INTO user_notifications \(id,user_id,kind,route_id,title,message\) VALUES \(\?,\?,'stockout_referral',\?,\?,\?\))"\s*,?\s*\)\.bind\(([^)]*)\)/g,
    ),
  ];

  expect(notificationStatements).toHaveLength(2);

  const boundArguments = notificationStatements.map(([, sql, bindings]) => {
    const placeholderCount = (sql.match(/\?/g) ?? []).length;
    const argumentNames = bindings.split(",").map((value) => value.trim());
    expect(argumentNames).toHaveLength(placeholderCount);
    return argumentNames;
  });

  expect(boundArguments).toEqual([
    ["originNotificationId", "actor.id", "routeId", "title", "originMessage"],
    ["receiverNotificationId", "receiver.owner_id", "routeId", "title", "receiverMessage"],
  ]);
});
