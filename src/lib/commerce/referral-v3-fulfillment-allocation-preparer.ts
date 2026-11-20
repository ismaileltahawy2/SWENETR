import { loadReferralV3FulfillmentPreflights } from "./referral-v3-fulfillment-batch-plan";

type FulfillmentAllocation = {
  referralTreeShareMinor: number;
  transactionReferralShareMinor: number;
};
type FulfillmentTahawyAllocation = {
  referralTreeTahawy: bigint;
  transactionReferralTahawy: bigint;
};

export async function prepareReferralV3FulfillmentAllocation(input: {
  db: never;
  enabled: boolean;
  orderId: string;
  merchantId: string;
  customerId: string | null;
  allocation: FulfillmentAllocation;
  baseAllocation: FulfillmentAllocation;
  tahawyAllocation: FulfillmentTahawyAllocation;
  baseTahawyAllocation: FulfillmentTahawyAllocation;
}): Promise<
  | { ok: true; allocation: FulfillmentAllocation; tahawyAllocation: FulfillmentTahawyAllocation }
  | { ok: false; message: string }
> {
  const hasReferralShare = input.allocation.referralTreeShareMinor
    + input.allocation.transactionReferralShareMinor > 0
    || input.tahawyAllocation.referralTreeTahawy
      + input.tahawyAllocation.transactionReferralTahawy > 0n;

  if (!input.enabled || !hasReferralShare) {
    return {
      ok: true,
      allocation: input.allocation,
      tahawyAllocation: input.tahawyAllocation,
    };
  }

  if (!input.customerId) {
    return {
      ok: false,
      message: "لا يمكن تشغيل مسار V3 لهذا الطلب دون هوية عميل موثقة؛ لم تُنشأ قيود مالية.",
    };
  }

  let preflights: Awaited<ReturnType<typeof loadReferralV3FulfillmentPreflights>>;
  try {
    preflights = await loadReferralV3FulfillmentPreflights(
      input.db,
      input.orderId,
      input.merchantId,
      input.customerId,
    );
  } catch {
    return {
      ok: false,
      message: "تعذر قراءة أدلة الإحالة اللازمة لمسار V3؛ أوقفنا إتمام الطلب دون إنشاء قيود مالية.",
    };
  }

  const { merchantAncestry, customerAncestry, routePreflight } = preflights;
  if (!merchantAncestry.evidence.authoritativeComplete
    || !customerAncestry.evidence.authoritativeComplete
    || !routePreflight.evidence.authoritativeComplete) {
    return {
      ok: false,
      message: "تعذر التحقق الكامل من مسارات الإحالة الرأسية والأفقية؛ أوقفنا إتمام الطلب دون إنشاء قيود مالية.",
    };
  }

  // Preserve the original broad-mechanism source pools until V3 settlement.
  return {
    ok: true,
    allocation: {
      ...input.allocation,
      referralTreeShareMinor: input.baseAllocation.referralTreeShareMinor,
      transactionReferralShareMinor: input.baseAllocation.transactionReferralShareMinor,
    },
    tahawyAllocation: {
      ...input.tahawyAllocation,
      referralTreeTahawy: input.baseTahawyAllocation.referralTreeTahawy,
      transactionReferralTahawy: input.baseTahawyAllocation.transactionReferralTahawy,
    },
  };
}
