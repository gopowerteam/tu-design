import { describe, expect, it } from "vite-plus/test";
import {
  applyTime,
  constrainDateTime,
  formatIsoDate,
  formatIsoDateTime,
  formatIsoDateTimeRange,
  formatIsoMonth,
  formatIsoYear,
  normalizeDateInputSeparator,
  parseIsoDate,
  parseIsoDateTime,
  parseIsoDateTimeBoundary,
  parseIsoDateTimeRange,
  parseIsoMonth,
  parseIsoRange,
  parseIsoYear,
  readTimeParts,
  stripTime,
  toDateBoundary,
} from "./shared";

describe("parseIsoDate / formatIsoDate", () => {
  it("ISO 串 ↔ DateValue 往返", () => {
    const d = parseIsoDate("2026-10-09");
    expect(d).toBeDefined();
    expect(d!.year).toBe(2026);
    expect(d!.month).toBe(10);
    expect(d!.day).toBe(9);
    expect(formatIsoDate(d!)).toBe("2026-10-09");
  });

  it("非法/非严格 ISO 返回 undefined", () => {
    expect(parseIsoDate("")).toBeUndefined();
    expect(parseIsoDate("abc")).toBeUndefined();
    expect(parseIsoDate("2026-2-3")).toBeUndefined();
  });

  it("兼容 locale 分隔符：/ 分隔的补零日期归一为 ISO（zag 键入清洗路径）", () => {
    const d = parseIsoDate("2026/10/09");
    expect(d).toBeDefined();
    expect(formatIsoDate(d!)).toBe("2026-10-09");
  });

  it("normalizeDateInputSeparator：input 捕获阶段把 - 替换为 / 并恢复光标区间", () => {
    const input = document.createElement("input");
    input.value = "2026-10-09";
    input.setSelectionRange(5, 7);
    normalizeDateInputSeparator({ target: input } as unknown as Event);
    expect(input.value).toBe("2026/10/09");
    expect(input.selectionStart).toBe(5);
    expect(input.selectionEnd).toBe(7);

    const slashInput = document.createElement("input");
    slashInput.value = "2026/10/09";
    normalizeDateInputSeparator({ target: slashInput } as unknown as Event);
    expect(slashInput.value).toBe("2026/10/09");
  });
});

describe("parseIsoDateTime / formatIsoDateTime", () => {
  it("day 粒度与既有日期值域一致，忽略时间分句", () => {
    const d = parseIsoDateTime("2026-10-09")!;
    expect(formatIsoDateTime(d)).toBe("2026-10-09");
    expect("hour" in d).toBe(false);
    const withTime = parseIsoDateTime("2026-10-09T10:30:45", "day")!;
    expect("hour" in withTime).toBe(false);
    expect(formatIsoDateTime(withTime, "day")).toBe("2026-10-09");
  });

  it("minute 粒度：格式化补零/截断，解析兼容斜杠与空格/T 分隔", () => {
    const d = parseIsoDateTime("2026/10/09 10:30:45", "minute")!;
    expect("hour" in d && d.hour).toBe(10);
    expect("hour" in d && d.minute).toBe(30);
    expect("hour" in d && d.second).toBe(0);
    expect(formatIsoDateTime(d, "minute")).toBe("2026-10-09T10:30");
    expect(formatIsoDateTime(parseIsoDateTime("2026-10-09")!, "minute")).toBe("2026-10-09T00:00");
  });

  it("second 粒度：缺秒补 00，格式化保留秒", () => {
    const d = parseIsoDateTime("2026-10-09T10:30", "second")!;
    expect("hour" in d && d.second).toBe(0);
    expect(formatIsoDateTime(d, "second")).toBe("2026-10-09T10:30:00");
    const full = parseIsoDateTime("2026-10-09T10:30:45", "second")!;
    expect(formatIsoDateTime(full, "second")).toBe("2026-10-09T10:30:45");
  });

  it("非法日期/时间/非补零输入返回 undefined", () => {
    for (const raw of [
      "",
      "abc",
      "2026-2-3",
      "2026-10-09T9:30",
      "2026-10-09T10",
      "2026-10-09T25:00",
      "2026-02-30T10:00",
      "2026-10-09T10:61",
    ]) {
      expect(parseIsoDateTime(raw, "second"), raw).toBeUndefined();
    }
  });

  it("仅日期输入返回 CalendarDate（保留 preserveTime 语义）", () => {
    const dateOnly = parseIsoDateTime("2026-10-09", "minute")!;
    expect("hour" in dateOnly).toBe(false);
  });
});

describe("parseIsoDateTimeRange / formatIsoDateTimeRange", () => {
  it("按完整日期时间排序，同一天内时间乱序也会归一", () => {
    const r = parseIsoDateTimeRange(["2026-10-09T12:00", "2026-10-09T08:00"], "minute")!;
    expect(r).toBeDefined();
    expect(formatIsoDateTimeRange(r, "minute")).toEqual(["2026-10-09T08:00", "2026-10-09T12:00"]);
  });

  it("second 粒度格式化保留秒；空/非法返回 undefined/null", () => {
    const r = parseIsoDateTimeRange(["2026-10-09T12:00:05", "2026-10-09T08:00:09"], "second")!;
    expect(formatIsoDateTimeRange(r, "second")).toEqual([
      "2026-10-09T08:00:09",
      "2026-10-09T12:00:05",
    ]);
    expect(parseIsoDateTimeRange(null, "minute")).toBeUndefined();
    expect(parseIsoDateTimeRange(["abc", "2026-10-09T08:00"], "minute")).toBeUndefined();
    expect(formatIsoDateTimeRange(null, "minute")).toBeNull();
  });
});

describe("parseIsoDateTimeBoundary / toDateBoundary", () => {
  it("时间粒度下纯日期边界展开为当日首尾时刻", () => {
    const min = parseIsoDateTimeBoundary("2026-10-09", "minute", "min")!;
    const max = parseIsoDateTimeBoundary("2026-10-09", "minute", "max")!;
    expect(formatIsoDateTime(min, "second")).toBe("2026-10-09T00:00:00");
    expect(formatIsoDateTime(max, "second")).toBe("2026-10-09T23:59:59");
    expect("hour" in max && max.millisecond).toBe(999);
  });

  it("显式带时间的边界保留精确时间；day 粒度返回日期级边界", () => {
    const min = parseIsoDateTimeBoundary("2026-10-09T10:30", "minute", "min")!;
    const max = parseIsoDateTimeBoundary("2026-10-09T18:30", "minute", "max")!;
    expect(formatIsoDateTime(min, "minute")).toBe("2026-10-09T10:30");
    expect(formatIsoDateTime(max, "minute")).toBe("2026-10-09T18:30");
    const dayMin = parseIsoDateTimeBoundary("2026-10-09", "day", "min")!;
    expect("hour" in dayMin).toBe(false);
    expect(parseIsoDateTimeBoundary("abc", "minute", "min")).toBeUndefined();
  });

  it("toDateBoundary 生成日期级首尾边界", () => {
    const raw = parseIsoDateTime("2026-10-09T12:00", "minute")!;
    expect(formatIsoDateTime(toDateBoundary(raw, "min"), "second")).toBe("2026-10-09T00:00:00");
    expect(formatIsoDateTime(toDateBoundary(raw, "max"), "second")).toBe("2026-10-09T23:59:59");
  });
});

describe("constrainDateTime / readTimeParts / applyTime", () => {
  it("完整比较日期与时间：低于 min 取 min，高于 max 取 max，区间内原样", () => {
    const min = parseIsoDateTime("2026-10-09T10:00", "minute")!;
    const max = parseIsoDateTime("2026-10-09T18:00", "minute")!;
    const early = parseIsoDateTime("2026-10-09T08:00", "minute")!;
    const late = parseIsoDateTime("2026-10-09T20:00", "minute")!;
    const inside = parseIsoDateTime("2026-10-09T12:00", "minute")!;
    expect(formatIsoDateTime(constrainDateTime(early, min, max), "minute")).toBe(
      "2026-10-09T10:00",
    );
    expect(formatIsoDateTime(constrainDateTime(late, min, max), "minute")).toBe("2026-10-09T18:00");
    expect(constrainDateTime(inside, min, max)).toBe(inside);
    // 仅日期值在 min 当日按 00:00 比较，低于时间下界被钳到 min
    const dateOnly = parseIsoDateTime("2026-10-09", "minute")!;
    expect(formatIsoDateTime(constrainDateTime(dateOnly, min, max), "minute")).toBe(
      "2026-10-09T10:00",
    );
    // 跨日钳制
    const nextDay = parseIsoDateTime("2026-10-10T09:00", "minute")!;
    expect(formatIsoDateTime(constrainDateTime(nextDay, min, max), "minute")).toBe(
      "2026-10-09T18:00",
    );
  });

  it("readTimeParts / applyTime 按粒度读写时间", () => {
    const dateOnly = parseIsoDateTime("2026-10-09")!;
    expect(readTimeParts(dateOnly)).toEqual({ hour: 0, minute: 0, second: 0 });
    const source = parseIsoDateTime("2026-10-09T10:20:30", "second")!;
    expect(readTimeParts(source)).toEqual({ hour: 10, minute: 20, second: 30 });
    const minute = applyTime(source, { hour: 8, minute: 5, second: 45 }, "minute");
    expect(formatIsoDateTime(minute, "second")).toBe("2026-10-09T08:05:00");
    const second = applyTime(dateOnly, { hour: 8, minute: 5, second: 45 }, "second");
    expect(formatIsoDateTime(second, "second")).toBe("2026-10-09T08:05:45");
    expect(applyTime(dateOnly, { hour: 8, minute: 5, second: 45 }, "day")).toBe(dateOnly);
  });

  it("stripTime 去除时间部分并保留日历日期", () => {
    const dateTime = parseIsoDateTime("2026-10-09T10:20:30", "second")!;
    const stripped = stripTime(dateTime);
    expect("hour" in stripped).toBe(false);
    expect(formatIsoDate(stripped)).toBe("2026-10-09");
    const dateOnly = parseIsoDateTime("2026-10-09")!;
    expect(stripTime(dateOnly)).toBe(dateOnly);
  });
});

describe("parseIsoMonth / formatIsoMonth", () => {
  it("ISO 月串 ↔ DateValue 往返（锚定 1 日）", () => {
    const m = parseIsoMonth("2026-10");
    expect(m).toBeDefined();
    expect(m!.year).toBe(2026);
    expect(m!.month).toBe(10);
    expect(m!.day).toBe(1);
    // 月值格式化不能走 toString()（会带 day），须手动拼接
    expect(formatIsoMonth(m!)).toBe("2026-10");
  });

  it("非法/非补零返回 undefined，/ 分隔符兼容", () => {
    expect(parseIsoMonth("")).toBeUndefined();
    expect(parseIsoMonth("abc")).toBeUndefined();
    expect(parseIsoMonth("2026-1")).toBeUndefined();
    expect(parseIsoMonth("2026/10")).toBeDefined();
    expect(parseIsoMonth("2026-10-15")).toBeUndefined();
  });
});

describe("parseIsoYear / formatIsoYear", () => {
  it("ISO 年串 ↔ DateValue 往返（锚定 1 月 1 日）", () => {
    const y = parseIsoYear("2026");
    expect(y).toBeDefined();
    expect(y!.year).toBe(2026);
    expect(formatIsoYear(y!)).toBe("2026");
  });

  it("非四位年份返回 undefined", () => {
    expect(parseIsoYear("")).toBeUndefined();
    expect(parseIsoYear("26")).toBeUndefined();
    expect(parseIsoYear("2026-01")).toBeUndefined();
  });
});

describe("parseIsoRange", () => {
  it("两侧合法解析为有序 DateValue 元组", () => {
    const r = parseIsoRange(["2026-10-09", "2026-10-15"]);
    expect(r).toBeDefined();
    expect(r![0].day).toBe(9);
    expect(r![1].day).toBe(15);
  });

  it("乱序输入归一为 start ≤ end", () => {
    const r = parseIsoRange(["2026-10-15", "2026-10-09"]);
    expect(r).toBeDefined();
    expect(r![0].day).toBe(9);
    expect(r![1].day).toBe(15);
  });

  it("null / 任一侧非法返回 undefined", () => {
    expect(parseIsoRange(null)).toBeUndefined();
    expect(parseIsoRange(undefined)).toBeUndefined();
    expect(parseIsoRange(["abc", "2026-10-09"])).toBeUndefined();
    expect(parseIsoRange(["2026-10-09", ""])).toBeUndefined();
  });
});
