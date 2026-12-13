import { describe, expect, it } from "vitest";
import { formatError } from "../src/errors";

describe("formatError", () => {
  it("uses the message of a real Error", () => {
    expect(formatError(new Error("read failed"))).toBe("read failed");
  });

  it("stringifies anything else thrown", () => {
    expect(formatError("boom")).toBe("boom");
    expect(formatError(42)).toBe("42");
    expect(formatError(null)).toBe("null");
    expect(formatError(undefined)).toBe("undefined");
  });
});
