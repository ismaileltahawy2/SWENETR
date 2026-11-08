import { describe, expect, test } from "bun:test";
import { isFxDisplayQuoteFresh, isFxDisplayQuoteTimestampPairValid } from "../src/lib/commerce/fx-display-quote-freshness";

const nowMs=Date.parse("2026-11-08T08:00:00.000Z");
const input={asOf:"2026-11-08T07:59:00.000Z",sourceId:"approved-provider",nowMs,maxAgeMs:300_000};

describe("product display FX quote freshness",()=>{
  test("accepts recent explicit UTC instants",()=>expect(isFxDisplayQuoteFresh(input)).toBe(true));
  test("accepts explicit numeric timezone offsets",()=>expect(isFxDisplayQuoteFresh({...input,asOf:"2026-11-08T10:59:00+03:00"})).toBe(true));
  test("rejects stale observations",()=>expect(isFxDisplayQuoteFresh({...input,asOf:"2026-11-08T07:00:00.000Z"})).toBe(false));
  test("rejects future observations unless bounded skew is explicitly allowed",()=>{
    expect(isFxDisplayQuoteFresh({...input,asOf:"2026-11-08T08:00:01.000Z"})).toBe(false);
    expect(isFxDisplayQuoteFresh({...input,asOf:"2026-11-08T08:00:01.000Z",maxFutureSkewMs:2_000})).toBe(true);
  });
  test("rejects ambiguous, impossible, and unknown-offset timestamps",()=>{
    for(const asOf of ["2026-11-08","2026-11-08T08:00:00","2026-02-30T08:00:00Z","2026-11-08T08:00:00-00:00","2026-11-08T08:00:00+14:01"]){
      expect(isFxDisplayQuoteFresh({...input,asOf})).toBe(false);
    }
  });
  test("rejects invalid source and age controls",()=>{
    expect(isFxDisplayQuoteFresh({...input,sourceId:" "})).toBe(false);
    expect(isFxDisplayQuoteFresh({...input,maxAgeMs:0})).toBe(false);
  });
});

describe("product display FX publication/retrieval timestamp pair",()=>{
  test("accepts retrieval after publication and before now",()=>{
    expect(isFxDisplayQuoteTimestampPairValid({
      publishedAt:"2026-11-08T07:59:00.000Z",
      retrievedAt:"2026-11-08T07:59:30.000Z",
      sourceId:"approved-provider",
      nowMs,
      maxAgeMs:300_000,
    })).toBe(true);
  });
  test("rejects retrieval before publication",()=>{
    expect(isFxDisplayQuoteTimestampPairValid({
      publishedAt:"2026-11-08T07:59:30.000Z",
      retrievedAt:"2026-11-08T07:59:00.000Z",
      sourceId:"approved-provider",
      nowMs,
      maxAgeMs:300_000,
    })).toBe(false);
  });
  test("rejects future retrieval timestamps",()=>{
    expect(isFxDisplayQuoteTimestampPairValid({
      publishedAt:"2026-11-08T07:59:00.000Z",
      retrievedAt:"2026-11-08T08:00:01.000Z",
      sourceId:"approved-provider",
      nowMs,
      maxAgeMs:300_000,
    })).toBe(false);
  });
});
