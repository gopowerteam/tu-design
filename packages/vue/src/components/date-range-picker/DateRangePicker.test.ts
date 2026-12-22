import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DateRangePicker } from "./index";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("DateRangePicker", () => {
  /**
   * 无 modelValue 时视图月取自「今天」，用例点的是写死的 2026-10 格子，
   * 故用 defaultValue 把视图月钉死，避免跨月即失效的时间炸弹。
   */
  const OCT = ["2026-10-01", "2026-10-02"];

  /** 受控 open 挂载并等待弹层内容挂到 body（portal） */
  async function openPicker(props: Record<string, unknown> = {}) {
    const w = mount(DateRangePicker, { props: { open: true, ...props }, attachTo: document.body });
    await vi.waitFor(() => {
      if (!document.body.querySelector('[data-scope="date-picker"] [role="grid"]')) {
        throw new Error("日历格子未挂载");
      }
    });
    return w;
  }

  function cell(value: string): HTMLElement {
    const el = document.body.querySelector<HTMLElement>(
      `[data-part="table-cell-trigger"][data-value="${value}"]`,
    );
    expect(el, `格子 ${value} 应存在`).toBeTruthy();
    return el!;
  }

  /** 受控 v-model open 宿主：等待日历挂载并返回模型与 emit spy */
  async function mountControlled(
    initial: [string, string] | null,
    extraProps: Record<string, unknown> = {},
  ) {
    const model = ref<[string, string] | null>(initial);
    const onUpdate = vi.fn((value: [string, string] | null) => {
      model.value = value;
    });
    const Host = defineComponent({
      setup() {
        return () =>
          h(DateRangePicker, {
            modelValue: model.value,
            open: true,
            ...extraProps,
            "onUpdate:modelValue": (value: [string, string] | null) => {
              onUpdate(value);
            },
          });
      },
    });
    const w = mount(Host, { attachTo: document.body });
    await vi.waitFor(() => {
      if (!document.body.querySelector('[data-scope="date-picker"] [role="grid"]')) {
        throw new Error("日历格子未挂载");
      }
    });
    return { w, model, onUpdate };
  }

  it("渲染输入框、触发按钮与清除按钮（range 原生双框：起/止各一）", () => {
    const w = mount(DateRangePicker, {
      props: { modelValue: ["2026-10-09", "2026-10-15"] },
      attachTo: document.body,
    });
    expect(w.findAll("input").length).toBe(2);
    expect(w.find('[data-part="trigger"]').exists()).toBe(true);
    expect(w.find('[data-part="clear-trigger"]').exists()).toBe(true);
    w.unmount();
  });

  it("range 回显完整：外部赋值后起/止 input 各显一段（zag syncInputElement 按框分配）", () => {
    const w = mount(DateRangePicker, {
      props: { modelValue: ["2026-10-01", "2026-10-10"] },
      attachTo: document.body,
    });
    const inputs = w.findAll("input");
    expect(inputs.length).toBe(2);
    expect((inputs[0].element as HTMLInputElement).value).toBe("2026-10-01");
    expect((inputs[1].element as HTMLInputElement).value).toBe("2026-10-10");
    w.unmount();
  });

  it("外部 modelValue 变更后同步双框（非受控 machine + RootProvider）", async () => {
    const w = mount(DateRangePicker, {
      props: { modelValue: ["2026-10-01", "2026-10-10"] },
      attachTo: document.body,
    });
    await w.setProps({ modelValue: ["2026-10-03", "2026-10-04"] });
    const inputs = w.findAll("input");
    await vi.waitFor(() => {
      expect((inputs[0].element as HTMLInputElement).value).toBe("2026-10-03");
      expect((inputs[1].element as HTMLInputElement).value).toBe("2026-10-04");
    });
    await w.setProps({ modelValue: null });
    await vi.waitFor(() => {
      expect((inputs[0].element as HTMLInputElement).value).toBe("");
      expect((inputs[1].element as HTMLInputElement).value).toBe("");
    });
    w.unmount();
  });

  it("双月渲染（numOfMonths 默认 2）：跨月格子同时可见", async () => {
    await openPicker({ modelValue: ["2026-10-09", "2026-10-15"] });
    cell("2026-10-15");
    cell("2026-11-15");
  });

  it("点起点再点终点 → emit 有序 [ISO, ISO] 元组", async () => {
    const onUpdate = vi.fn();
    const w = await openPicker({ defaultValue: OCT, "onUpdate:modelValue": onUpdate });
    cell("2026-10-09").click();
    await w.vm.$nextTick();
    cell("2026-10-15").click();
    await w.vm.$nextTick();
    expect(onUpdate).toHaveBeenLastCalledWith(["2026-10-09", "2026-10-15"]);
    w.unmount();
  });

  it("乱序点选（先终点后起点）→ emit 仍按 start ≤ end 归一", async () => {
    const onUpdate = vi.fn();
    const w = await openPicker({ defaultValue: OCT, "onUpdate:modelValue": onUpdate });
    cell("2026-10-15").click();
    await w.vm.$nextTick();
    cell("2026-10-09").click();
    await w.vm.$nextTick();
    expect(onUpdate).toHaveBeenLastCalledWith(["2026-10-09", "2026-10-15"]);
    w.unmount();
  });

  it("mirror 回归锁：受控父组件不回显时，pending start 不丢、第二次点击仍完成选择", async () => {
    const onUpdate = vi.fn();
    const w = await openPicker({ defaultValue: OCT, "onUpdate:modelValue": onUpdate });
    cell("2026-10-09").click();
    await w.vm.$nextTick();
    cell("2026-10-15").click();
    await w.vm.$nextTick();
    expect(onUpdate).toHaveBeenLastCalledWith(["2026-10-09", "2026-10-15"]);
    w.unmount();
  });

  it("完整区间后点击新格子 → 开新区间（先 emit null 再 emit 新元组）", async () => {
    const onUpdate = vi.fn();
    const w = await openPicker({
      modelValue: ["2026-10-01", "2026-10-10"],
      "onUpdate:modelValue": onUpdate,
    });
    cell("2026-10-20").click();
    await w.vm.$nextTick();
    cell("2026-10-25").click();
    await w.vm.$nextTick();
    expect(onUpdate).toHaveBeenLastCalledWith(["2026-10-20", "2026-10-25"]);
    w.unmount();
  });

  it("外部 modelValue 同步：两端格子带 data-selected", async () => {
    await openPicker({ modelValue: ["2026-10-01", "2026-10-10"] });
    expect(cell("2026-10-01").hasAttribute("data-selected")).toBe(true);
    expect(cell("2026-10-10").hasAttribute("data-selected")).toBe(true);
    expect(cell("2026-10-05").hasAttribute("data-in-range")).toBe(true);
  });

  it("有值时清除按钮可点并发出 null", async () => {
    const onUpdate = vi.fn();
    const w = mount(DateRangePicker, {
      props: { modelValue: ["2026-10-09", "2026-10-15"], "onUpdate:modelValue": onUpdate },
      attachTo: document.body,
    });
    await w.find('[data-part="clear-trigger"]').trigger("click");
    expect(onUpdate).toHaveBeenLastCalledWith(null);
    w.unmount();
  });

  it("min/max 边界外格子不可选", async () => {
    await openPicker({
      modelValue: ["2026-10-09", "2026-10-15"],
      min: "2026-10-05",
      max: "2026-10-20",
    });
    expect(cell("2026-10-01").hasAttribute("data-disabled")).toBe(true);
    expect(cell("2026-10-25").hasAttribute("data-disabled")).toBe(true);
  });

  it("isDateUnavailable 命中格子不可选", async () => {
    await openPicker({
      modelValue: ["2026-10-09", "2026-10-15"],
      isDateUnavailable: (d: { day: number }) => d.day === 12,
    });
    expect(cell("2026-10-12").hasAttribute("data-disabled")).toBe(true);
    expect(cell("2026-10-13").hasAttribute("data-disabled")).toBe(false);
  });

  it("closeOnSelect：选起点不关弹层，选终点才关", async () => {
    const onOpen = vi.fn();
    const w = await openPicker({ defaultValue: OCT, "onUpdate:open": onOpen });
    cell("2026-10-09").click();
    await w.vm.$nextTick();
    expect(onOpen).not.toHaveBeenCalledWith(false);
    cell("2026-10-15").click();
    await w.vm.$nextTick();
    expect(onOpen).toHaveBeenCalledWith(false);
    w.unmount();
  });

  it("受控 open 时 Esc 关闭发出 update:open false", async () => {
    const onOpen = vi.fn();
    const w = await openPicker({ "onUpdate:open": onOpen });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await w.vm.$nextTick();
    expect(onOpen).toHaveBeenCalledWith(false);
    w.unmount();
  });

  it("键盘 ArrowDown 聚焦输入框可打开弹层并 emit update:open true", async () => {
    const onOpen = vi.fn();
    const w = mount(DateRangePicker, {
      props: { "onUpdate:open": onOpen },
      attachTo: document.body,
    });
    const content = () => document.body.querySelector('[data-part="content"]');
    expect(content()?.getAttribute("data-state")).toBe("closed");
    await w.find("input").trigger("keydown", { key: "ArrowDown" });
    await vi.waitFor(() => expect(content()?.getAttribute("data-state")).toBe("open"));
    expect(onOpen).toHaveBeenCalledWith(true);
    w.unmount();
  });

  it("attrs 透传首框 input（id/aria-label，label 关联语义）；次框不重复", () => {
    const w = mount(DateRangePicker, {
      attrs: { id: "range", "aria-label": "起止日期" },
      attachTo: document.body,
    });
    const inputs = w.findAll("input");
    expect(inputs.length).toBe(2);
    expect(inputs[0].attributes("id")).toBe("range");
    expect(inputs[0].attributes("aria-label")).toBe("起止日期");
    // 次框 id 由 ark 自动生成（...:input:1），不透传 attrs
    expect(inputs[1].attributes("id")).not.toBe("range");
    expect(inputs[1].attributes("aria-label")).not.toBe("起止日期");
    w.unmount();
  });

  it("非法 modelValue 不崩且忽略", () => {
    const w = mount(DateRangePicker, {
      props: { modelValue: ["abc", "2026-10-09"] },
      attachTo: document.body,
    });
    expect((w.find("input").element as HTMLInputElement).value).toBe("");
    w.unmount();
  });

  it("受控 v-model 手动键入起点/终点：不回填字面量 undefined，正确回传范围", async () => {
    const { w, model, onUpdate } = await mountControlled(null);
    const inputs = w.findAll("input");
    expect(inputs.length).toBe(2);
    const [startInput, endInput] = inputs;
    (startInput.element as HTMLInputElement).focus();
    await nextTick();
    await startInput.setValue("2026/12/21");
    await startInput.trigger("keydown", { key: "Enter" });
    await nextTick();
    await Promise.resolve();
    expect((startInput.element as HTMLInputElement).value).not.toBe("undefined");
    await vi.waitFor(() =>
      expect((startInput.element as HTMLInputElement).value).toBe("2026-12-21"),
    );
    (endInput.element as HTMLInputElement).focus();
    await nextTick();
    await endInput.setValue("2026/12/22");
    await endInput.trigger("keydown", { key: "Enter" });
    await nextTick();
    await Promise.resolve();
    expect((endInput.element as HTMLInputElement).value).not.toBe("undefined");
    await vi.waitFor(() => expect(onUpdate).toHaveBeenLastCalledWith(["2026-12-21", "2026-12-22"]));
    expect(model.value).toEqual(["2026-12-21", "2026-12-22"]);
    await vi.waitFor(() => expect((endInput.element as HTMLInputElement).value).toBe("2026-12-22"));
    w.unmount();
  });

  it("手动键入支持 - 分隔（input 捕获归一为 locale 分隔符 /）", async () => {
    const { w, model, onUpdate } = await mountControlled(null);
    const inputs = w.findAll("input");
    (inputs[0].element as HTMLInputElement).focus();
    await nextTick();
    await inputs[0].setValue("2026-12-21");
    await inputs[0].trigger("keydown", { key: "Enter" });
    await vi.waitFor(() =>
      expect((inputs[0].element as HTMLInputElement).value).toBe("2026-12-21"),
    );
    (inputs[1].element as HTMLInputElement).focus();
    await nextTick();
    await inputs[1].setValue("2026-12-22");
    await inputs[1].trigger("keydown", { key: "Enter" });
    await vi.waitFor(() => expect(onUpdate).toHaveBeenLastCalledWith(["2026-12-21", "2026-12-22"]));
    expect(model.value).toEqual(["2026-12-21", "2026-12-22"]);
    w.unmount();
  });

  it("日历同日点选两次完成单日范围 [d, d]（受控 v-model 回归）", async () => {
    const { w, model, onUpdate } = await mountControlled(["2026-10-01", "2026-10-02"]);
    cell("2026-10-15").click();
    await nextTick();
    await vi.waitFor(() => expect(onUpdate).toHaveBeenLastCalledWith(null));
    cell("2026-10-15").click();
    await nextTick();
    await vi.waitFor(() => expect(onUpdate).toHaveBeenLastCalledWith(["2026-10-15", "2026-10-15"]));
    expect(model.value).toEqual(["2026-10-15", "2026-10-15"]);
    w.unmount();
  });

  it("非受控 defaultValue 初始化区间", async () => {
    await openPicker({ defaultValue: ["2026-10-01", "2026-10-10"] });
    expect(cell("2026-10-01").hasAttribute("data-selected")).toBe(true);
    expect(cell("2026-10-10").hasAttribute("data-selected")).toBe(true);
  });

  it("range 样式：全格 primary/10 无缝条带、端点外侧小圆角、端点选中主色圆点", async () => {
    await openPicker({ modelValue: ["2026-10-03", "2026-10-28"] });
    const start = cell("2026-10-03");
    const middle = cell("2026-10-05");
    const end = cell("2026-10-28");
    expect(start.hasAttribute("data-in-range")).toBe(true);
    expect(middle.hasAttribute("data-in-range")).toBe(true);
    // 条带层在 trigger 全格（naive 对齐：primary @ 10% alpha）；排除本表月份外的补位格
    expect(middle.className).toContain(
      "data-[in-range]:not-data-[outside-view]:not-data-[range-start]:not-data-[range-end]:bg-primary/10",
    );
    // 端点：外侧小圆角
    expect(start.className).toContain("data-[range-start]:rounded-l-[3px]");
    expect(end.className).toContain("data-[range-end]:rounded-r-[3px]");
    // 视觉层：端点选中 24px 圆点主色；本表月份外补位格不参与（防止端点在双月表重复高亮）
    const startDot = start.firstElementChild as HTMLElement;
    expect(startDot.className).toContain("size-6");
    expect(startDot.className).toContain(
      "group-data-[selected]:not-group-data-[week-selected]:not-group-data-[outside-view]:bg-primary",
    );
    // 补位端点存在性（用户 bug 回归锁）：右表首行的 10-28 属于 10 月表 → 带 outside-view，
    // 同时 zag 按 date 值标 selected/range-end；修复后其 dot 不再渲染选中主色，且不可点击
    const trailingEnd = document.body.querySelector(
      '[data-part="table-cell-trigger"][data-outside-view][data-selected][data-range-end]',
    );
    expect(trailingEnd).toBeTruthy();
    expect(trailingEnd!.className).toContain("data-[outside-view]:pointer-events-none");
  });

  it("zh-CN 默认周一起始，表头单字显示（一/二/三，非周一/周二）", async () => {
    await openPicker({ modelValue: ["2026-10-01", "2026-10-10"] });
    const headers = [...document.body.querySelectorAll("[role='grid'] thead th")];
    expect(headers[0]?.textContent?.trim()).toBe("一");
    for (const th of headers) {
      expect(th.textContent).not.toContain("周");
      expect(th.textContent!.length).toBeLessThanOrEqual(1);
    }
  });

  it("第二月当月格可选（zag getUnitDuration 强制置 1 → 可见范围误缩为首月，outsideDaySelectable 对冲）", async () => {
    await openPicker({ modelValue: ["2026-10-03", "2026-10-28"] });
    const nov = document.body.querySelector<HTMLElement>(
      '[data-part="table-cell-trigger"][data-value="2026-11-15"]',
    );
    expect(nov).toBeTruthy();
    expect(nov!.hasAttribute("data-disabled")).toBe(false);
    expect(nov!.hasAttribute("data-selectable")).toBe(true);
  });

  it("弹层内无嵌套日历弹层（TCalendar embedded 形态不自建 Root/Content）", async () => {
    await openPicker({ modelValue: ["2026-10-03", "2026-10-28"] });
    expect(document.body.querySelectorAll('[data-part="content"]').length).toBe(1);
  });

  it("弹层 Portal 化：Positioner 直挂 body", async () => {
    await openPicker();
    const positioner = document.body.querySelector('[data-part="positioner"]');
    expect(positioner?.parentElement, "Positioner 应直挂 body").toBe(document.body);
  });

  function timeSelect(
    part: "time-hour" | "time-minute" | "time-second",
    index: 0 | 1,
  ): HTMLSelectElement {
    const els = document.body.querySelectorAll<HTMLSelectElement>(`[data-part="${part}"]`);
    expect(els.length, `${part} 应有起止两组`).toBe(2);
    return els[index]!;
  }

  async function chooseTime(
    part: "time-hour" | "time-minute" | "time-second",
    index: 0 | 1,
    value: string,
  ): Promise<void> {
    const select = timeSelect(part, index);
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
  }

  it("granularity=minute：起止双组时间列回显、修改发出完整区间且不关闭弹层", async () => {
    const { w, model, onUpdate } = await mountControlled(["2026-10-09T10:30", "2026-10-10T12:00"], {
      granularity: "minute",
    });
    expect(timeSelect("time-hour", 0).value).toBe("10");
    expect(timeSelect("time-minute", 0).value).toBe("30");
    expect(timeSelect("time-hour", 1).value).toBe("12");
    expect(timeSelect("time-minute", 1).value).toBe("0");

    await chooseTime("time-hour", 0, "9");
    await vi.waitFor(() =>
      expect(onUpdate).toHaveBeenLastCalledWith(["2026-10-09T09:30", "2026-10-10T12:00"]),
    );
    const inputs = w.findAll("input");
    await vi.waitFor(() => {
      expect((inputs[0].element as HTMLInputElement).value).toBe("2026-10-09T09:30");
      expect((inputs[1].element as HTMLInputElement).value).toBe("2026-10-10T12:00");
    });
    expect(document.body.querySelector('[data-part="content"]')?.getAttribute("data-state")).toBe(
      "open",
    );

    await chooseTime("time-hour", 1, "13");
    await vi.waitFor(() => expect(model.value).toEqual(["2026-10-09T09:30", "2026-10-10T13:00"]));
    w.unmount();
  });

  it("granularity=second：秒列修改并回显完整时分秒", async () => {
    const { w, model } = await mountControlled(["2026-10-09T10:30:45", "2026-10-09T11:31:46"], {
      granularity: "second",
    });
    expect(timeSelect("time-second", 0).value).toBe("45");
    expect(timeSelect("time-second", 1).value).toBe("46");
    await chooseTime("time-second", 1, "50");
    await vi.waitFor(() =>
      expect(model.value).toEqual(["2026-10-09T10:30:45", "2026-10-09T11:31:50"]),
    );
    w.unmount();
  });

  it("修改时间导致 start > end 时按完整时间自动排序交换端点", async () => {
    const { w, model } = await mountControlled(["2026-10-09T10:00", "2026-10-09T12:00"], {
      granularity: "minute",
    });
    await chooseTime("time-hour", 0, "14");
    await vi.waitFor(() => expect(model.value).toEqual(["2026-10-09T12:00", "2026-10-09T14:00"]));
    await vi.waitFor(() => {
      expect(timeSelect("time-hour", 0).value).toBe("12");
      expect(timeSelect("time-hour", 1).value).toBe("14");
    });
    w.unmount();
  });

  it("时间粒度 min/max 边界钳制两端与外部越界值", async () => {
    const { w, model } = await mountControlled(["2026-10-09T10:00", "2026-10-09T16:00"], {
      granularity: "minute",
      min: "2026-10-09T09:00",
      max: "2026-10-09T18:00",
    });
    await chooseTime("time-hour", 1, "20");
    await vi.waitFor(() => expect(model.value).toEqual(["2026-10-09T10:00", "2026-10-09T18:00"]));
    w.unmount();

    const out = await mountControlled(["2026-10-10T20:00", "2026-10-09T08:00"], {
      granularity: "minute",
      min: "2026-10-09T10:00",
      max: "2026-10-10T18:00",
    });
    const inputs = out.w.findAll("input");
    await vi.waitFor(() => {
      expect((inputs[0].element as HTMLInputElement).value).toBe("2026-10-09T10:00");
      expect((inputs[1].element as HTMLInputElement).value).toBe("2026-10-10T18:00");
    });
    out.w.unmount();
  });

  it("时间粒度默认 closeOnSelect=false（选完终点不关），显式 true 仍关闭", async () => {
    const onOpen = vi.fn();
    const w = await openPicker({
      defaultValue: OCT,
      granularity: "minute",
      "onUpdate:open": onOpen,
    });
    cell("2026-10-09").click();
    await nextTick();
    cell("2026-10-15").click();
    await nextTick();
    expect(onOpen).not.toHaveBeenCalledWith(false);
    w.unmount();

    const onOpenExplicit = vi.fn();
    const w2 = await openPicker({
      defaultValue: OCT,
      granularity: "minute",
      closeOnSelect: true,
      "onUpdate:open": onOpenExplicit,
    });
    cell("2026-10-09").click();
    await nextTick();
    cell("2026-10-15").click();
    await vi.waitFor(() => expect(onOpenExplicit).toHaveBeenCalledWith(false));
    w2.unmount();
  });

  it("时间粒度未完成区间时时间列禁用，点选日期后仍可设置时间", async () => {
    const { w, model, onUpdate } = await mountControlled(["2026-10-01", "2026-10-02"], {
      granularity: "minute",
    });
    await vi.waitFor(() => expect(timeSelect("time-hour", 0).disabled).toBe(false));

    cell("2026-10-09").click();
    await nextTick();
    await vi.waitFor(() => expect(onUpdate).toHaveBeenLastCalledWith(null));
    expect(timeSelect("time-hour", 0).disabled).toBe(true);
    expect(timeSelect("time-hour", 1).disabled).toBe(true);

    cell("2026-10-15").click();
    await nextTick();
    await vi.waitFor(() => expect(model.value).toEqual(["2026-10-09T00:00", "2026-10-15T00:00"]));
    await vi.waitFor(() => expect(timeSelect("time-hour", 0).disabled).toBe(false));
    await chooseTime("time-hour", 0, "9");
    await vi.waitFor(() => expect(model.value).toEqual(["2026-10-09T09:00", "2026-10-15T00:00"]));
    w.unmount();
  });

  it("day 粒度不渲染时间列", async () => {
    await openPicker({ modelValue: ["2026-10-01", "2026-10-10"] });
    expect(document.body.querySelector('[data-part="time-columns"]')).toBeNull();
  });

  it("ids 全量覆盖（无冒号）：渲染出的 id 无冒号，input 无垃圾 ids 属性", async () => {
    const w = await openPicker();
    // 仅校验 8 个字符串覆盖口对应的渲染元素（input/prev 等函数型口保留 zag 缺省 id）
    const scoped = ["root", "control", "trigger", "clear-trigger", "content", "positioner"].map(
      (part) => document.body.querySelector<HTMLElement>(`[data-part="${part}"]`),
    );
    for (const el of scoped) {
      expect(el, "覆盖口元素应已渲染").toBeTruthy();
      expect(el!.id, `${el!.getAttribute("data-part")} id 无冒号`).not.toContain(":");
    }
    const input = document.body.querySelector<HTMLInputElement>('[data-scope="date-picker"] input');
    expect(input?.hasAttribute("ids")).toBe(false);
    w.unmount();
  });
});
