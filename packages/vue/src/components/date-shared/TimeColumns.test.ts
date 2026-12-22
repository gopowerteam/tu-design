import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it } from "vite-plus/test";
import TimeColumns from "./TimeColumns.vue";
import { parseIsoDateTime } from "./shared";

afterEach(() => {
  document.body.innerHTML = "";
});

function timeSelect(part: "time-hour" | "time-minute" | "time-second"): HTMLSelectElement {
  const el = document.querySelector<HTMLSelectElement>(`[data-part="${part}"]`);
  expect(el, `${part} 应渲染`).toBeTruthy();
  return el!;
}

async function chooseTime(
  part: "time-hour" | "time-minute" | "time-second",
  value: string,
): Promise<void> {
  const select = timeSelect(part);
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await nextTick();
}

describe("TimeColumns", () => {
  it("minute 粒度渲染时分两列并回显日期时间值", () => {
    const value = parseIsoDateTime("2026-10-09T10:20", "minute")!;
    const w = mount(TimeColumns, {
      props: { modelValue: value, granularity: "minute", label: "时间" },
      attachTo: document.body,
    });
    expect(timeSelect("time-hour").value).toBe("10");
    expect(timeSelect("time-minute").value).toBe("20");
    expect(document.querySelector('[data-part="time-second"]')).toBeNull();
    expect(timeSelect("time-hour").getAttribute("aria-label")).toBe("时间 时");
    w.unmount();
  });

  it("second 粒度渲染秒列并回显完整时分秒", () => {
    const value = parseIsoDateTime("2026-10-09T10:20:30", "second")!;
    const w = mount(TimeColumns, {
      props: { modelValue: value, granularity: "second" },
      attachTo: document.body,
    });
    expect(timeSelect("time-hour").value).toBe("10");
    expect(timeSelect("time-minute").value).toBe("20");
    expect(timeSelect("time-second").value).toBe("30");
    w.unmount();
  });

  it("CalendarDate 无时间字段按 00:00 回显，minute 粒度发出秒归 0", async () => {
    const value = parseIsoDateTime("2026-10-09")!;
    const w = mount(TimeColumns, {
      props: { modelValue: value, granularity: "minute" },
      attachTo: document.body,
    });
    expect(timeSelect("time-hour").value).toBe("0");
    expect(timeSelect("time-minute").value).toBe("0");
    await chooseTime("time-hour", "9");
    expect(w.emitted("change")).toEqual([[{ hour: 9, minute: 0, second: 0 }]]);
    w.unmount();
  });

  it("秒变更发出完整时分秒", async () => {
    const value = parseIsoDateTime("2026-10-09T10:20:30", "second")!;
    const w = mount(TimeColumns, {
      props: { modelValue: value, granularity: "second" },
      attachTo: document.body,
    });
    await chooseTime("time-second", "45");
    expect(w.emitted("change")).toEqual([[{ hour: 10, minute: 20, second: 45 }]]);
    w.unmount();
  });

  it("空值、disabled、readOnly 时全部 select 禁用且不 emit", async () => {
    for (const props of [
      { modelValue: null, granularity: "minute" as const },
      {
        modelValue: parseIsoDateTime("2026-10-09T10:20", "minute")!,
        granularity: "minute" as const,
        disabled: true,
      },
      {
        modelValue: parseIsoDateTime("2026-10-09T10:20", "minute")!,
        granularity: "minute" as const,
        readOnly: true,
      },
    ]) {
      const w = mount(TimeColumns, { props, attachTo: document.body });
      expect(timeSelect("time-hour").disabled).toBe(true);
      expect(timeSelect("time-minute").disabled).toBe(true);
      await chooseTime("time-hour", "9");
      expect(w.emitted("change")).toBeUndefined();
      w.unmount();
    }
  });
});
