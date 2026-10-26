import { expect, test } from "bun:test";
import { isValidClientIp } from "../src/lib/commerce/client-ip";

test("accepts valid IPv4 client addresses", () => {
  for (const ip of ["127.0.0.1", "192.168.1.10", "255.255.255.255"]) {
    expect(isValidClientIp(ip)).toBe(true);
  }
});

test("accepts valid IPv6 client addresses", () => {
  for (const ip of ["::1", "::", "2001:db8::1", "2001:db8:0:1:2:3:4:5"]) {
    expect(isValidClientIp(ip)).toBe(true);
  }
});

test("rejects missing, malformed, or client-supplied proxy-chain values", () => {
  for (const ip of [
    "", " ", "unknown", "localhost", "127.1", "256.1.1.1",
    "192.168.1.1:443", "192.168.1.1, 10.0.0.1", "2001:db8:::1",
    "1:2:3:4:5:6:7:8:9", ":1:2:3:4:5:6:7:8", "1:2:3:4:5:6:7:8:", "fe80::1%eth0",
  ]) {
    expect(isValidClientIp(ip)).toBe(false);
  }
});

test("trims surrounding whitespace without accepting extra address data", () => {
  expect(isValidClientIp(" 203.0.113.4 ")).toBe(true);
  expect(isValidClientIp("203.0.113.4, 10.0.0.1")).toBe(false);
});
