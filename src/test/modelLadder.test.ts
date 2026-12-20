import { describe, expect, it } from "vitest";
import { LADDERS, MODELS, runLadder, startRung, type Attempt, type RungModel, type RungRecord, type RungStat } from "../../supabase/functions/_shared/modelLadder";
import { ladderAlerts, type LadderItemsRow } from "../../supabase/functions/_shared/aiSpend";
import { addedDetails, cutOffFragment, needsOtherTitle, writerCheckFailures, writerKinds } from "../../supabase/functions/_shared/editorial/writerChecks";

const ladder: RungModel[] = ["luna", "terra", "astra"];
const ok = (output: string): Attempt<string> => ({ ok: true, output, usage: { outcome: "ok" } });
const down = (): Attempt<string> => ({ ok: false, error: "refused", usage: { outcome: "refused" } });
const run = (answers: Partial<Record<RungModel, Attempt<string>>>, extra: Partial<Parameters<typeof runLadder<string>>[0]> = {}) => {
  const records: RungRecord[] = [];
  return runLadder<string>({
    job: "event_writing", ladder, start: 0, kinds: ["languages:1"], itemRef: "item-1",
    attempt: (m) => Promise.resolve(answers[m] ?? ok("good")),
    check: (o) => (o === "good" ? [] : ["too short"]),
    record: (r) => { records.push(r); },
    ...extra,
  }).then((result) => ({ result, records }));
};

describe("the model ladder", () => {
  it("names only registered models, cheapest first, ending on the reference", () => {
    for (const list of Object.values(LADDERS)) {
      expect(list.every((m) => MODELS[m])).toBe(true);
      expect(list[list.length - 1]).toBe("astra");
    }
    expect(LADDERS.event_writing).toEqual(["luna", "terra", "astra"]);
    expect(LADDERS.events_reading).toEqual(["deepseek", "luna", "gemini", "terra", "astra"]);
  });

  it("keeps the cheapest answer that passes its checks", async () => {
    const { result, records } = await run({});
    expect([result.model, result.rung, result.flagged]).toEqual(["luna", 0, false]);
    expect(records.map((r) => [r.model, r.result, r.escalated])).toEqual([["luna", "pass", false]]);
  });

  it("moves the same item up one rung at a time while a check fails", async () => {
    const { result, records } = await run({ luna: ok("bad"), terra: ok("bad") });
    expect([result.model, result.output, result.flagged]).toEqual(["astra", "good", false]);
    expect(records.map((r) => [r.model, r.rung, r.result, r.escalated])).toEqual([["luna", 0, "fail", false], ["terra", 1, "fail", true], ["astra", 2, "pass", true]]);
    expect(records[0]!.failed).toEqual(["too short"]);
    expect(new Set(records.map((r) => r.run)).size).toBe(1);
  });

  it("accepts the top rung's answer with a flag when it still fails", async () => {
    const { result, records } = await run({ luna: ok("bad"), terra: ok("bad"), astra: ok("bad") });
    expect([result.model, result.output, result.flagged, result.failed]).toEqual(["astra", "bad", true, ["too short"]]);
    expect(records.at(-1)!.result).toBe("flagged");
  });

  it("climbs past a rung that errors, recorded as an error and never as a failed check", async () => {
    const { result, records } = await run({ luna: down() });
    expect(result.model).toBe("terra");
    expect(records.map((r) => r.result)).toEqual(["error", "pass"]);
  });

  it("returns nothing when the top rung cannot answer, even if a cheaper rung wrote something that failed", async () => {
    const { result } = await run({ luna: ok("bad"), terra: down(), astra: down() });
    expect([result.output, result.model, result.error]).toEqual([null, null, "refused"]);
  });

  it("starts where it is told and goes straight to the top once over its time budget", async () => {
    const { records } = await run({ terra: ok("bad") }, { start: 1 });
    expect(records.map((r) => r.model)).toEqual(["terra", "astra"]);
    let t = 0;
    const slow = await run({ luna: ok("bad") }, { budgetMs: 10, now: () => (t += 20) });
    expect(slow.records.map((r) => r.model)).toEqual(["luna", "astra"]);
  });

  it("runs the top rung beside an accepted cheaper answer when sampled, and marks a mismatch against the cheaper model", async () => {
    const same = await run({}, { sample: { should: () => true, differences: () => [] } });
    expect(same.records.map((r) => [r.model, r.result])).toEqual([["astra", "sample"], ["luna", "pass"]]);
    const differs = await run({}, { sample: { should: () => true, differences: () => ["festival"] } });
    expect(differs.records.map((r) => [r.model, r.result])).toEqual([["astra", "sample"], ["luna", "sample_mismatch"]]);
    expect(differs.result.output).toBe("good");
    expect(differs.result.sampleMismatch).toEqual(["festival"]);
    const notPicked = await run({}, { sample: { should: () => false, differences: () => ["x"] } });
    expect(notPicked.records).toHaveLength(1);
  });
});

describe("where a kind of item starts", () => {
  const stat = (kind: string, model: RungModel, passed: number, failed: number): RungStat => ({ kind, model: MODELS[model].id, passed, failed });
  it("starts at the bottom with no history or too little", () => {
    expect(startRung(ladder, ["languages:2+"], [])).toBe(0);
    expect(startRung(ladder, ["languages:2+"], [stat("languages:2+", "luna", 1, 18)])).toBe(0);
  });
  it("starts one rung higher only when skipping the rung saves money: half the time between like-priced rungs, far more below a dear one", () => {
    // deepseek and luna cost about the same: failing half the time is enough
    const reading: RungModel[] = ["deepseek", "luna", "astra"];
    expect(startRung(reading, ["page:long"], [stat("page:long", "deepseek", 10, 10)])).toBe(1);
    expect(startRung(reading, ["page:long"], [stat("page:long", "deepseek", 11, 9)])).toBe(0);
    // luna is a tenth of terra's price: still worth trying until it fails nine times in ten
    expect(startRung(ladder, ["languages:2+"], [stat("languages:2+", "luna", 5, 20)])).toBe(0);
    expect(startRung(ladder, ["languages:2+"], [stat("languages:2+", "luna", 2, 28)])).toBe(1);
  });
  it("skips two rungs when both nearly always fail, and never starts above the top", () => {
    const stats = [stat("needs_other_title", "luna", 1, 30), stat("needs_other_title", "terra", 1, 29), stat("needs_other_title", "astra", 0, 40)];
    expect(startRung(ladder, ["needs_other_title"], stats)).toBe(2);
  });
  it("takes the highest start among an item's kinds, and ignores other kinds' history", () => {
    const stats = [stat("languages:2+", "luna", 0, 25), stat("source:very_short", "luna", 25, 0)];
    expect(startRung(ladder, ["source:very_short", "languages:2+"], stats)).toBe(1);
    expect(startRung(ladder, ["source:very_short"], stats)).toBe(0);
  });
});

describe("escalation alerts in the daily spend email", () => {
  const days = ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"];
  const DAY = "2026-12-20";
  const week = (climbed: number, flagged = 0): LadderItemsRow[] => days.map((day) => ({ day, job: "event_writing", items: 70, climbed, flagged }));
  it("stays quiet on a normal day", () => {
    expect(ladderAlerts([...week(14), { day: DAY, job: "event_writing", items: 70, climbed: 16, flagged: 0 }], DAY)).toEqual([]);
  });
  it("flags a job whose climb rate is 1.5 times its 7-day average", () => {
    const alerts = ladderAlerts([...week(14), { day: DAY, job: "event_writing", items: 70, climbed: 28, flagged: 0 }], DAY);
    expect(alerts.map((a) => a.key)).toEqual(["ladder:Event writing"]);
    expect(alerts[0]!.detail).toContain("40% of 70 items");
  });
  it("flags a doubling of items accepted with a flag at the top rung", () => {
    const alerts = ladderAlerts([...week(14, 3), { day: DAY, job: "event_writing", items: 70, climbed: 14, flagged: 7 }], DAY);
    expect(alerts.map((a) => a.key)).toEqual(["ladder-flagged:Event writing"]);
  });
  it("needs 10 items and three days of history", () => {
    expect(ladderAlerts([...week(1), { day: DAY, job: "event_writing", items: 6, climbed: 6, flagged: 0 }], DAY)).toEqual([]);
    expect(ladderAlerts([...week(1).slice(0, 2), { day: DAY, job: "event_writing", items: 70, climbed: 60, flagged: 0 }], DAY)).toEqual([]);
  });
});

describe("event description checks", () => {
  const two = "The Lisbon Orchestra opens its winter season at the Gulbenkian with a programme of Brahms and Dvorak led by its principal conductor. The evening pairs a symphony with a violin concerto played by a soloist who trained in the city and returns here after ten years away.";
  const source = "Title: Lisbon Orchestra\nVenue: Gulbenkian\nDescription: The orchestra begins the winter season with Brahms and Dvorak under the principal conductor. A symphony and a violin concerto with a soloist who trained in the city, back after ten years.";
  const sourcePt = "A Orquestra de Lisboa abre a temporada de inverno com Brahms e Dvorak, dirigida pelo maestro titular, com uma solista formada na cidade.";
  const ctx = { event: { title: "Lisbon Orchestra", description: source }, languages: ["en"], sourceText: source, eventDate: "2027-01-14", postDate: "2027-01-10" };
  const out = (text: string, subtitle: string | null = null, festival: string | null = null) => ({ synopsis: { en: text }, subtitle: { text: subtitle, copied_from_source: false }, festival });

  it("passes a faithful two-sentence description", () => {
    expect(writerCheckFailures(out(two), ctx)).toEqual([]);
  });
  it("fails on length and sentence count", () => {
    expect(writerCheckFailures(out("Brahms and Dvorak at the Gulbenkian."), ctx)).toEqual(["Synopsis not 2 sentences (EN)", "Synopsis 6 words (EN)"]);
  });
  it("fails on a name or number the source does not hold, but lets translated names and the event's own date through", () => {
    expect(addedDetails("The concert features Maria Schmidt on 14 January.", source, ["2027-01-14"])).toEqual(["Maria", "Schmidt"]);
    expect(addedDetails("It starts at 21 with 300 seats.", source)).toEqual(["21", "300"]);
    expect(addedDetails("The Lisbon ensemble plays Brahms.", source)).toEqual([]);
    expect(writerCheckFailures(out(two.replace("its principal conductor", "conductor Helena Kovacs")), ctx)).toEqual(["Added detail (EN): Helena, Kovacs"]);
    // written in another language than the source: names are translated, so only numbers are judged
    const fromPt = { ...ctx, event: { title: "Orquestra de Lisboa", description: sourcePt }, sourceText: sourcePt };
    expect(writerCheckFailures(out(two.replace("ten years", "many years")), fromPt)).toEqual([]);
    expect(writerCheckFailures(out(two.replace("ten years", "12 years")), fromPt)).toEqual(["Added detail (EN): 12"]);
  });
  it("fails when a name the source cut off is carried into the copy", () => {
    const cut = "Works by the artist Tacita Dea…";
    expect(cutOffFragment(cut)).toBe("Dea");
    expect(cutOffFragment("Works by the artist Tacita Dean and oth…")).toBe(null);
    expect(cutOffFragment("Doors open at seven. …")).toBe(null);
    const c = { ...ctx, event: { title: "Exhibition", description: cut }, sourceText: `Title: Exhibition\nDescription: ${cut}` };
    const text = "This exhibition at the gallery brings together recent film and drawing works by Tacita Dea across three rooms of the building. Visitors can follow the pieces in order or wander freely between the rooms, with a short printed guide available at the front desk on arrival.";
    expect(writerCheckFailures(out(text), c)).toEqual(["Cut-off name carried over (EN)"]);
  });
  it("fails on a festival the source does not name", () => {
    expect(writerCheckFailures(out(two, null, "Winter Sounds Festival"), ctx)).toEqual(["Festival not in source"]);
  });
  it("needs an other-language title only when the feed writes in two languages, the title is a phrase and the source gives none", () => {
    expect(needsOtherTitle("O Lago dos Cisnes", ["pt-PT", "en"])).toBe(true);
    expect(needsOtherTitle("O Lago dos Cisnes", ["pt-PT", "en"], "Swan Lake")).toBe(false);
    expect(needsOtherTitle("O Lago dos Cisnes", ["pt-PT"])).toBe(false);
    expect(needsOtherTitle("Carminho", ["pt-PT", "en"])).toBe(false);
    expect(needsOtherTitle("Quiz night at the Crown", ["en"])).toBe(false);
    const bilingual = { ...ctx, event: { title: "O Lago dos Cisnes", description: source }, languages: ["en"] as string[] };
    expect(writerCheckFailures(out(two), { ...bilingual, languages: ["pt-PT", "en"], edited: new Set(["pt-PT"]) })).toEqual(["Other-language title missing"]);
    expect(writerCheckFailures(out(two, "Swan Lake"), { ...bilingual, languages: ["pt-PT", "en"], edited: new Set(["pt-PT"]) })).toEqual([]);
  });
  it("does not judge text the owner has edited", () => {
    expect(writerCheckFailures(out("Too short."), { ...ctx, edited: new Set(["en"]) })).toEqual([]);
  });
  it("derives kinds from the event alone", () => {
    expect(writerKinds({ title: "O Lago dos Cisnes", description: "Bailado em dois atos." }, ["pt-PT", "en"], "Title: O Lago dos Cisnes")).toEqual(["languages:2+", "needs_other_title", "source:very_short"]);
    expect(writerKinds({ title: "Quiz night", description: `${"A long evening of questions and answers for teams of six. ".repeat(6)}…`, festival: "Winter Fest" }, ["en"], "x")).toEqual(["languages:1", "source:normal", "source:cut_off", "festival"]);
  });
});
