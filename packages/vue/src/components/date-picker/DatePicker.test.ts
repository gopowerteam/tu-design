import type { DateValue } from "@ark-ui/vue/date-picker";
import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DatePicker } from "./index";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("DatePicker", () => {
  /** 受控 open 挂载并等待弹层内容挂到 body（portal） */
  async function openPicker(props: Record<string, unknown> = {}) {
    const w = mount(DatePicker, { props: { open: true, ...props }, attachTo: document.body });
    await vi.waitFor(() => {
      if (!document.body.querySelector('[data-scope="date-picker"] [role="grid"]')) {
        throw new Error("日历格子未挂载");
      }
    });
    return w;
  }

  function cell(value: string): HTMLElement {
    // 注意：TableCell(td) 与 TableCellTrigger(div) 都带 data-value，zag 的 onClick 在内层 trigger 上
    const el = document.body.querySelector<HTMLElement>(
      `[data-part="table-cell-trigger"][data-value="${value}"]`,
    );
    expect(el, `格子 ${value} 应存在`).toBeTruthy();
    return el!;
  }

  it("渲染输入框、触发按钮与清除按钮", () => {
    const w = mount(DatePicker, { props: { modelValue: "2026-10-09" }, attachTo: document.body });
    expect(w.find("input").exists()).toBe(true);
    expect(w.find('[data-part="trigger"]').exists()).toBe(true);
    expect(w.find('[data-part="clear-trigger"]').exists()).toBe(true);
    w.unmount();
  });

  it("点格子发出 ISO 串（modelValue 锚定当月视图）", async () => {
    const onUpdate = vi.fn();
    const w = await openPicker({ modelValue: "2026-10-09", "onUpdate:modelValue": onUpdate });
    cell("2026-10-15").click();
    await w.vm.$nextTick();
    expect(onUpdate).toHaveBeenLastCalledWith("2026-10-15");
    w.unmount();
  });

  it("外部赋值回显到输入框（默认 ISO format）", () => {
    const w = mount(DatePicker, { props: { modelValue: "2026-10-09" }, attachTo: document.body });
    expect((w.find("input").element as HTMLInputElement).value).toBe("2026-10-09");
    w.unmount();
  });

  it("外部 modelValue 变更后同步输入框（非受控 machine + RootProvider）", async () => {
    const w = mount(DatePicker, { props: { modelValue: "2026-10-09" }, attachTo: document.body });
    await w.setProps({ modelValue: "2026-10-15" });
    await vi.waitFor(() =>
      expect((w.find("input").element as HTMLInputElement).value).toBe("2026-10-15"),
    );
    await w.setProps({ modelValue: null });
    await vi.waitFor(() => expect((w.find("input").element as HTMLInputElement).value).toBe(""));
    w.unmount();
  });

  it("有值时清除按钮可点并发出 null", async () => {
    const onUpdate = vi.fn();
    const w = mount(DatePicker, {
      props: { modelValue: "2026-10-09", "onUpdate:modelValue": onUpdate },
      attachTo: document.body,
    });
    await w.find('[data-part="clear-trigger"]').trigger("click");
    expect(onUpdate).toHaveBeenLastCalledWith(null);
    w.unmount();
  });

  it("空值时点击清除无多余 emit（值已为空，无 onChange）", async () => {
    const onUpdate = vi.fn();
    const w = mount(DatePicker, {
      props: { modelValue: null, "onUpdate:modelValue": onUpdate },
      attachTo: document.body,
    });
    expect((w.find("input").element as HTMLInputElement).value).toBe("");
    await w.find('[data-part="clear-trigger"]').trigger("click");
    expect(onUpdate).not.toHaveBeenCalled();
    w.unmount();
  });

  it("min 边界外格子不可选", async () => {
    await openPicker({ modelValue: "2026-10-09", min: "2026-10-10" });
    const before = cell("2026-10-05");
    expect(
      before.hasAttribute("data-disabled") || before.getAttribute("aria-disabled") === "true",
    ).toBe(true);
  });

  it("isDateUnavailable 命中格子不可选", async () => {
    await openPicker({
      modelValue: "2026-10-09",
      isDateUnavailable: (d: DateValue) => d.day === 15,
    });
    const unavailable = cell("2026-10-15");
    expect(
      unavailable.hasAttribute("data-disabled") ||
        unavailable.getAttribute("aria-disabled") === "true",
    ).toBe(true);
    const available = cell("2026-10-16");
    expect(
      available.hasAttribute("data-disabled") || available.getAttribute("aria-disabled") === "true",
    ).toBe(false);
  });

  it("closeOnSelect=false 时选中后弹层不关", async () => {
    const onOpen = vi.fn();
    const w = await openPicker({
      modelValue: "2026-10-09",
      closeOnSelect: false,
      "onUpdate:open": onOpen,
    });
    cell("2026-10-15").click();
    await w.vm.$nextTick();
    expect(onOpen).not.toHaveBeenCalledWith(false);
    w.unmount();
  });

  it("closeOnSelect 默认选中后关弹层", async () => {
    const onOpen = vi.fn();
    const w = await openPicker({ modelValue: "2026-10-09", "onUpdate:open": onOpen });
    cell("2026-10-15").click();
    await w.vm.$nextTick();
    expect(onOpen).toHaveBeenCalledWith(false);
    w.unmount();
  });

  it("zh-CN 默认周一起始，表头单字显示（一/二/三，非周一/周二）", async () => {
    await openPicker({ modelValue: "2026-10-09" });
    const headers = [...document.body.querySelectorAll("[role='grid'] thead th")];
    expect(headers[0]?.textContent?.trim()).toBe("一");
    for (const th of headers) {
      expect(th.textContent).not.toContain("周");
      expect(th.textContent!.length).toBeLessThanOrEqual(1);
    }
  });

  it("受控 open 时 Esc 关闭发出 update:open false", async () => {
    const onOpen = vi.fn();
    const w = await openPicker({ "onUpdate:open": onOpen });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await w.vm.$nextTick();
    expect(onOpen).toHaveBeenCalledWith(false);
    w.unmount();
  });

  it("非受控：点触发按钮开弹层", async () => {
    const w = mount(DatePicker, { attachTo: document.body });
    await w.find('[data-part="trigger"]').trigger("click");
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-scope="date-picker"]')).toBeTruthy(),
    );
    w.unmount();
  });

  it("非受控：点击输入框也打开弹层", async () => {
    const w = mount(DatePicker, { attachTo: document.body });
    // zag 的 Content 恒挂载（closed 时 hidden），以 data-state 断言开合
    const content = () => document.body.querySelector('[data-part="content"]');
    expect(content()?.getAttribute("data-state")).toBe("closed");
    await w.find("input").trigger("click");
    await vi.waitFor(() => expect(content()?.getAttribute("data-state")).toBe("open"));
    w.unmount();
  });

  it("readOnly 时点击输入框不打开弹层", async () => {
    const w = mount(DatePicker, { props: { readOnly: true }, attachTo: document.body });
    await w.find("input").trigger("click");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.body.querySelector('[data-part="content"]')?.getAttribute("data-state")).toBe(
      "closed",
    );
    w.unmount();
  });

  it("日历表格走原生 table 布局：table-fixed 均分列、行不 flex 化", async () => {
    const w = await openPicker();
    const table = document.body.querySelector('[data-scope="date-picker"] table');
    expect(table?.className).toContain("table-fixed");
    expect(table?.className).toContain("border-collapse");
    document.body.querySelectorAll('[data-scope="date-picker"] tr').forEach((tr) => {
      expect(tr.className).not.toContain("flex");
    });
    document.body
      .querySelectorAll('[data-scope="date-picker"] [data-part="table-cell-trigger"]')
      .forEach((el) => {
        if (el.getAttribute("data-view") === "day") {
          // 双层格子：trigger 带命中区 group，视觉圆点层带小圆角
          expect(el.className).toContain("group");
          expect(el.firstElementChild?.className).toContain("rounded-[3px]");
        } else {
          // 月/年视图单层格子沿用小圆角语言
          expect(el.className).toContain("rounded-[3px]");
        }
      });
    w.unmount();
  });

  it("格子触发器撑满整格（w-full）：选中/hover 背景无露缝", async () => {
    const w = await openPicker();
    document.body
      .querySelectorAll('[data-scope="date-picker"] [data-part="table-cell-trigger"]')
      .forEach((el) => {
        expect(el.className).toContain("w-full");
        expect(el.className).not.toContain("w-8");
      });
    w.unmount();
  });

  it("表头/格子带宿主样式防御：important 重置 padding、表头不折行（VitePress .vp-doc th 污染回归锁）", async () => {
    const w = await openPicker();
    const th = document.body.querySelector('[data-scope="date-picker"] th');
    expect(th?.className).toContain("p-0!");
    expect(th?.className).toContain("text-xs!");
    expect(th?.className).toContain("whitespace-nowrap");
    document.body.querySelectorAll('[data-scope="date-picker"] td').forEach((td) => {
      expect(td.className).toContain("p-0!");
    });
    w.unmount();
  });

  it("disabled 禁用输入框与触发按钮", () => {
    const w = mount(DatePicker, { props: { disabled: true }, attachTo: document.body });
    expect(w.find("input").attributes("disabled")).toBeDefined();
    expect(w.find('[data-part="trigger"]').attributes("disabled")).toBeDefined();
    w.unmount();
  });

  it("attrs 透传真实 input（id/aria-label）", () => {
    const w = mount(DatePicker, {
      attrs: { id: "dob", "aria-label": "出生日期" },
      attachTo: document.body,
    });
    const input = w.find("input");
    expect(input.attributes("id")).toBe("dob");
    expect(input.attributes("aria-label")).toBe("出生日期");
    w.unmount();
  });

  it("非受控 defaultValue 点选后输入框回显", async () => {
    const w = await openPicker({ defaultValue: "2026-10-09" });
    cell("2026-10-15").click();
    await w.vm.$nextTick();
    expect((w.find("input").element as HTMLInputElement).value).toBe("2026-10-15");
    w.unmount();
  });

  it("非法 modelValue 不崩且忽略", () => {
    const w = mount(DatePicker, { props: { modelValue: "abc" }, attachTo: document.body });
    expect((w.find("input").element as HTMLInputElement).value).toBe("");
    w.unmount();
  });

  it("键盘 ArrowDown 聚焦输入框可打开弹层并 emit update:open true", async () => {
    const onOpen = vi.fn();
    const w = mount(DatePicker, { props: { "onUpdate:open": onOpen }, attachTo: document.body });
    const content = () => document.body.querySelector('[data-part="content"]');
    expect(content()?.getAttribute("data-state")).toBe("closed");
    await w.find("input").trigger("keydown", { key: "ArrowDown" });
    await vi.waitFor(() => expect(content()?.getAttribute("data-state")).toBe("open"));
    expect(onOpen).toHaveBeenCalledWith(true);
    w.unmount();
  });

  it("手动键入合法日期后 Enter 提交 ISO 值（parse 钩子路径）", async () => {
    const onUpdate = vi.fn();
    const w = mount(DatePicker, {
      props: { modelValue: "2026-10-09", "onUpdate:modelValue": onUpdate },
      attachTo: document.body,
    });
    const input = w.find("input");
    // 键入须用 locale 分隔符（zh-CN 为 "/"，zag 会剥掉 "-"）；提交值仍为 ISO
    await input.setValue("2026/10/20");
    await input.trigger("keydown", { key: "Enter" });
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledWith("2026-10-20"));
    w.unmount();
  });

  it("手动键入合法日期后 Enter 提交：受控回写且不出现字面量 undefined", async () => {
    const model = ref<string | null>("2026-10-09");
    const Host = defineComponent({
      setup() {
        return () =>
          h(DatePicker, {
            modelValue: model.value,
            "onUpdate:modelValue": (value: string | null) => {
              model.value = value;
            },
          });
      },
    });
    const w = mount(Host, { attachTo: document.body });
    const input = w.find("input");
    await input.setValue("2026/10/20");
    await input.trigger("keydown", { key: "Enter" });
    await nextTick();
    await Promise.resolve();
    expect((input.element as HTMLInputElement).value).not.toBe("undefined");
    await vi.waitFor(() => expect(model.value).toBe("2026-10-20"));
    expect((input.element as HTMLInputElement).value).toBe("2026-10-20");
    w.unmount();
  });

  it("手动键入支持 - 分隔（input 捕获归一为 locale 分隔符 /）", async () => {
    const model = ref<string | null>("2026-10-09");
    const Host = defineComponent({
      setup() {
        return () =>
          h(DatePicker, {
            modelValue: model.value,
            "onUpdate:modelValue": (value: string | null) => {
              model.value = value;
            },
          });
      },
    });
    const w = mount(Host, { attachTo: document.body });
    const input = w.find("input");
    await input.setValue("2026-10-20");
    await input.trigger("keydown", { key: "Enter" });
    await vi.waitFor(() => expect(model.value).toBe("2026-10-20"));
    await vi.waitFor(() => expect((input.element as HTMLInputElement).value).toBe("2026-10-20"));
    w.unmount();
  });

  it("手动键入非法串被清洗且不产生脏值", async () => {
    const onUpdate = vi.fn();
    const w = mount(DatePicker, {
      props: { modelValue: "2026-10-09", "onUpdate:modelValue": onUpdate },
      attachTo: document.body,
    });
    const input = w.find("input");
    await input.setValue("abc");
    // zag INPUT.CHANGE 清洗后同步输入框回显选中值，不等待 blur
    await vi.waitFor(() => expect((input.element as HTMLInputElement).value).toBe("2026-10-09"));
    expect(onUpdate).not.toHaveBeenCalledWith("abc");
    w.unmount();
  });

  it("max 边界外格子不可选", async () => {
    const w = await openPicker({ modelValue: "2026-10-09", max: "2026-10-10" });
    const after = cell("2026-10-15");
    expect(
      after.hasAttribute("data-disabled") || after.getAttribute("aria-disabled") === "true",
    ).toBe(true);
    w.unmount();
  });

  it("ViewTrigger 点击切换月视图：12 个月格子、value 为月份数字", async () => {
    const w = await openPicker({ modelValue: "2026-10-09" });
    const viewTrigger = document.body.querySelector<HTMLElement>('[data-part="view-trigger"]');
    expect(viewTrigger, "视图切换按钮应存在").toBeTruthy();
    viewTrigger!.click();
    await vi.waitFor(() => {
      const cells = document.body.querySelectorAll(
        '[data-part="table-cell-trigger"][data-view="month"]',
      );
      if (cells.length !== 12) throw new Error("月视图格子未挂载");
    });
    const oct = document.body.querySelector<HTMLElement>(
      '[data-part="table-cell-trigger"][data-view="month"][data-value="10"]',
    );
    expect(oct, "10 月格子应存在（value 为月份数字）").toBeTruthy();
    w.unmount();
  });

  it("ViewTrigger 切月视图后 next 翻年（View 内 CalendarNav 修复锁）", async () => {
    const w = await openPicker({ modelValue: "2026-10-15" });
    // day → month：外置（day 视图）ViewTrigger 上钻（zag VIEW.TOGGLE→setNextView 用 context）
    document.body.querySelector<HTMLElement>('[data-part="view-trigger"]')!.click();
    await w.vm.$nextTick();
    // 注：Ark vue 的 View 容器只有 data-part="view"+hidden，无 data-view → 用 :not([hidden]) 定位可见 View
    const nextInMonth = document.body.querySelector<HTMLElement>(
      '[data-part="view"]:not([hidden]) [data-part="next-trigger"]',
    );
    expect(nextInMonth, "月视图内应有可见 next 钮").toBeTruthy();
    nextInMonth!.click();
    await w.vm.$nextTick();
    const focused = document.body.querySelector<HTMLElement>(
      '[data-part="view"]:not([hidden]) [data-part="table-cell-trigger"][data-focus]',
    );
    expect(focused?.getAttribute("aria-label"), "翻年后焦点月格应含 2027").toContain("2027");
    w.unmount();
  });

  it("ViewTrigger 经月视图上钻年视图后 next 翻年代（GOTO.NEXT=focusNextDecade 修复锁）", async () => {
    const w = await openPicker({ modelValue: "2026-10-15" });
    // day → month：外置（day 视图）ViewTrigger
    document.body.querySelector<HTMLElement>('[data-part="view-trigger"]')!.click();
    await w.vm.$nextTick();
    // month → year：month 视图内的 ViewTrigger（ zag setNextView 上钻）
    document.body
      .querySelector<HTMLElement>('[data-part="view"]:not([hidden]) [data-part="view-trigger"]')!
      .click();
    await w.vm.$nextTick();
    const nextInYear = document.body.querySelector<HTMLElement>(
      '[data-part="view"]:not([hidden]) [data-part="next-trigger"]',
    );
    expect(nextInYear, "年视图内应有可见 next 钮").toBeTruthy();
    nextInYear!.click();
    await w.vm.$nextTick();
    const y2030 = document.body.querySelector(
      '[data-part="view"]:not([hidden]) [data-part="table-cell-trigger"][data-value="2030"]',
    );
    expect(y2030, "翻年代后 2030 年格应出现").toBeTruthy();
    w.unmount();
  });

  it("弹层 Portal 化：Positioner 直挂 body 且祖先链无 group（表单 FormControl.group 隔离）", async () => {
    const w = await openPicker();
    const positioner = document.body.querySelector('[data-part="positioner"]');
    expect(positioner, "Positioner 应存在").toBeTruthy();
    expect(positioner!.parentElement, "Positioner 应直挂 body").toBe(document.body);
    // 语义锁：Positioner → body 之间不得有 group class 祖先
    let el = positioner!.parentElement;
    while (el && el !== document.body) {
      expect([...el.classList], `祖先 ${el.tagName} 不得含 group`).not.toContain("group");
      el = el.parentElement;
    }
    w.unmount();
  });

  function timeSelect(part: "time-hour" | "time-minute" | "time-second"): HTMLSelectElement {
    const el = document.body.querySelector<HTMLSelectElement>(`[data-part="${part}"]`);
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

  it("granularity=minute：时间面板回显、选择发出对应格式且不关闭弹层", async () => {
    const onUpdate = vi.fn();
    const onOpen = vi.fn();
    const w = await openPicker({
      modelValue: "2026-10-09T10:30",
      granularity: "minute",
      "onUpdate:modelValue": onUpdate,
      "onUpdate:open": onOpen,
    });
    expect(timeSelect("time-hour").value).toBe("10");
    expect(timeSelect("time-minute").value).toBe("30");
    expect(document.body.querySelector('[data-part="time-second"]')).toBeNull();
    await chooseTime("time-hour", "9");
    await vi.waitFor(() => expect(onUpdate).toHaveBeenLastCalledWith("2026-10-09T09:30"));
    expect(onOpen).not.toHaveBeenCalledWith(false);
    w.unmount();
  });

  it("granularity=second：完整时分秒选择与受控回显", async () => {
    const model = ref<string | null>("2026-10-09T10:30:45");
    const Host = defineComponent({
      setup() {
        return () =>
          h(DatePicker, {
            modelValue: model.value,
            granularity: "second",
            open: true,
            "onUpdate:modelValue": (value: string | null) => {
              model.value = value;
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
    expect(timeSelect("time-second").value).toBe("45");
    await chooseTime("time-second", "15");
    await vi.waitFor(() => expect(model.value).toBe("2026-10-09T10:30:15"));
    const input = w.find("input");
    await vi.waitFor(() =>
      expect((input.element as HTMLInputElement).value).toBe("2026-10-09T10:30:15"),
    );
    expect(document.body.querySelector('[data-part="content"]')?.getAttribute("data-state")).toBe(
      "open",
    );
    w.unmount();
  });

  it("时间粒度默认 closeOnSelect=false（选日期不关弹层），显式 true 仍关闭", async () => {
    const onOpen = vi.fn();
    const w = await openPicker({
      modelValue: "2026-10-09T10:30",
      granularity: "minute",
      "onUpdate:open": onOpen,
    });
    cell("2026-10-15").click();
    await nextTick();
    expect(onOpen).not.toHaveBeenCalledWith(false);
    w.unmount();

    const onOpenExplicit = vi.fn();
    const w2 = await openPicker({
      modelValue: "2026-10-09T10:30",
      granularity: "minute",
      closeOnSelect: true,
      "onUpdate:open": onOpenExplicit,
    });
    cell("2026-10-15").click();
    await vi.waitFor(() => expect(onOpenExplicit).toHaveBeenCalledWith(false));
    w2.unmount();
  });

  it("时间粒度点选日期保留已有时间并发出完整日期时间", async () => {
    const model = ref<string | null>("2026-10-09T10:30");
    const Host = defineComponent({
      setup() {
        return () =>
          h(DatePicker, {
            modelValue: model.value,
            granularity: "minute",
            open: true,
            "onUpdate:modelValue": (value: string | null) => {
              model.value = value;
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
    cell("2026-10-15").click();
    await nextTick();
    await vi.waitFor(() => expect(model.value).toBe("2026-10-15T10:30"));
    expect((w.find("input").element as HTMLInputElement).value).toBe("2026-10-15T10:30");
    w.unmount();
  });

  it("min/max 时间边界钳制：点选日期越时间下界钳到 min，时间列越上界钳到 max", async () => {
    const model = ref<string | null>("2026-10-10T08:00");
    const Host = defineComponent({
      setup() {
        return () =>
          h(DatePicker, {
            modelValue: model.value,
            granularity: "minute",
            min: "2026-10-09T10:00",
            max: "2026-10-10T18:00",
            open: true,
            "onUpdate:modelValue": (value: string | null) => {
              model.value = value;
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
    // 10-09 格子可选（Ark 只按日期约束），点击保留 08:00 后由 wrapper 钳制到 10:00
    cell("2026-10-09").click();
    await vi.waitFor(() => expect(model.value).toBe("2026-10-09T10:00"));
    w.unmount();

    const modelMax = ref<string | null>("2026-10-09T12:00");
    const HostMax = defineComponent({
      setup() {
        return () =>
          h(DatePicker, {
            modelValue: modelMax.value,
            granularity: "minute",
            min: "2026-10-09T10:00",
            max: "2026-10-09T18:00",
            open: true,
            "onUpdate:modelValue": (value: string | null) => {
              modelMax.value = value;
            },
          });
      },
    });
    const w2 = mount(HostMax, { attachTo: document.body });
    await vi.waitFor(() => {
      if (!document.body.querySelector('[data-scope="date-picker"] [role="grid"]')) {
        throw new Error("日历格子未挂载");
      }
    });
    await chooseTime("time-hour", "20");
    await vi.waitFor(() => expect(modelMax.value).toBe("2026-10-09T18:00"));
    w2.unmount();
  });

  it("外部 modelValue 越时间边界时按边界回显（进 machine 前钳制）", async () => {
    const w = mount(DatePicker, {
      props: {
        modelValue: "2026-10-09T08:00",
        granularity: "minute",
        min: "2026-10-09T10:00",
      },
      attachTo: document.body,
    });
    await vi.waitFor(() =>
      expect((w.find("input").element as HTMLInputElement).value).toBe("2026-10-09T10:00"),
    );
    w.unmount();
  });

  it("时间粒度手动键入日期部分保留已有时间（preserveTime）", async () => {
    const model = ref<string | null>("2026-10-09T10:30");
    const Host = defineComponent({
      setup() {
        return () =>
          h(DatePicker, {
            modelValue: model.value,
            granularity: "minute",
            "onUpdate:modelValue": (value: string | null) => {
              model.value = value;
            },
          });
      },
    });
    const w = mount(Host, { attachTo: document.body });
    const input = w.find("input");
    await input.setValue("2026/10/20");
    await input.trigger("keydown", { key: "Enter" });
    await vi.waitFor(() => expect(model.value).toBe("2026-10-20T10:30"));
    await vi.waitFor(() =>
      expect((input.element as HTMLInputElement).value).toBe("2026-10-20T10:30"),
    );
    w.unmount();
  });

  it("时间粒度空值时时间列禁用；day 粒度不渲染时间列", async () => {
    const empty = await openPicker({ granularity: "minute" });
    expect(timeSelect("time-hour").disabled).toBe(true);
    expect(timeSelect("time-minute").disabled).toBe(true);
    empty.unmount();

    const day = await openPicker();
    expect(document.body.querySelector('[data-part="time-columns"]')).toBeNull();
    day.unmount();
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
