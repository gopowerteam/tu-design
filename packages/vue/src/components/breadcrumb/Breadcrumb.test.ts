import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vite-plus/test";
import { Breadcrumb } from "./index";
import type { BreadcrumbItem } from "./types";

const ITEMS: BreadcrumbItem[] = [
  { label: "总部", value: "root" },
  { label: "华东", value: "east" },
  { label: "上海", disabled: true, value: "sh" },
  { label: "当前页" },
];

describe("Breadcrumb", () => {
  it("渲染 nav[aria-label] 与 ol，默认 label 为 Breadcrumb", () => {
    const w = mount(Breadcrumb, { props: { items: ITEMS } });
    expect(w.element.tagName).toBe("NAV");
    expect(w.attributes("aria-label")).toBe("Breadcrumb");
    expect(w.find("ol").exists()).toBe(true);
  });

  it("ariaLabel prop 覆盖默认值", () => {
    const w = mount(Breadcrumb, { props: { items: ITEMS, ariaLabel: "层级路径" } });
    expect(w.attributes("aria-label")).toBe("层级路径");
  });

  it("携带 value 的项渲染 button，点击发 select(value, item)", async () => {
    const w = mount(Breadcrumb, { props: { items: ITEMS } });
    const buttons = w.findAll("button");
    expect(buttons).toHaveLength(3);
    await buttons[0]!.trigger("click");
    expect(w.emitted("select")?.[0]).toEqual(["root", ITEMS[0]]);
  });

  it("disabled 项按钮置灰且不触发 select", async () => {
    const w = mount(Breadcrumb, { props: { items: ITEMS } });
    const buttons = w.findAll("button");
    expect(buttons[2]!.attributes("disabled")).toBeDefined();
    await buttons[2]!.trigger("click");
    expect(w.emitted("select")).toBeUndefined();
  });

  it("无 value 的项渲染 span[aria-current=page]", () => {
    const w = mount(Breadcrumb, { props: { items: ITEMS } });
    const current = w.find('[aria-current="page"]');
    expect(current.exists()).toBe(true);
    expect(current.text()).toBe("当前页");
    expect(current.element.tagName).toBe("SPAN");
  });

  it("分隔符 li[aria-hidden] 数量 = items.length - 1", () => {
    const w = mount(Breadcrumb, { props: { items: ITEMS } });
    const separators = w.findAll('li[aria-hidden="true"]');
    expect(separators).toHaveLength(ITEMS.length - 1);
  });

  it("class prop 经 cn 合并到 nav 根元素", () => {
    const w = mount(Breadcrumb, { props: { items: ITEMS, class: "px-4" } });
    expect(w.classes()).toContain("flex");
    expect(w.classes()).toContain("px-4");
  });
});
