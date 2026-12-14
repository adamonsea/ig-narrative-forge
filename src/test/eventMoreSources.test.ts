import { describe, expect, it } from "vitest";
import { eventMoreSources } from "@/lib/eventMoreSources";

describe("eventMoreSources", () => {
  const primary = { source_name: "Brighton Dome", source_url: "https://brightondome.org/a" };
  it("credits every other source once, with a web link", () => {
    expect(eventMoreSources(primary, [
      { name: "Brighton.co.uk", url: "https://brighton.co.uk/x" },
      { name: "brighton.co.uk", url: "https://brighton.co.uk/y" },
      { name: "Brighton Dome", url: "https://brightondome.org/b" },
      { name: "No link", url: "javascript:alert(1)" },
    ])).toEqual([{ name: "Brighton.co.uk", url: "https://brighton.co.uk/x" }]);
  });
  it("ignores missing or malformed data", () => {
    expect(eventMoreSources(primary, null)).toEqual([]);
    expect(eventMoreSources(primary, [{ name: 3 }])).toEqual([]);
  });
});
