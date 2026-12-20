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

import { extraFactsInOtherLanguage, missingExtras, ownLanguageLine, statedExtras, statedFestival } from "../../supabase/functions/_shared/editorial/writerChecks";
import { writerInstructions } from "../../supabase/functions/_shared/editorial/instructions";

describe("required extras: what the source states must come through", () => {
  const out = (o: Partial<Parameters<typeof missingExtras>[0]> = {}) => ({ synopsis: {}, subtitle: { text: null, copied_from_source: false }, festival: null, age_limit: null, extra_facts: null, ticket: null, ...o });
  const ctx = (sourceText: string, festival: string | null = null, edited?: Set<string>) => ({ event: { title: "x", festival }, sourceText, ...(edited ? { edited } : {}) });

  it("finds a festival or season name, an age limit and ticket rules in the source", () => {
    expect(statedFestival("Description: Part of the Brighton Jazz Festival, running all week.")).toBe("Brighton Jazz Festival");
    expect(statedFestival("Description: Concerto integrado na Temporada Gulbenkian de Música.")).toBe("Temporada Gulbenkian de Música");
    expect(statedFestival("Description: A quiet walk in the festive season.")).toBeNull();
    expect(statedExtras({ title: "x", festival: "Wonderland Lisboa" }, "Description: o regresso do Wonderland Lisboa").festival).toBe("Wonderland Lisboa");
    for (const s of ["M/6", "Maiores de 16", "Strictly 18+", "Creative activities for all ages", "Ages 8 to 12", "Over-18s only", "Cert 12A", "Age certificate: 12a", "Certificate: 15", "Kid Club | 6-13yrs"]) expect(statedExtras({ title: "x" }, `Description: ${s}.`).age, s).toBeTruthy();
    for (const s of ["A entrada em cada sala está sujeita a controlo de lotação", "Levantamento de bilhetes 2 horas antes", "Maximum 2 tickets per person", "Booking is essential", "Entry is subject to capacity"]) expect(statedExtras({ title: "x" }, `Description: ${s}.`).ticket, s).toBeTruthy();
    const none = statedExtras({ title: "Village Market" }, "Title: Singalong (Adult Evening Session)\nDescription: Over 50+ stalls. Subject to having enough volunteers. Ticket price includes a mince pie. £12+ booking fee.");
    expect([none.festival, none.age, none.ticket]).toEqual([null, null, null]);
  });

  it("fails a description that leaves out a stated extra, and passes one that gives it", () => {
    const fest = ctx("Description: Part of the Brighton Jazz Festival.");
    expect(missingExtras(out(), fest)).toEqual(["Festival missing"]);
    expect(missingExtras(out({ festival: "Brighton Jazz Festival" }), fest)).toEqual([]);
    // A festival the listing already holds is kept by code, so the writer is not failed for it
    expect(missingExtras(out(), ctx("Description: o regresso do Wonderland Lisboa", "Wonderland Lisboa"))).toEqual([]);
    // A copied sentence is not a ticket rule a reader can use
    expect(missingExtras(out({ ticket: { other: "Este bilhete único dá acesso à programação de todas as salas e a entrada em cada sala" } }), ctx("Description: A entrada está sujeita a controlo de lotação."))).toEqual(["Ticket rules missing"]);
    const age = ctx("Description: Workshops for all ages.");
    expect(missingExtras(out(), age)).toEqual(["Age limit missing"]);
    expect(missingExtras(out({ age_limit: "18+" }), age)).toEqual(["Age limit missing"]); // not what the source says
    expect(missingExtras(out({ age_limit: "All ages" }), age)).toEqual([]);
    const tix = ctx("Description: A entrada está sujeita a controlo de lotação.");
    expect(missingExtras(out(), tix)).toEqual(["Ticket rules missing"]);
    expect(missingExtras(out({ ticket: { subject_to_capacity: true } }), tix)).toEqual([]);
    expect(missingExtras(out({ extra_facts: "Entrada sujeita a lotação / Entry subject to capacity" }), tix)).toEqual([]);
  });

  it("asks for nothing the source does not state, and never judges a field the owner has set", () => {
    expect(missingExtras(out(), ctx("Description: A film about a village teacher."))).toEqual([]);
    expect(missingExtras(out(), ctx("Description: Part of the Brighton Jazz Festival. All ages. Booking is essential.", null, new Set(["festival", "age_limit", "ticket_note"])))).toEqual([]);
  });

  it("is part of the writer's checks, so a missing extra climbs a rung", () => {
    const failed = writerCheckFailures(
      { synopsis: { en: "" }, subtitle: { text: null, copied_from_source: false }, festival: null, age_limit: null, extra_facts: null, ticket: null },
      { event: { title: "Art Sundays", description: "Workshops for all ages." }, languages: ["en"], sourceText: "Title: Art Sundays\nDescription: Workshops for all ages.", eventDate: "2027-01-10", postDate: "2026-12-20" },
    );
    expect(failed).toContain("Age limit missing");
    expect(writerKinds({ title: "Art Sundays", description: "Workshops for all ages." }, ["en"], "Description: Workshops for all ages.")).toContain("states:age_limit");
  });
});

describe("one-language feeds get only their own language", () => {
  const o = { postDate: "2026-12-20", voiceRules: [], genres: ["Music"], hashtagMin: 2, hashtagMax: 4 };

  it("never names another language in a one-language feed's instructions", () => {
    const en = writerInstructions(["en"], o);
    expect(en).not.toMatch(/Portuguese|hoje|pt-PT/);
    expect(en).toContain("written in English only");
    const fr = writerInstructions(["fr"], o);
    expect(fr).not.toMatch(/Portuguese|English title|"today"/);
    expect(fr).toContain("written in French only");
  });

  it("keeps the two-language wording for a two-language feed, in the feed's order", () => {
    const pt = writerInstructions(["pt-PT", "en"], o);
    expect(pt).toContain('extra_facts: one line of buyer facts stated in the source (premiere, Q&A, age limit, sold out, last days): Portuguese items joined by " · ", then " / ", then the English items. Null if none.');
    expect(pt).toContain('Use "hoje"/"today" only if');
    expect(pt).toContain("Portuguese means European Portuguese");
    expect(writerInstructions(["en", "es"], o)).toContain('English items joined by " · ", then " / ", then the Spanish items');
  });

  it("flags and repairs a two-language line on a one-language feed", () => {
    const line = "O bilhete inclui uma mince pie · Sessão da noite para adultos / Ticket includes a mince pie · Adult evening session";
    expect(extraFactsInOtherLanguage(line, ["en"])).toBe(true);
    expect(ownLanguageLine(line, ["en"])).toBe("Ticket includes a mince pie · Adult evening session");
    expect(ownLanguageLine("Conversa após a sessão / Discussion after the screening", ["en"])).toBe("Discussion after the screening");
    expect(ownLanguageLine("Todas as idades / All ages", ["en"])).toBe("All ages");
    expect(extraFactsInOtherLanguage("Ticket includes a mince pie", ["en"])).toBe(false);
    expect(ownLanguageLine("Ticket includes a mince pie", ["en"])).toBe("Ticket includes a mince pie");
    expect(extraFactsInOtherLanguage(line, ["pt-PT", "en"])).toBe(false);
    expect(ownLanguageLine(line, ["pt-PT", "en"])).toBe(line);
  });
});

describe("which ladders are live", () => {
  it("has the event writer on and the events reader off", async () => {
    const { LADDER_LIVE } = await import("../../supabase/functions/_shared/modelLadder");
    expect(LADDER_LIVE).toEqual({ event_writing: true, events_reading: false });
  });
});
