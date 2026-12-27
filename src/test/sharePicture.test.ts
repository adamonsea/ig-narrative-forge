import { describe, expect, it } from "vitest";
import {
  NO_SHARE_COPY, SHARE, SHARE_RENDER_MESSAGE, ensureShareCopy, isPublisherCopy, jpegSize, makeShareCopy, removeShareCopy, shareCopyPath,
  shareFields, sharePictureUrl, shareRenderAlertLine, shareSourceUrl, storedFile,
} from "@/lib/sharePicture";
import { shareHead, storyPreviewPicture } from "@/lib/shareMeta";

const SUPA = "https://db.example";
const COVER = `${SUPA}/storage/v1/object/public/visuals/story-abc-123.webp`;

/** A minimal real JPEG header: SOI, an APP0 segment, then a baseline frame header carrying the size. */
function jpeg(width: number, height: number, bytes = 2000): Uint8Array {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03];
  const out = new Uint8Array(Math.max(bytes, head.length));
  out.set(head);
  return out;
}

function world(reply: (url: string, init?: RequestInit) => Uint8Array | null) {
  const files = new Map<string, { bytes: Uint8Array; type: string }>();
  const stories = new Map<string, any>();
  const asked: { url: string; accept: string | null }[] = [];
  const counts = { renders: 0 };
  const db = {
    storage: { from: (bucket: string) => ({
      upload: async (path: string, bytes: Uint8Array, o: { contentType: string }) => { files.set(`${bucket}/${path}`, { bytes, type: o.contentType }); return { error: null }; },
      remove: async (paths: string[]) => { paths.forEach((p) => files.delete(`${bucket}/${p}`)); return { error: null }; },
    }) },
    from: (table: string) => table === "system_logs" ? { insert: async (r: any) => { if (r.message === SHARE_RENDER_MESSAGE) counts.renders++; return { error: null }; } } : ({ update: (v: any) => ({ eq: (_c: string, id: string) => ({ eq: (_c2: string, cover: string) => ({ select: async () => {
      const s = stories.get(id);
      if (!s || s.cover_illustration_url !== cover) return { data: [] };
      Object.assign(s, v); return { data: [{ id }] };
    } }) }) }) }) as any,
  };
  const fetchImpl = async (url: string, init?: RequestInit) => {
    asked.push({ url, accept: new Headers(init?.headers).get("accept") });
    const b = reply(url, init);
    return b ? new Response(b as unknown as BodyInit, { status: 200 }) : new Response("no", { status: 404 });
  };
  return { db, files, stories, asked, fetchImpl, get renders() { return counts.renders; } };
}

describe("the JPG copy of a story picture", () => {
  it("reads a JPEG's real size and refuses anything else", () => {
    expect(jpegSize(jpeg(1200, 800))).toEqual({ width: 1200, height: 800 });
    expect(jpegSize(new TextEncoder().encode("RIFF....WEBPVP8 "))).toBeNull();
    expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  });

  it("is saved in the same folder with the same name and .jpg", () => {
    expect(shareCopyPath("story-abc-123.webp")).toBe("story-abc-123.jpg");
    expect(shareCopyPath("feed/stories/s1/cover-9.webp")).toBe("feed/stories/s1/cover-9.jpg");
    expect(shareCopyPath("feed/stories/s1/cover-9.jpg")).toBe("feed/stories/s1/cover-9-share.jpg");
    expect(storedFile(COVER, SUPA)).toEqual({ bucket: "visuals", path: "story-abc-123.webp" });
    expect(storedFile("https://elsewhere.example/a.webp", SUPA)).toBeNull();
  });

  it("is made from our own storage as a real JPG, asked for without WebP, and recorded with its real size", async () => {
    const w = world(() => jpeg(1000, 667, 85_000));
    const copy = await makeShareCopy(w.db, SUPA, COVER, w.fetchImpl);
    expect(copy).toEqual({ cover_share_url: `${SUPA}/storage/v1/object/public/visuals/story-abc-123.jpg`, cover_share_width: 1000, cover_share_height: 667, cover_share_bytes: 85_000 });
    expect(w.asked[0]).toEqual({ url: shareSourceUrl(COVER, 72), accept: "image/jpeg" });
    expect(w.asked[0]!.url).toContain("/storage/v1/render/image/public/visuals/story-abc-123.webp?width=1000&height=1000");
    expect(w.renders).toBe(1);
    expect(w.files.get("visuals/story-abc-123.jpg")).toMatchObject({ type: "image/jpeg" });
    expect(w.files.get("visuals/story-abc-123.jpg")!.bytes.length).toBeLessThanOrEqual(SHARE.maxBytes);
  });

  it("steps the quality down until the file is under 150 KB, and never keeps a picture over 1000px", async () => {
    const w = world((url) => jpeg(1000, 667, url.includes("quality=72") ? 220_000 : url.includes("quality=62") ? 160_000 : 140_000));
    const copy = await makeShareCopy(w.db, SUPA, COVER, w.fetchImpl);
    expect(copy?.cover_share_bytes).toBe(140_000);
    expect(w.asked.map((a) => a.url.match(/quality=(\d+)/)![1])).toEqual(["72", "62", "52"]);
    const big = world(() => jpeg(1200, 800, 90_000));
    expect(await makeShareCopy(big.db, SUPA, COVER, big.fetchImpl)).toBeNull();
    expect(SHARE).toMatchObject({ maxSide: 1000, maxBytes: 150_000 });
  });

  it("made in our own code uses no storage conversion, from the bytes in hand or the stored picture", async () => {
    const seen: number[] = [];
    const encode = async (b: Uint8Array) => { seen.push(b.length); return { bytes: jpeg(1000, 667, 70_000), width: 1000, height: 667 }; };
    const w = world(() => new Uint8Array(555));
    const copy = await makeShareCopy(w.db, SUPA, COVER, w.fetchImpl, { bytes: new Uint8Array(999), encode });
    expect(copy).toMatchObject({ cover_share_width: 1000, cover_share_height: 667, cover_share_bytes: 70_000 });
    expect(w.asked).toHaveLength(0);
    await makeShareCopy(w.db, SUPA, COVER, w.fetchImpl, { encode });
    expect(w.asked.map((a) => a.url)).toEqual([COVER]);
    expect(seen).toEqual([999, 555]);
    expect(w.renders).toBe(0);
  });

  it("falls back to storage, counted, when our own encoder can't; and not at all when told not to", async () => {
    const w = world(() => jpeg(1000, 667, 80_000));
    const broken = async () => null;
    expect(await makeShareCopy(w.db, SUPA, COVER, w.fetchImpl, { bytes: new Uint8Array(9), encode: broken, render: false })).toBeNull();
    expect(w.renders).toBe(0);
    expect(await makeShareCopy(w.db, SUPA, COVER, w.fetchImpl, { bytes: new Uint8Array(9), encode: broken })).not.toBeNull();
    expect(w.renders).toBe(1);
  });

  it("warns once the month's storage conversions pass 80% of the included 100", () => {
    expect(shareRenderAlertLine(79)).toBeNull();
    expect(shareRenderAlertLine(80)).toBe("JPG copies made by storage this month: 80 of 100 included. Above that Supabase charges $5 per 1,000 pictures.");
  });

  it("makes no copy when the reply isn't a real JPG, for a publisher's photo, or outside our storage", async () => {
    const webp = world(() => new TextEncoder().encode("RIFF0000WEBPVP8 ........"));
    expect(await makeShareCopy(webp.db, SUPA, COVER, webp.fetchImpl)).toBeNull();
    expect(webp.files.size).toBe(0);
    const w = world(() => jpeg(1000, 667));
    const publisher = `${SUPA}/storage/v1/object/public/topic-assets/f/stories/s/publisher-12.webp`;
    expect(isPublisherCopy(publisher)).toBe(true);
    expect(await makeShareCopy(w.db, SUPA, publisher, w.fetchImpl)).toBeNull();
    expect(await makeShareCopy(w.db, SUPA, "https://paper.example/photo.jpg", w.fetchImpl)).toBeNull();
    expect(w.asked).toHaveLength(0);
    expect(await shareFields(w.db, SUPA, null, w.fetchImpl)).toEqual(NO_SHARE_COPY);
  });

  it("is made on demand once, then reused", async () => {
    const w = world(() => jpeg(1000, 667));
    const story = { id: "s1", cover_illustration_url: COVER, cover_share_url: null as string | null };
    w.stories.set("s1", story);
    const first = await ensureShareCopy(w.db, SUPA, story, w.fetchImpl);
    expect(first?.cover_share_url).toBe(`${SUPA}/storage/v1/object/public/visuals/story-abc-123.jpg`);
    expect(story.cover_share_url).toBe(first!.cover_share_url);
    await ensureShareCopy(w.db, SUPA, story, w.fetchImpl);
    expect(w.asked).toHaveLength(1);
  });

  it("is not recorded if the picture was replaced while the copy was being made", async () => {
    const w = world(() => jpeg(1000, 667));
    w.stories.set("s1", { id: "s1", cover_illustration_url: `${SUPA}/storage/v1/object/public/visuals/story-new.webp`, cover_share_url: null });
    expect(await ensureShareCopy(w.db, SUPA, { id: "s1", cover_illustration_url: COVER }, w.fetchImpl)).toBeNull();
    expect(w.stories.get("s1").cover_share_url).toBeNull();
  });

  it("goes when its picture is deleted", async () => {
    const w = world(() => jpeg(1000, 667));
    const copy = await makeShareCopy(w.db, SUPA, COVER, w.fetchImpl);
    await removeShareCopy(w.db, SUPA, copy!.cover_share_url);
    expect(w.files.size).toBe(0);
  });

  it("gives places that can't show WebP the copy, a PNG or JPG as it is, and never a WebP", () => {
    expect(sharePictureUrl(COVER, `${SUPA}/x.jpg`)).toBe(`${SUPA}/x.jpg`);
    expect(sharePictureUrl(COVER, null)).toBeNull();
    expect(sharePictureUrl(`${SUPA}/a.png`, null)).toBe(`${SUPA}/a.png`);
  });
});

describe("a story's link preview picture", () => {
  const REAL = "https://fpoywkjgdapgjtdeooak.supabase.co/storage/v1/object/public/visuals/story-abc.webp";
  const row = { id: "11111111-1111-4111-8111-111111111111", title: "T", cover_illustration_url: REAL, cover_share_url: null as string | null, cover_share_width: null as number | null, cover_share_height: null as number | null };

  it("is the JPG copy with its real size", () => {
    const p = storyPreviewPicture({ ...row, cover_share_url: REAL.replace(".webp", ".jpg"), cover_share_width: 1200, cover_share_height: 800 }, null);
    expect(p).toEqual({ image: REAL.replace(".webp", ".jpg"), imageWidth: 1200, imageHeight: 800 });
    const tags = shareHead({ title: "T", description: "D", url: "https://curatr.pro/@x/story/1", ...p }).meta!;
    expect(tags).toContainEqual({ property: "og:image", content: REAL.replace(".webp", ".jpg") });
    expect(tags).toContainEqual({ name: "twitter:image", content: REAL.replace(".webp", ".jpg") });
    expect(tags).toContainEqual({ property: "og:image:width", content: "1200" });
    expect(tags).toContainEqual({ property: "og:image:height", content: "800" });
  });

  it("with no copy keeps the WebP, makes nothing, and states no size", () => {
    const p = storyPreviewPicture(row, null);
    expect(p).toEqual({ image: REAL });
    const tags = shareHead({ title: "T", description: "D", url: "u", ...p }).meta!;
    expect(tags.some((t) => t["property"] === "og:image:width")).toBe(false);
  });

  it("leaves a credited source photo and a feed logo as they are", () => {
    expect(storyPreviewPicture({ ...row, cover_illustration_url: "https://paper.example/photo.jpg" }, null)).toEqual({ image: "https://paper.example/photo.jpg" });
    expect(storyPreviewPicture(null, "https://x/logo.png")).toEqual({ image: "https://x/logo.png" });
  });
});
