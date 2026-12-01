import { describe, expect, it } from "bun:test";
import { feedSwatches, groupArt, groupArtCategory } from "./eventGroupLook";

describe("event group look", () => {
  it("reuses a category illustration when the group name matches one", () => {
    expect(groupArtCategory("Live music")).toBe("music");
    expect(groupArtCategory("Theatre")).toBe("arts-theatre");
    expect(groupArtCategory("Comedy")).toBe("comedy");
  });
  it("has no match for a seasonal theme, so one picture is made", () => {
    expect(groupArtCategory("Christmas")).toBeNull();
    expect(groupArt({ name: "Christmas" })).toBeNull();
  });
  it("a saved picture wins over any category, and an owner pick over the name match", () => {
    expect(groupArt({ name: "Live music", art_image_url: "https://x/y.webp" })).toEqual({ imageUrl: "https://x/y.webp" });
    expect(groupArt({ name: "Live music", art_category: "nightlife" })).toEqual({ category: "nightlife" });
  });
  it("swatches come only from the feed's own colours, de-duplicated", () => {
    expect(feedSwatches({ illustration_primary_color: "#58ffbc", branding_config: { primary_color: "#58FFBC", illustration_color_palette: ["#3b82f6", "nope", "#ffffff"] } }))
      .toEqual(["#58FFBC", "#3B82F6"]);
  });
});
