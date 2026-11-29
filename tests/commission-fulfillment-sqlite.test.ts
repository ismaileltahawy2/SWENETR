import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { calculateCommissionAllocation } from "../src/lib/commerce/commission-policy";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDirectory = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDirectory)
    .filter((name) => /^\d{4}_.*\.sql$/.test(name))
    .sort()) {
    const migration = readFileSync(join(migrationDirectory, file), "utf8");
      if (migration.replace(/--.*$/gm, "").trim()) db.exec(migration);
  }
  db.query(`INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
    VALUES ('commission-merchant','Merchant','merchant@example.invalid','hash','salt','merchant')`).run();
  db.query(`INSERT INTO products (id,owner_id,title,price_minor,stock,status)
    VALUES ('commission-product','commission-merchant','Test product',100000,3,'active')`).run();
  db.query(`INSERT INTO orders
    (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
     quantity,unit_price_minor,total_minor,currency,status)
    VALUES ('commission-order','commission-product','commission-merchant','Customer',
      '01000000000','Test address',1,100000,100000,'EGP','accepted')`).run();
  return db;
}

test("fulfilled order commits one immutable commission allocation and four reserved components", () => {
  const db = createDatabase();
  try {
    const plan = calculateCommissionAllocation(100000);
    const allocationId = "commission-allocation";
    const idempotencyKey = "commission:order:commission-order";

    db.transaction(() => {
      db.query("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted'")
        .run("commission-order", "commission-merchant");
      db.query(`INSERT INTO commission_allocations
        (id,order_id,idempotency_key,currency,gross_minor,commission_rate_numerator,
         commission_rate_denominator,commission_minor,project_share_minor,
         vertical_referral_share_minor,horizontal_referral_share_minor,
         merchant_association_share_minor,policy_version,status)
        SELECT ?,?,?,?,?,250,10000,?,?,?,?,?,'commission-v2.5-fixed-50-20-20-10','reserved'
        WHERE changes()=1`).run(
          allocationId,"commission-order",idempotencyKey,"EGP",100000,
          plan.commissionMinor,plan.components.project,plan.components.verticalReferral,
          plan.components.horizontalReferral,plan.components.merchantAssociation,
        );
      for (const [key,amount] of [
        ["project",plan.components.project],
        ["vertical_referral",plan.components.verticalReferral],
        ["horizontal_referral",plan.components.horizontalReferral],
        ["merchant_association",plan.components.merchantAssociation],
      ] as const) {
        db.query(`INSERT INTO commission_allocation_components
          (id,allocation_id,component_key,amount_minor,currency)
          SELECT ?,?,?,?,? WHERE EXISTS (
            SELECT 1 FROM commission_allocations WHERE id=? AND order_id=?
          )`).run(`component-${key}`,allocationId,key,amount,"EGP",allocationId,"commission-order");
      }
      db.query(`INSERT INTO order_events (id,order_id,event_type,note)
        VALUES ('commission-fulfilled-event','commission-order','fulfilled','Fulfillment completed')`).run();
    })();

    expect(db.query("SELECT status FROM orders WHERE id='commission-order'").get())
      .toEqual({ status: "fulfilled" });
    expect(db.query(`SELECT gross_minor,commission_minor,project_share_minor,
      vertical_referral_share_minor,horizontal_referral_share_minor,
      merchant_association_share_minor,policy_version,status
      FROM commission_allocations WHERE order_id='commission-order'`).get()).toEqual({
        gross_minor:100000,
        commission_minor:2500,
        project_share_minor:1250,
        vertical_referral_share_minor:500,
        horizontal_referral_share_minor:500,
        merchant_association_share_minor:250,
        policy_version:"commission-v2.5-fixed-50-20-20-10",
        status:"reserved",
      });
    expect(db.query(`SELECT component_key,amount_minor,status
      FROM commission_allocation_components ORDER BY component_key`).all()).toEqual([
        {component_key:"horizontal_referral",amount_minor:500,status:"reserved"},
        {component_key:"merchant_association",amount_minor:250,status:"reserved"},
        {component_key:"project",amount_minor:1250,status:"reserved"},
        {component_key:"vertical_referral",amount_minor:500,status:"reserved"},
      ]);

    expect(db.query("SELECT event_type FROM order_events WHERE id='commission-fulfilled-event'").get())
      .toEqual({ event_type: "fulfilled" });

    expect(() => db.query("UPDATE orders SET total_minor=1 WHERE id='commission-order'").run())
      .toThrow(/financial snapshot is immutable/);
    expect(() => db.query("UPDATE orders SET status='accepted' WHERE id='commission-order'").run())
      .toThrow(/status is immutable/);

    db.query(`INSERT INTO orders
      (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
       quantity,unit_price_minor,total_minor,currency,status)
      VALUES ('commission-order-incomplete','commission-product','commission-merchant',
        'Customer','01000000000','Test address',1,100000,100000,'EGP','fulfilled')`).run();
    expect(() => db.query(`INSERT INTO order_events (id,order_id,event_type,note)
      VALUES ('commission-incomplete-event','commission-order-incomplete','fulfilled','Missing allocation')`).run())
      .toThrow(/requires four conserved commission components/);

    expect(() => db.query(`UPDATE commission_allocations SET commission_minor=1
      WHERE order_id='commission-order'`).run()).toThrow(/immutable/);
    expect(() => db.query(`DELETE FROM commission_allocations
      WHERE order_id='commission-order'`).run()).toThrow(/retained/);
    expect(() => db.query(`UPDATE commission_allocation_components SET amount_minor=0
      WHERE allocation_id=?`).run(allocationId)).toThrow(/immutable/);
    expect(() => db.query(`DELETE FROM commission_allocation_components
      WHERE allocation_id=?`).run(allocationId)).toThrow(/retained/);
  } finally {
    db.close();
  }
});
