// run with: bun test ./src/lib/whatsOn.test.ts
import { describe, it, expect } from "bun:test";
import {
  isBrokenWhatsOnSource, previewSentence, venueClicksLine, showEventsInFeed, eventSourceKindLabel,
  dateBadge, eventTime, upcomingWhatsOn, eventGroup, coverSentence, detectSourceKind, isEventsSourceKind,
  hiddenReason, hiddenSentence, isLowRelevance, onePerTitle, horizonBuckets, inHorizon, countdown, comingUpTimeline, leftOutOrder, leftOutExplanation, toCheckOrder,
} from "./whatsOn";

const ev = (title: string, start_date: string, start_time: string | null = "19:00:00") =>
  ({ id: title, title, start_date, start_time, location: "v", source_name: "s", source_url: "https://x" });

// Thursday 12 Nov 2026
const THU = "2026-11-12";

describe("events sources", () => {
  it("flags a source only after two empty checks in a row", () => {
    expect(isBrokenWhatsOnSource(1)).toBe(false);
    expect(isBrokenWhatsOnSource(2)).toBe(true);
  });

  it("previews with a count and one example", () => {
    expect(previewSentence(8, { title: "The Nutcracker", start_date: "2026-12-04" })).toBe("Found 8 upcoming events, e.g. ‘The Nutcracker’ on 4 Dec");
    expect(previewSentence(0)).toBe("No upcoming events found on this page.");
  });

  it("labels both kinds of events source", () => {
    expect(eventSourceKindLabel("calendar_feed")).toBe("Calendar feed");
    expect(eventSourceKindLabel("whats_on_page")).toBe("What's-on page");
  });

  it("detects the kind of source from the link", () => {
    expect(detectSourceKind("https://bournefree.co.uk/feed/")).toBe("rss");
    expect(detectSourceKind("https://members.eastbourneunltd.co.uk/ajax_website/ajax_retrieveevents.php")).toBe("calendar_feed");
    expect(detectSourceKind("https://example.org/events.ics")).toBe("calendar_feed");
    expect(detectSourceKind("https://www.eastbournetheatres.co.uk/whats-on")).toBe("whats_on_page");
    expect(detectSourceKind("https://www.eventbrite.co.uk/d/united-kingdom--eastbourne/events")).toBe("whats_on_page");
    expect(detectSourceKind("https://www.ticketsource.co.uk/towner")).toBe("whats_on_page");
    expect(detectSourceKind("https://www.lewes-eastbourne.gov.uk/news")).toBe("website");
    expect(detectSourceKind("https://www.agendalx.pt/")).toBe("whats_on_page");
    expect(detectSourceKind("https://www.agendalx.pt/?s=&type=event&archive=todos+os+eventos")).toBe("whats_on_page");
    expect(detectSourceKind("https://www.example.es/agenda/")).toBe("whats_on_page");
    expect(detectSourceKind("https://www.example.pt/eventos")).toBe("whats_on_page");
    expect(detectSourceKind("https://www.publico.pt/")).toBe("website");
    expect(detectSourceKind("https://grovetheatre.onlineticketseller.com/")).toBe("whats_on_page");
    expect(isEventsSourceKind("ticket_shop")).toBe(true);
    expect(isEventsSourceKind("rss")).toBe(false);
    expect(isEventsSourceKind("calendar_feed")).toBe(true);
  });

  it("shows venue clicks only when there are some", () => {
    expect(venueClicksLine(0)).toBeNull();
    expect(venueClicksLine(12)).toBe("Sent 12 clicks to local venues this week");
  });
});

describe("the What's on card set", () => {
  it("shows events only when Events is on and Show in the feed is ticked", () => {
    expect(showEventsInFeed(true, true)).toBe(true);
    expect(showEventsInFeed(true, false)).toBe(false);
    expect(showEventsInFeed(false, true)).toBe(false);
  });

  it("keeps at most 8 events from the next 14 days, soonest first, dropping past ones", () => {
    const events = [ev("past", "2026-11-11"), ev("far", "2026-11-26"), ...Array.from({ length: 10 }, (_, i) => ev(`e${i}`, `2026-11-${String(12 + i).padStart(2, "0")}`))];
    const out = upcomingWhatsOn(events, THU);
    expect(out.length).toBe(8);
    expect(out[0]!.start_date).toBe(THU);
    expect(out.map((e) => e.title)).not.toContain("past");
    expect(out.map((e) => e.title)).not.toContain("far");
    expect(upcomingWhatsOn([ev("last day", "2026-11-25")], THU).length).toBe(1);
  });

  it("groups as Tonight / This weekend / Next week", () => {
    expect(eventGroup(ev("a", THU, "20:00:00"), THU)).toBe("Tonight");
    expect(eventGroup(ev("b", "2026-11-14"), THU)).toBe("This weekend");
    expect(eventGroup(ev("c", "2026-11-18"), THU)).toBe("Next week");
  });

  it("cover names the first two events then the rest as a count", () => {
    const events = [ev("Jazz at The Lamb", THU, "20:00:00"), ev("The Nutcracker", "2026-11-14"), ...[1, 2, 3, 4, 5, 6].map((n) => ev(`x${n}`, "2026-11-20"))];
    expect(coverSentence(events, THU)).toBe("Tonight: Jazz at The Lamb · Sat: The Nutcracker + 6 more");
    expect(coverSentence(events.slice(0, 3), THU)).toBe("Tonight: Jazz at The Lamb · Sat: The Nutcracker · Fri: X1");
    expect(coverSentence([ev("WINTER MARKET", THU)], THU)).toBe("Tonight: Winter market");
  });

  it("formats the date badge and time", () => {
    expect(dateBadge("2026-11-12")).toEqual({ weekday: "THU", day: "12", month: "NOV" });
    expect(eventTime("10:30:00")).toBe("10:30am");
    expect(eventTime("19:00:00")).toBe("7pm");
    expect(eventTime(null)).toBeNull();
  });
});

describe("events on the Desk", () => {
  it("explains Hidden in plain words", () => {
    expect(hiddenReason("excluded", "outside_area")).toBe("Out of area");
    expect(hiddenReason("excluded", "online")).toBe("Out of area · online");
    expect(hiddenReason("deleted", null)).toBe("Skipped");
  });

  it("ranks events under 25 as low relevance; unscored events are not low", () => {
    expect(isLowRelevance(24)).toBe(true);
    expect(isLowRelevance(25)).toBe(false);
    expect(isLowRelevance(null)).toBe(false);
  });

  it("shows one row per event name, the soonest date", () => {
    const rows = onePerTitle([ev("Panto", "2026-11-20"), ev("panto ", "2026-11-14"), ev("Quiz", "2026-11-15")]);
    expect(rows.map((r) => r.start_date)).toEqual(["2026-11-14", "2026-11-15"]);
  });

  it("mentions out-of-area events in the preview only when there are some", () => {
    expect(hiddenSentence(0)).toBeNull();
    expect(hiddenSentence(1)).toBe("1 out-of-area event goes straight to Hidden.");
    expect(hiddenSentence(3)).toBe("3 out-of-area events go straight to Hidden.");
  });
});

import { whatsOnSets, hasStarted } from "./whatsOn";
describe("three rotating What's on sets", () => {
  const ev = (title: string, start_date: string, start_time: string | null = null) => ({ title, start_date, start_time });
  const all = [ev("Tonight gig", "2026-11-13", "19:30:00"), ev("Morning", "2026-11-13", "09:30:00"), ev("No time", "2026-11-13"),
    ev("Sat show", "2026-11-14"), ev("Thu talk", "2026-11-19"), ev("Next Fri", "2026-11-20"), ev("Month end", "2026-11-30"), ev("December", "2026-12-02")];
  it("splits into Today, This week (1-6 days) and Later this month", () => {
    const s = whatsOnSets(all, "2026-11-13", "08:00:00");
    expect(s.map((x) => x.label)).toEqual(["Today", "This week", "Later this month"]);
    expect(s[0]!.events.map((e) => e.title)).toEqual(["Morning", "Tonight gig", "No time"]);
    expect(s[1]!.events.map((e) => e.title)).toEqual(["Sat show", "Thu talk"]);
    expect(s[2]!.events.map((e) => e.title)).toEqual(["Next Fri", "Month end"]);
  });
  it("drops same-day events once started, and untimed ones at 6pm", () => {
    expect(hasStarted(ev("a", "2026-11-13", "09:30:00"), "2026-11-13", "10:00:00")).toBe(true);
    expect(hasStarted(ev("a", "2026-11-13"), "2026-11-13", "17:59:00")).toBe(false);
    expect(hasStarted(ev("a", "2026-11-13"), "2026-11-13", "18:00:00")).toBe(true);
    const s = whatsOnSets(all, "2026-11-13", "18:30:00");
    expect(s[0]!.events.map((e) => e.title)).toEqual(["Tonight gig"]);
  });
  it("skips empty sets", () => {
    expect(whatsOnSets([ev("x", "2026-11-14")], "2026-11-13", "08:00:00").map((x) => x.kind)).toEqual(["week"]);
  });
});

describe("Desk horizon bar", () => {
  // Thursday 12 Nov 2026, 3pm
  const live = [
    ev("Tonight gig", THU, "19:30:00"),
    ev("Morning talk", THU, "10:00:00"), // already started: not counted today
    ev("Fri market", "2026-11-13", null),
    ev("Wed panto", "2026-11-18"), // day 6 = still this week
    ev("Thu quiz", "2026-11-19"), // day 7 = next week, this month
    ev("Day 29 show", "2026-12-11"),
    ev("Day 30 show", "2026-12-12"), // outside the 30-day month
  ];
  const waiting = [ev("Fri choir", "2026-11-13"), ev("Sat fair", "2026-11-14", null), ev("Way off", "2027-02-01")];

  it("counts Live and Waiting per rolling window from today", () => {
    expect(horizonBuckets(live, waiting, THU, "15:00:00")).toEqual([
      { key: "today", label: "Today", live: 1, waiting: 0 },
      { key: "tomorrow", label: "Tomorrow", live: 1, waiting: 1 },
      { key: "week", label: "This week", live: 3, waiting: 2 },
      { key: "month", label: "This month", live: 5, waiting: 2 },
    ]);
  });

  it("an untimed event today drops out of Today after 6pm", () => {
    const e = ev("All-day fair", THU, null);
    expect(inHorizon(e, "today", THU, "17:59:00")).toBe(true);
    expect(inHorizon(e, "today", THU, "18:00:00")).toBe(false);
  });
});

describe("Desk Event pool", () => {
  it("counts down in plain words", () => {
    expect(countdown(THU, THU)).toBe("today");
    expect(countdown("2026-11-13", THU)).toBe("tomorrow");
    expect(countdown("2026-11-18", THU)).toBe("in 6 days");
  });

  it("the Event pool lists live and waiting events together, strictly soonest first, started ones dropped", () => {
    const live = [ev("Next week talk", "2026-11-19"), ev("Morning talk", THU, "10:00:00"), ev("Fri market", "2026-11-13", null)];
    const waiting = [{ ...ev("Far away fair", "2026-11-13", "09:00:00"), relevance_score: 10 }, ev("Tonight gig", THU, "19:30:00")];
    const list = comingUpTimeline(live, waiting, THU, "15:00:00");
    expect(list.map((e) => `${e.title}:${e.state}`)).toEqual([
      "Tonight gig:waiting", "Far away fair:waiting", "Fri market:live", "Next week talk:live",
    ]);
  });

  it("pins waiting events for a one-click OK: reader suggestions first, then soonest, started ones dropped", () => {
    const waiting = [
      ev("Venue gig", "2026-11-13", "20:00:00"),
      { ...ev("Pub quiz", "2026-11-19", "21:00:00"), source_api: "reader" },
      ev("Morning talk", THU, "10:00:00"),
      ev("Tonight market", THU, "18:00:00"),
    ];
    expect(toCheckOrder(waiting, THU, "15:00:00").map((e) => e.title)).toEqual(["Pub quiz", "Tonight market", "Venue gig"]);
  });

  it("lists events that didn't make the cut soonest first, dropping started ones", () => {
    const hidden = [ev("Brighton show", "2026-11-20"), ev("Lewes walk", THU, "09:00:00"), ev("Hastings gig", "2026-11-14")];
    expect(leftOutOrder(hidden, THU, "15:00:00").map((e) => e.title)).toEqual(["Hastings gig", "Brighton show"]);
  });

  it("explains why an event was left out", () => {
    expect(leftOutExplanation("deleted", null)).toMatch(/skipped/);
    expect(leftOutExplanation("excluded", "online")).toMatch(/online/);
    expect(leftOutExplanation("excluded", "outside_area")).toMatch(/area/);
  });
});

import { liveAreaFlag } from "./whatsOn";
describe("live events flagged out of area", () => {
  it("flags only clear out-of-area or online reasons", () => {
    expect(liveAreaFlag("outside_area")).toBe("Looks out of area");
    expect(liveAreaFlag("online")).toBe("Looks online-only");
    expect(liveAreaFlag("unconfirmed")).toBeNull();
    expect(liveAreaFlag(null)).toBeNull();
  });
});

describe("liveAreaFlag once the owner keeps an event", () => {
  it("drops the out-of-area flag for good", () => {
    expect(liveAreaFlag("outside_area", true)).toBeNull();
    expect(liveAreaFlag("online", true)).toBeNull();
    expect(liveAreaFlag("outside_area", false)).toBe("Looks out of area");
  });
});

import { dateBlock, priceLine, individualEvents } from "./whatsOn";
describe("individual event cards", () => {
  it("date block is sentence case", () => {
    expect(dateBlock("2026-11-19")).toEqual({ weekday: "Thu", day: "19", month: "Nov" });
  });
  it("price shows only when known; Free only when the source says free", () => {
    expect(priceLine(null, true, "EUR")).toBe("Free");
    expect(priceLine("€12", false, "EUR")).toBe("€12");
    expect(priceLine("12", false, "EUR")).toBe("€12");
    expect(priceLine("12", false, "GBP")).toBe("£12");
    expect(priceLine(null, null, "EUR")).toBeNull();
  });
  it("drops started events and repeats, soonest first", () => {
    const ev = [
      { title: "Jazz", start_date: "2026-11-20", start_time: null },
      { title: "Fado", start_date: "2026-11-19", start_time: "10:00:00" },
      { title: "Talk", start_date: "2026-11-19", start_time: "20:00:00" },
      { title: "Jazz", start_date: "2026-11-21", start_time: null },
    ];
    expect(individualEvents(ev, "2026-11-19", "12:00:00").map((e) => `${e.title} ${e.start_date}`)).toEqual(["Talk 2026-11-19", "Jazz 2026-11-20"]);
  });
});

import { mergeEventPages, nextEventsOffset, EVENTS_PER_PAGE } from "./whatsOn";
describe("events-led paging", () => {
  const page = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `e${from + i}` }));
  it("loads 20 at a time; the next page starts 2 before what's loaded", () => {
    expect(EVENTS_PER_PAGE).toBe(20);
    expect(nextEventsOffset([page(0, 20)])).toBe(18);
  });
  it("the overlap is dropped by id, order kept", () => {
    const merged = mergeEventPages([page(0, 20), page(18, 20)]);
    expect(merged).toHaveLength(38);
    expect(merged[19]!.id).toBe("e19");
    expect(nextEventsOffset([page(0, 20), page(18, 20)])).toBe(36);
  });
  it("stops after a short page or a page with nothing new", () => {
    expect(nextEventsOffset([page(0, 20), page(18, 5)])).toBeUndefined();
    expect(nextEventsOffset([page(0, 20), page(0, 20)])).toBeUndefined();
    expect(nextEventsOffset([])).toBeUndefined();
  });
});
