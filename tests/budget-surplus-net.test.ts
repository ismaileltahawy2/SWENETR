import { describe, expect, test } from "bun:test";
import { calculateTahawyNetTotals } from "../src/lib/commerce/budget-surplus-net";

describe("exact TAHAWY Budget Surplus net calculation", () => {
  test("subtracts 39-digit linked reversals without precision loss", () => {
    const gross = "100000000000000000000000000000000000000";
    expect(calculateTahawyNetTotals([
      { allocation_id:"allocation-a",component_key:"association",currency:"EGP",amount_text:gross,entry_side:"credit" },
      { allocation_id:"allocation-a",component_key:"association",currency:"EGP",amount_text:"1",entry_side:"reversal" },
    ])).toEqual({
      ok:true,
      totals:[{
        allocation_id:"allocation-a",component_key:"association",currency:"EGP",
        amount_tahawy:"99999999999999999999999999999999999999",
      }],
    });
  });

  test("keeps allocation, component, and currency totals separate", () => {
    const result = calculateTahawyNetTotals([
      { allocation_id:"a",component_key:"association",currency:"EGP",amount_text:"100",entry_side:"credit" },
      { allocation_id:"a",component_key:"association",currency:"EGP",amount_text:"20",entry_side:"reversal" },
      { allocation_id:"a",component_key:"other",currency:"EGP",amount_text:"50",entry_side:"credit" },
      { allocation_id:"b",component_key:"association",currency:"USD",amount_text:"9",entry_side:"credit" },
    ]);
    expect(result).toEqual({
      ok:true,
      totals:[
        { allocation_id:"a",component_key:"association",currency:"EGP",amount_tahawy:"80" },
        { allocation_id:"a",component_key:"other",currency:"EGP",amount_tahawy:"50" },
        { allocation_id:"b",component_key:"association",currency:"USD",amount_tahawy:"9" },
      ],
    });
  });

  test("fails closed for non-canonical amount text", () => {
    expect(calculateTahawyNetTotals([
      { allocation_id:"a",component_key:"association",currency:"EGP",amount_text:"0500",entry_side:"credit" },
    ])).toMatchObject({ ok:false,code:"non_canonical_amount" });
  });

  test("fails closed if reversals exceed the source-side total", () => {
    expect(calculateTahawyNetTotals([
      { allocation_id:"a",component_key:"association",currency:"EGP",amount_text:"10",entry_side:"credit" },
      { allocation_id:"a",component_key:"association",currency:"EGP",amount_text:"11",entry_side:"reversal" },
    ])).toMatchObject({ ok:false,code:"negative_net" });
  });
  test("is independent of SQL row-return order when reversals precede credits", () => {
    const result = calculateTahawyNetTotals([
      { allocation_id:"a",component_key:"association",currency:"EGP",amount_text:"20",entry_side:"reversal" },
      { allocation_id:"a",component_key:"association",currency:"EGP",amount_text:"100",entry_side:"credit" },
    ]);
    expect(result).toEqual({
      ok:true,
      totals:[{ allocation_id:"a",component_key:"association",currency:"EGP",amount_tahawy:"80" }],
    });
  });

});
