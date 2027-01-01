import { describe, expect, it } from "vitest";
import { addDays, dayAfterKey, longDate, monthLabels, today, weekday, weeksOf } from "./calendar-days";
import { contributionsQuery, NO_FILTERS, yearsToShow } from "./contributions";

const YEAR = { from: "2026-01-01", to: "2026-12-31" };

describe("the days of a calendar", () => {
  it("do not move when clocks change", () => {
    expect([addDays("2026-03-28", 2), addDays("2026-10-24", 2), addDays("2026-01-01", -1)]).toEqual(["2026-03-30", "2026-10-26", "2025-12-31"]);
    expect([weekday("2026-12-28"), weekday("2027-01-03")]).toEqual([0, 6]);
    expect(longDate("2026-12-30")).toBe("Wednesday 30 December 2026");
  });

  it("are the reader's own", () => {
    expect(today(new Date(2026, 0, 5, 0, 1))).toBe("2026-01-05");
    expect(today(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  });

  it("stand in whole weeks from Monday, with a name where a month begins", () => {
    const weeks = weeksOf(YEAR.from, YEAR.to);
    expect([weeks.length, weeks[0], weeks.at(-1)]).toEqual([53, "2025-12-29", "2026-12-28"]);
    const labels = monthLabels(weeks).filter(Boolean);
    expect(labels).toHaveLength(12);
    expect([labels[0], labels.at(-1)]).toEqual(["Jan", "Dec"]);
  });
});

describe("the keys in a calendar", () => {
  it.each([
    ["ArrowLeft", "2026-06-03", "2026-05-27"],
    ["ArrowRight", "2026-06-03", "2026-06-10"],
    ["ArrowUp", "2026-06-01", "2026-05-31"],
    ["ArrowDown", "2026-06-03", "2026-06-04"],
    ["Home", "2026-06-03", "2026-06-01"],
    ["End", "2026-06-03", "2026-06-07"],
    // At the edges of the year.
    ["ArrowLeft", "2026-01-02", "2026-01-02"],
    ["ArrowDown", "2026-12-31", "2026-12-31"],
    ["Home", "2026-01-02", "2026-01-01"],
    ["End", "2026-12-29", "2026-12-31"],
    ["a", "2026-06-03", null],
  ])("%s on %s", (key, day, next) => {
    expect(dayAfterKey(key, day, YEAR)).toBe(next);
  });
});

describe("the question to the server", () => {
  const ask = (...args: Parameters<typeof contributionsQuery>) => Object.fromEntries(new URLSearchParams(contributionsQuery(...args)));

  it("names the reader's time zone and only what was chosen", () => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(ask(NO_FILTERS, { date: null })).toEqual({ tz });
    expect(ask({ year: "2026", project: "7", kind: "review" }, { date: "2026-02-03", cursor: "1-2" })).toEqual({
      tz, from: "2026-01-01", to: "2026-12-31", project: "7", kind: "review", date: "2026-02-03", cursor: "1-2",
    });
  });

  it("offers the years since the calendar exists", () => {
    expect(yearsToShow(new Date(2028, 5, 1))).toEqual(["2028", "2027", "2026"]);
  });
});
