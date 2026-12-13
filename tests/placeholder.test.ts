import { describe, expect, it } from "vitest";
import { placeholderLine } from "../src/placeholder";

describe("placeholderLine", () => {
  it("builds the placeholder line with name and char count", () => {
    expect(placeholderLine("applicants.csv", 1234)).toBe(
      "received applicants.csv — 1234 chars",
    );
  });

  it("handles empty files", () => {
    expect(placeholderLine("empty.csv", 0)).toBe("received empty.csv — 0 chars");
  });
});
