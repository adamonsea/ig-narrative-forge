import { describe, expect, it } from "bun:test";
import { readerEventSets, readerEventRun, type PublicEventTheme } from "./eventThemes";
import { eventSetAtSlot } from "./feedCardPositions";
import { type WhatsOnFeedEvent, type WhatsOnSet } from "./whatsOn";

const event = (id: string, date = "2026-12-02", time: string | null = null): WhatsOnFeedEvent => ({ id, title: id, start_date: date, start_time: time, location: null, source_url: null, source_name: null });
const theme = (id: string, events: WhatsOnFeedEvent[], upcoming = events.length): PublicEventTheme => ({ id, name: id, upcoming, events });
const today: WhatsOnSet<WhatsOnFeedEvent> = { kind: "today", label: "Today", events: [event("today", "2026-12-01")] };

describe("self-waking reader themes", () => {
  it("wakes at three published upcoming events and sleeps at two", () => {
    expect(readerEventSets([], [theme("x", [event("a"), event("b"), event("c")])])).toHaveLength(1);
    expect(readerEventSets([], [theme("x", [event("a"), event("b")])])).toHaveLength(0);
  });
  it("leaves unfeatured feeds exactly unchanged", () => {
    const base = [today];
    expect(readerEventSets(base, [])).toBe(base);
    expect(readerEventSets(base, [theme("sleeping", [event("a")])])).toBe(base);
  });
  it("preserves the first time-based slot", () => {
    expect(readerEventSets([today], [theme("Christmas", [event("a"), event("b"), event("c")])])[0]).toEqual(today);
  });
  it("sorts theme events soonest first including time", () => {
    const sets = readerEventSets([], [theme("x", [event("late", "2026-12-03"), event("pm", "2026-12-02", "18:00:00"), event("am", "2026-12-02", "09:00:00")])]);
    expect(sets[0]?.events.map((e) => e.id)).toEqual(["am", "pm", "late"]);
  });
  it("selects at most two themes by how busy their next 14 days are", () => {
    const make = (id: string, next14: number) => ({ ...theme(id, [event(id+"1"), event(id+"2"), event(id+"3")]), next14 });
    expect(readerEventSets([], [make("quiet", 3), make("busiest", 40), make("busy", 12)]).map((s) => s.label)).toEqual(["busiest", "busy"]);
  });
  it("breaks equal busyness by soonest event", () => {
    const make = (id: string, date: string) => ({ ...theme(id, [event(id+"1", date), event(id+"2", date), event(id+"3", date)]), next14: 3 });
    expect(readerEventSets([], [make("far", "2026-12-10"), make("near", "2026-12-02")]).map((s) => s.label)).toEqual(["near", "far"]);
  });
  it("a pinned awake group always ranks first", () => {
    const make = (id: string, next14: number, pinned = false) => ({ ...theme(id, [event(id+"1"), event(id+"2"), event(id+"3")]), next14, pinned });
    expect(readerEventSets([], [make("busiest", 40), make("pinned", 1, true)]).map((s) => s.label)).toEqual(["pinned", "busiest"]);
    expect(readerEventSets([], [{ ...make("asleep", 2, true), upcoming: 2 }, make("busiest", 40)]).map((s) => s.label)).toEqual(["busiest"]);
  });
  it("puts the top theme straight after the first time slot", () => {
    const week: WhatsOnSet<WhatsOnFeedEvent> = { kind: "week", label: "This week", events: [event("gig", "2026-12-04")] };
    const t = { ...theme("Christmas", [event("a","2026-12-21"),event("b","2026-12-21"),event("c","2026-12-21")]), next14: 0 };
    expect(readerEventSets([today, week], [t]).map((s) => s.label)).toEqual(["Today", "Christmas", "This week"]);
  });
  it("never repeats Today events in themes or repeats events between themes", () => {
    const shared = event("shared");
    const sets = readerEventSets([today], [theme("one", [today.events[0] ?? event("today"), shared, event("a")]), theme("two", [shared,event("b"),event("c")])]);
    const ids = sets.flatMap((s) => s.events.map((e) => e.id));
    expect(ids).toEqual(["today","a","shared","b","c"]);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("keeps the running event's reader-day date", () => {
    const running = event("running", "2026-12-01");
    expect(readerEventSets([], [theme("x", [running,event("b"),event("c")])])[0]?.events[0]?.start_date).toBe("2026-12-01");
  });
  it("limits each card to the existing eight events", () => {
    expect(readerEventSets([], [theme("x", Array.from({length: 12}, (_,i) => event(String(i))))])[0]?.events).toHaveLength(8);
  });
  it("never repeats a theme on later feed slots", () => {
    const sets = readerEventSets([today], [theme("x", [event("a"),event("b"),event("c")])]);
    expect(Array.from({length:10}, (_,i) => eventSetAtSlot(sets,i)).filter((s) => s?.themeId)).toHaveLength(1);
  });
  it("individual views keep tonight's gig ahead of a far-away theme", () => {
    const events = [event("gig","2026-12-01","20:00:00"),event("tomorrow","2026-12-02")];
    const sets = readerEventSets([today], [theme("x", [event("a","2026-12-21"),event("b","2026-12-21"),event("c","2026-12-21")])]);
    expect(readerEventRun(events,sets,true).map((u) => u.kind === "set" ? u.set.label : u.event.id)).toEqual(["Today","gig","tomorrow","x"]);
    expect(readerEventRun(events,sets,false).some((u) => u.kind === "set" && u.set.themeId)).toBe(false);
  });
  it("individual views omit events already shown in either grouped card", () => {
    const a=event("a"),b=event("b"),c=event("c");
    const sets=readerEventSets([today],[theme("x",[a,b,c])]);
    const run=readerEventRun([today.events[0] ?? event("today"),a,b,c,event("other","2026-12-03")],sets,true);
    expect(run.filter((u)=>u.kind === "event").map((u)=>u.event.id)).toEqual(["other"]);
  });
});