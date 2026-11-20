export type CommissionAllocatedEventDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

const INSERT_COMMISSION_ALLOCATED_EVENT_SQL = "INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated','تم تسجيل تقسيم العمولة؛ الحصص المستحقة محمية، وغير المستحقة حُوّلت لفائض الميزانية، والمبالغ الملتبسة قيد المراجعة',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)";

/** Prepare the existing commission-allocation audit event without executing it. */
export function buildCommissionAllocatedEventStatement(input: {
  db: CommissionAllocatedEventDb;
  eventId: string;
  orderId: string;
  actorUserId: string;
  allocationId: string;
}): unknown {
  return input.db.prepare(INSERT_COMMISSION_ALLOCATED_EVENT_SQL).bind(
    input.eventId,
    input.orderId,
    input.actorUserId,
    input.allocationId,
  );
}
