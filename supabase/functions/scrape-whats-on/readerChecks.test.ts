import { describe, it } from "https://deno.land/std@0.224.0/testing/bdd.ts";
import { expect } from "https://deno.land/std@0.224.0/expect/mod.ts";
import { emptyIsFailure, parseLastGood, readerCheckFailures, readerKinds, type LastGoodRead } from "./readerChecks.ts";
import type { ListedEvent } from "./readerChoice.ts";

const TODAY = "2026-12-20";
const ev = (i: number, extra: Partial<ListedEvent> = {}): ListedEvent => ({ title: `Show number ${i}`, start_date: `2027-01-${String(i + 1).padStart(2, "0")}`, start_time: "19:30:00", venue: "Main Hall", ...extra });
const ten = Array.from({ length: 10 }, (_, i) => ev(i));
const pageOf = (events: ListedEvent[]) => events.map((e) => `${e.title}\n${e.start_date}\n${e.venue ?? ""}`).join("\n");
const raw = (events: ListedEvent[]) => events.map((e) => ({ title: e.title, venue: e.venue }));
const last: LastGoodRead = { events: ten };
const check = (events: ListedEvent[], l: LastGoodRead | null = last, page = pageOf(events), listed = raw(events)) => readerCheckFailures({ raw: listed, events }, page, l, TODAY);

describe("checks on one reading of a text-read page", () => {
  it("passes a reading that matches the page and the last good read", () => {
    expect(check(ten)).toEqual([]);
    expect(check(ten, null)).toEqual([]);
  });
  it("fails when titles join text from more than one line", () => {
    const joined = ten.map((e, i) => (i < 3 ? { title: `${e.title} 2027-01-0${i + 1}`, venue: e.venue } : { title: e.title, venue: e.venue }));
    expect(check(ten, null, pageOf(ten), joined)).toEqual(["titles_not_on_one_line"]);
    // one odd line never moves a page up
    expect(check(ten, null, pageOf(ten), [{ title: "Show number 0 2027-01-01", venue: "Main Hall" }, ...raw(ten.slice(1))])).toEqual([]);
  });
  it("fails when venues are not written on the page", () => {
    const invented = ten.map((e, i) => ({ title: e.title, venue: i < 4 ? "Royal Theatre" : e.venue }));
    expect(check(ten, null, pageOf(ten), invented)).toEqual(["venues_not_on_page"]);
  });
  it("fails on a count far from the last good read, in either direction", () => {
    expect(check(ten.slice(0, 5))).toContain("count_changed");
    expect(check(Array.from({ length: 21 }, (_, i) => ev(i)))).toContain("count_changed");
    expect(check(ten.slice(0, 7))).toEqual([]);
  });
  it("fails when venues or times thin out", () => {
    expect(check(ten.map((e, i) => (i < 3 ? { ...e, venue: null } : e)))).toEqual(["fewer_venues", "details_changed"]);
    expect(check(ten.map((e, i) => (i < 3 ? { ...e, start_time: null } : e)))).toEqual(["fewer_times", "details_changed"]);
  });
  it("fails when events it listed before come back with another title, time or venue", () => {
    expect(check(ten.map((e, i) => (i < 2 ? { ...e, venue: "Studio" } : e)))).toEqual(["details_changed"]);
    expect(check(ten.map((e, i) => (i < 2 ? { ...e, title: `${e.title} with support` } : e)))).toEqual(["details_changed"]);
    expect(check(ten.map((e, i) => (i < 1 ? { ...e, venue: "Studio" } : e)))).toEqual([]);
  });
  it("fails an empty reading only when the last good read had events", () => {
    expect(check([], { events: ten.slice(0, 3) }, "No events listed")).toEqual(["empty"]);
    expect(check([], { events: [] }, "No events listed")).toEqual([]);
    expect(check([], null, "No events listed")).toEqual([]);
  });
  it("ignores history that is too thin or already past", () => {
    expect(check(ten.slice(0, 2), { events: ten.slice(0, 5) })).toEqual([]);
    expect(check(ten.slice(0, 2), { events: ten.map((e) => ({ ...e, start_date: "2026-11-01" })) })).toEqual([]);
  });
});

describe("kinds of page", () => {
  it("come from the page length and its own last good read, never from a source", () => {
    expect(readerKinds(1000, null)).toEqual(["page:short", "first_read"]);
    expect(readerKinds(24000, { events: ten })).toEqual(["page:long"]);
    const many = Array.from({ length: 35 }, (_, i) => ev(i % 28, { venue: `Hall ${i % 6}` }));
    expect(readerKinds(9000, { events: many, runs: true })).toEqual(["page:medium", "venues:many", "events:many", "dates:runs"]);
  });
  it("reads a stored last good read safely", () => {
    expect(parseLastGood(null)).toBe(null);
    expect(parseLastGood({ events: "x" })).toBe(null);
    expect(parseLastGood({ events: [ev(1), { nope: 1 }], runs: true })?.events.length).toBe(1);
  });
});

describe("nothing found is quiet, not a failure", () => {
  const today = "2026-12-21";
  const listing = (dates: string[]) => ({ events: dates.map((d) => ({ title: "A", start_date: d, start_time: null, venue: null })) });
  it("an empty page that was empty last time does not go up to the dearest reader", () => {
    expect(emptyIsFailure(0, listing([]), today)).toBe(false);
    expect(emptyIsFailure(0, listing(["2026-12-01"]), today)).toBe(false);
  });
  it("an empty reading of a page that listed coming events is a drop, and a first read is checked", () => {
    expect(emptyIsFailure(0, listing(["2026-12-28"]), today)).toBe(true);
    expect(emptyIsFailure(0, null, today)).toBe(true);
    expect(emptyIsFailure(3, null, today)).toBe(false);
  });
});
