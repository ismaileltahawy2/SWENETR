export type D1BatchReadbackOutcome<TBatch, TReadback> =
  | { kind: "batch"; value: TBatch }
  | { kind: "readback"; value: TReadback }
  | { kind: "unavailable" };

/**
 * Distinguishes a successful batch acknowledgement from an ambiguous batch
 * rejection followed by a durable read-back. A rejected batch promise does not
 * prove rollback: D1 may have committed before the acknowledgement was lost.
 *
 * Callers must supply a primary-backed/session-consistent readback and validate
 * its complete persisted identity before treating it as an idempotent replay.
 */
export async function executeD1BatchWithReadback<TBatch, TReadback>(
  executeBatch: () => Promise<TBatch>,
  readBack: () => Promise<TReadback>,
): Promise<D1BatchReadbackOutcome<TBatch, TReadback>> {
  try {
    return { kind: "batch", value: await executeBatch() };
  } catch (batchError) {
    console.error("SWENETR D1 batch rejected; reconciling by exact readback", batchError);
    try {
      return { kind: "readback", value: await readBack() };
    } catch (readbackError) {
      console.error("SWENETR D1 exact readback failed", readbackError);
      return { kind: "unavailable" };
    }
  }
}
