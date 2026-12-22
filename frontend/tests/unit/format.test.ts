import { describe, expect, test } from "vitest";
import { clock, deadline, duration, fullDate, moment, rupees } from "@/lib/format";

const india = { timeZone: "Asia/Kolkata" };
const now = new Date("2026-12-22T06:00:00Z"); // 11:30 in India

describe("rupees", () => {
  test("groups the digits the Indian way and writes no paise", () => {
    expect(rupees(1499)).toBe("₹1,499");
    expect(rupees(125000)).toBe("₹1,25,000");
    expect(rupees(0)).toBe("₹0");
  });
});

describe("moment", () => {
  test.each([
    ["2026-12-22T08:35:00Z", "today, 14:05"],
    ["2026-12-23T04:10:00Z", "tomorrow, 09:40"],
    ["2026-12-21T04:10:00Z", "yesterday, 09:40"],
    ["2026-12-25T04:10:00Z", "Fri 25 Dec, 09:40"],
    ["2026-12-22T18:30:00Z", "tomorrow, 00:00"],
  ])("%s is %s", (iso, text) => {
    expect(moment(iso, now, india)).toBe(text);
  });
});

test("a line of the log names the day only when it was not today", () => {
  expect(clock("2026-12-22T04:10:00Z", now, india)).toBe("09:40");
  expect(clock("2026-12-21T18:29:00Z", now, india)).toBe("21 Dec, 23:59");
});

describe("deadline", () => {
  test.each([
    ["2026-12-23T04:10:00Z", "Tomorrow, 09:40 (22 hours left)"],
    ["2026-12-22T07:00:00Z", "Today, 12:30 (1 hour left)"],
    ["2026-12-22T06:45:30Z", "Today, 12:15 (45 minutes left)"],
    ["2026-12-22T06:00:20Z", "Today, 11:30 (less than a minute left)"],
    ["2026-12-25T06:00:00Z", "Fri 25 Dec, 11:30 (3 days left)"],
    ["2026-12-22T05:59:00Z", "Today, 11:29 (time is up)"],
  ])("%s is %s", (iso, text) => {
    expect(deadline(iso, now, india)).toBe(text);
  });
});

describe("duration", () => {
  test.each([
    [1, "1 second"],
    [30, "30 seconds"],
    [60, "1 minute"],
    [61, "2 minutes"],
    [3600, "60 minutes"],
    [7200, "2 hours"],
  ])("%i seconds is %s", (seconds, text) => {
    expect(duration(seconds)).toBe(text);
  });
});

test("a full date names the day where it is read", () => {
  expect(fullDate("2026-12-21T20:00:00Z", india)).toBe("22 Dec 2026");
});
