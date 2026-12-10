import { createServerFn } from "@tanstack/react-start";
import { requireDb } from "../server/identity-context.server";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

/** Public aggregate counters only; never exposes user, product, or order records. */
export const getPublicStats = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const ip = requestIp();
  if (!ip) return { registrations: 0, products: 0, orders: 0, completed: 0 };
  const rateKey = await digestKey("public-platform-stats:" + ip);
  if (await incrementRateLimit(db, rateKey) > 60) {
    return { registrations: 0, products: 0, orders: 0, completed: 0 };
  }
  const row = await db.prepare("SELECT (SELECT COUNT(*) FROM users) AS registrations, (SELECT COUNT(*) FROM products WHERE status='active' AND deleted_at IS NULL) AS products, (SELECT COUNT(*) FROM orders) AS orders, (SELECT COUNT(*) FROM orders WHERE status='fulfilled') AS completed").first<{registrations:number;products:number;orders:number;completed:number}>();
  return { registrations: row?.registrations ?? 0, products: row?.products ?? 0, orders: row?.orders ?? 0, completed: row?.completed ?? 0 };
});
