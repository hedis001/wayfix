import { describe, expect, it } from "vitest";
import {
  assertPublicHost,
  isPublicAddress,
  parseScanUrl,
  UnsafeUrlError,
} from "../src/url-safety.ts";

describe("isPublicAddress", () => {
  it.each([
    ["93.184.215.14", true],
    ["2606:4700:4700::1111", true],
    ["127.0.0.1", false],
    ["10.1.2.3", false],
    ["172.16.0.1", false],
    ["192.168.1.1", false],
    ["169.254.169.254", false], // cloud metadata
    ["100.64.0.1", false], // carrier-grade NAT
    ["0.0.0.0", false],
    ["::1", false],
    ["fd00::1", false],
    ["fe80::1", false],
    ["::ffff:127.0.0.1", false], // IPv4-mapped loopback
    ["::ffff:169.254.169.254", false],
    ["not-an-ip", false],
  ])("%s -> %s", (ip, expected) => {
    expect(isPublicAddress(ip)).toBe(expected);
  });
});

describe("parseScanUrl", () => {
  it("adds https to bare domains and drops the fragment", () => {
    expect(parseScanUrl("example.com/shop#top").href).toBe("https://example.com/shop");
  });

  it.each([
    ["ftp://example.com", "unsupported_protocol"],
    ["file:///etc/passwd", "unsupported_protocol"],
    ["https://user:pw@example.com", "credentials_in_url"],
    ["https://example.com:8080", "blocked_port"],
    ["http://[::1", "invalid_url"],
  ])("refuses %s (%s)", (input, code) => {
    expect(() => parseScanUrl(input)).toThrow(expect.objectContaining({ code }));
  });

  it("allows any port on allowlisted hosts", () => {
    expect(parseScanUrl("http://localhost:3100", ["localhost"]).port).toBe("3100");
  });
});

describe("assertPublicHost", () => {
  it("refuses loopback names and literals", async () => {
    await expect(assertPublicHost("localhost")).rejects.toBeInstanceOf(UnsafeUrlError);
    await expect(assertPublicHost("127.0.0.1")).rejects.toMatchObject({ code: "private_address" });
    await expect(assertPublicHost("[::1]")).rejects.toMatchObject({ code: "private_address" });
  });

  it("lets allowlisted hosts through", async () => {
    await expect(assertPublicHost("localhost", ["localhost"])).resolves.toBeUndefined();
  });
});
