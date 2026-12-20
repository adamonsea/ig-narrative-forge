import { describe, it } from "https://deno.land/std@0.224.0/testing/bdd.ts";
import { expect } from "https://deno.land/std@0.224.0/expect/mod.ts";
import { CHEAPER_READERS, MATCHING_RUNS, chooseReader, eventDifferences, isReaderModel, sameEvents, type ListedEvent } from "./readerChoice.ts";
import { parseJsonFeed } from "./extract.ts";

const ev = (title: string, start_date: string, start_time: string | null = "19:30:00", venue: string | null = "Main Hall"): ListedEvent => ({ title, start_date, start_time, venue });
const astra = [ev("Quiz Night", "2026-12-20"), ev("Jazz Club", "2026-12-21", null, null)];

describe("choosing a reader for a text-read source", () => {
  it("takes the cheapest reader that lists exactly the same events", () => {
    const same = [ev("Jazz Club", "2026-12-21", null, null), ev("quiz night", "2026-12-20", "19:30:00", "MAIN HALL")];
    expect(sameEvents(astra, same)).toBe(true);
    expect(chooseReader(astra, [{ model: "deepseek", events: same }, { model: "gemini", events: same }])).toBe("deepseek");
  });
  it("keeps astra when a title, date, time, venue or count differs", () => {
    const tries = (events: ListedEvent[]) => chooseReader(astra, [{ model: "deepseek", events }, { model: "gemini", events }]);
    expect(tries([ev("Quiz Night with Dave", "2026-12-20"), astra[1]!])).toBe("astra");
    expect(tries([ev("Quiz Night", "2026-12-27"), astra[1]!])).toBe("astra");
    expect(tries([ev("Quiz Night", "2026-12-20", "20:00:00"), astra[1]!])).toBe("astra");
    expect(tries([ev("Quiz Night", "2026-12-20", "19:30:00", "Bar"), astra[1]!])).toBe("astra");
    expect(tries([astra[0]!])).toBe("astra");
    expect(tries([...astra, ev("Extra", "2026-12-22")])).toBe("astra");
    expect(eventDifferences(astra, [astra[0]!])).toEqual(["missing jazz club|2026-12-21||"]);
  });
  it("moves on to the next reader when the first fails or differs", () => {
    expect(chooseReader(astra, [{ model: "deepseek", events: null }, { model: "gemini", events: astra }])).toBe("gemini");
    expect(chooseReader(astra, [{ model: "deepseek", events: null }, { model: "gemini", events: null }])).toBe("astra");
  });
  it("tries astra's smaller relatives in price order, between deepseek and the dearer readers", () => {
    expect(CHEAPER_READERS).toEqual(["deepseek", "luna", "gemini", "terra"]);
    expect(MATCHING_RUNS).toBe(2);
    expect(chooseReader(astra, [{ model: "deepseek", events: [astra[0]!] }, { model: "luna", events: astra }, { model: "terra", events: astra }])).toBe("luna");
    expect(chooseReader(astra, [{ model: "luna", events: [astra[0]!] }, { model: "gemini", events: null }, { model: "terra", events: astra }])).toBe("terra");
    expect(isReaderModel("terra") && isReaderModel("luna") && isReaderModel("astra")).toBe(true);
    expect(isReaderModel("openai/gpt-6-luna")).toBe(false);
  });
  it("never switches on an empty reading", () => {
    expect(chooseReader([], [{ model: "deepseek", events: [] }])).toBe("astra");
  });
});

describe("WordPress event posts with their own start date", () => {
  it("reads the start date and time, never the publish date", () => {
    const posts = [
      { id: 7, date: "2026-12-15T17:00:49", link: "https://venue.example/event/gig/", title: { rendered: "Gig" }, meta: { event_start_date: "2027-01-28", event_start_time: "19:00" } },
      { id: 8, date: "2026-12-16T09:00:00", link: "https://venue.example/event/talk/", title: { rendered: "Talk" }, meta: { event_start_date: "2027-02-02", event_start_time: "" } },
    ];
    expect(parseJsonFeed(posts, "https://venue.example/events/", null, { startOnly: true }).map((e) => [e.title, e.start_date, e.start_time, e.url]))
      .toEqual([["Gig", "2027-01-28", "19:00:00", "https://venue.example/event/gig/"], ["Talk", "2027-02-02", null, "https://venue.example/event/talk/"]]);
    expect(parseJsonFeed([{ id: 9, date: "2026-12-15T17:00:49", title: { rendered: "News post" } }], "https://venue.example/", null, { startOnly: true })).toEqual([]);
  });
});
