import { describe, expect, it } from "vitest";
import { minutesLabel, summarizePace, type PaceRow } from "./pace";

const row = (minutes: number, messages: number, endedBy: PaceRow["endedBy"] = "question"): PaceRow => ({ minutes, messages, endedBy });

describe("summarizePace", () => {
  it("gives the typical time as the median, so one chat left open overnight doesn't move it", () => {
    const pace = summarizePace([row(10, 8), row(12, 9), row(14, 10), row(900, 11)]);
    expect(pace.minutes).toEqual({ typical: 13, least: 10, most: 900 });
    expect(pace.messages).toEqual({ typical: 9.5, least: 8, most: 11 });
  });

  it("counts how chats ended, most common first", () => {
    const pace = summarizePace([row(5, 3, "time"), row(6, 4, "question"), row(7, 5, "question"), row(8, 6, "turns")]);
    expect(pace.ended).toEqual([
      { by: "question", count: 2 },
      { by: "time", count: 1 },
      { by: "turns", count: 1 },
    ]);
  });

  it("has no numbers with no one finished, and no message count for chats without messages", () => {
    expect(summarizePace([])).toEqual({ finished: 0, minutes: null, messages: null, ended: [] });
    expect(summarizePace([row(5, 0, "student")]).messages).toBeNull();
  });
});

describe("minutesLabel", () => {
  it("reads like a person would say it", () => {
    expect(minutesLabel(0.4)).toBe("under a minute");
    expect(minutesLabel(12.3)).toBe("12 min");
    expect(minutesLabel(65)).toBe("1 hr 5 min");
    expect(minutesLabel(120)).toBe("2 hr");
  });
});
