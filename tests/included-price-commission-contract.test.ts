import { expect, test } from "bun:test";
import { calculateIncludedPrice } from "../src/lib/commerce/included-price";
import { calculateCommissionAllocation } from "../src/lib/commerce/commission-allocation";

test("included-price example keeps merchant base distinct from customer payable total", () => {
  const price = calculateIncludedPrice(50_000);
  expect(price.baseMinor).toBe(50_000);
  expect(price.includedShareMinor).toBe(500);
  expect(price.payableMinor).toBe(50_500);
});

test("commission on the 500 EGP base splits 50/40/10 into 2.50/2.00/0.50 EGP", () => {
  const price = calculateIncludedPrice(50_000);
  const allocation = calculateCommissionAllocation(price.baseMinor);
  expect(allocation.commissionMinor).toBe(500);
  expect(allocation.projectShareMinor).toBe(250);
  expect(allocation.referralShareMinor).toBe(200);
  expect(allocation.associationPoolMinor).toBe(50);
  expect(
    allocation.projectShareMinor +
      allocation.referralShareMinor +
      allocation.associationPoolMinor,
  ).toBe(allocation.commissionMinor);
});
