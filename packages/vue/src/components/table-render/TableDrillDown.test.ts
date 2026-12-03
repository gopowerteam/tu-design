import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vite-plus/test";
import { TableDrillDown } from "./index";
import TableDrillLevel from "./TableDrillLevel.vue";
import type { TableDrillLevel as DrillLevel, TableDrillTableProps } from "./drill-down";
import type { TableLoadParams } from "./types";

interface Row {
  id: string;
  name: string;
}

type DrillLoad = (params: TableLoadParams<Row> & { parent: Row | undefined }) => void;
// any：容器 props 的 record/ctx 为 DataRecord 泛型（TanStack Row 泛型不变，具型函数不兼容），测试侧放宽
type ResolveFn = (
  record: any,
  ctx: { depth: number; record: any; path: any[] },
) => DrillLevel<Row> | undefined;

const ROOT_ROWS: Row[] = [
  { id: "r1", name: "Node A" },
  { id: "r2", name: "Node B" },
];
const CHILD_ROWS: Row[] = [{ id: "c1", name: "Leaf 1" }];

/** 构造层装配：onLoad 同步回写固定行集（autoLoad 首载即渲染） */
function makeLevel(title: string, rows: Row[], onLoadSpy?: DrillLoad): DrillLevel<Row> {
  const onLoad: DrillLoad =
    onLoadSpy ??
    ((params: TableLoadParams<Row> & { parent: Row | undefined }) => {
      params.update(rows, rows.length);
    });
  return { title, rowKey: "id", columns: [{ key: "name", title }], onLoad };
}

/** mount 容器；rootLoadSpy 便于断言根层不重复 load。服务端 load 为异步链路，flush 后行才渲染 */
async function mountDrill(
  options: {
    rootLoadSpy?: DrillLoad;
    resolveLevel?: ResolveFn;
    maxDepth?: number;
    striped?: boolean;
  } = {},
) {
  const rootLevel = makeLevel("根层", ROOT_ROWS, options.rootLoadSpy);
  const resolveLevel: ResolveFn =
    options.resolveLevel ??
    vi.fn((record: Row) => (record.id === "r1" ? makeLevel("子层", CHILD_ROWS) : undefined));
  const w = mount(TableDrillDown, {
    props: {
      root: rootLevel,
      resolveLevel,
      ...(options.maxDepth !== undefined ? { maxDepth: options.maxDepth } : {}),
      ...(options.striped !== undefined ? { striped: options.striped } : {}),
    },
  });
  await flushPromises();
  return { w, rootLevel, resolveLevel };
}

describe("TableDrillDown", () => {
  it("根层挂载：autoLoad 首载且 parent 为 undefined，行渲染", async () => {
    const rootLoadSpy = vi.fn((params: TableLoadParams<Row> & { parent: Row | undefined }) => {
      params.update(ROOT_ROWS, ROOT_ROWS.length);
    });
    const { w } = await mountDrill({ rootLoadSpy });
    expect(rootLoadSpy).toHaveBeenCalledTimes(1);
    expect(rootLoadSpy.mock.calls[0]![0].parent).toBeUndefined();
    expect(w.find('[data-row-key="r1"]').exists()).toBe(true);
  });

  it("row-click 命中 resolveLevel：push 新层、发 drill、导航栏出现、子层行渲染", async () => {
    const { w, resolveLevel } = await mountDrill();
    await w.find('[data-row-key="r1"]').trigger("click");
    await flushPromises();
    expect(w.emitted("drill")).toHaveLength(1);
    const [record, ctx] = w.emitted("drill")![0] as unknown as [
      Row,
      { depth: number; path: Row[] },
    ];
    expect(record.id).toBe("r1");
    expect(ctx.depth).toBe(1);
    expect(ctx.path.map((r) => r.id)).toEqual(["r1"]);
    // resolveLevel 收到的新层上下文
    expect(resolveLevel).toHaveBeenCalledWith(ROOT_ROWS[0], {
      depth: 1,
      record: ROOT_ROWS[0],
      path: [ROOT_ROWS[0]],
    });
    expect(w.find('[data-part="drill-back"]').exists()).toBe(true);
    expect(w.find("nav ol").text()).toContain("子层");
    expect(w.find('[data-row-key="c1"]').exists()).toBe(true);
  });

  it("子层 onLoad 的 parent 为触发行记录", async () => {
    const childLoadSpy = vi.fn((params: TableLoadParams<Row> & { parent: Row | undefined }) => {
      params.update(CHILD_ROWS, CHILD_ROWS.length);
    });
    const childLevel = makeLevel("子层", CHILD_ROWS, childLoadSpy);
    const { w } = await mountDrill({ resolveLevel: () => childLevel });
    await w.find('[data-row-key="r1"]').trigger("click");
    await flushPromises();
    expect(childLoadSpy).toHaveBeenCalledTimes(1);
    expect(childLoadSpy.mock.calls[0]![0].parent?.id).toBe("r1");
  });

  it("resolveLevel 返回 undefined：不 push、不发 drill、无导航栏", async () => {
    const { w } = await mountDrill({ resolveLevel: () => undefined });
    await w.find('[data-row-key="r1"]').trigger("click");
    await flushPromises();
    expect(w.emitted("drill")).toBeUndefined();
    expect(w.find('[data-part="drill-back"]').exists()).toBe(false);
  });

  it("maxDepth 超限：DEV 告警一次且不 push", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { w } = await mountDrill({
      maxDepth: 1,
      resolveLevel: () => makeLevel("子层", CHILD_ROWS),
    });
    await w.find('[data-row-key="r1"]').trigger("click");
    await flushPromises();
    expect(w.emitted("drill")).toBeUndefined();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0]![0])).toContain("最大深度");
    warnSpy.mockRestore();
  });

  it("面包屑跳层：栈收缩 + drill-back 载荷正确 + 保留层不重新 load", async () => {
    const rootLoadSpy = vi.fn((params: TableLoadParams<Row> & { parent: Row | undefined }) => {
      params.update(ROOT_ROWS, ROOT_ROWS.length);
    });
    const { w } = await mountDrill({ rootLoadSpy });
    await w.find('[data-row-key="r1"]').trigger("click");
    await flushPromises();
    expect(rootLoadSpy).toHaveBeenCalledTimes(1); // 根层 mount 首载
    await w.find("nav button").trigger("click"); // 面包屑根层项（value = "0"）
    expect(w.emitted("drill-back")).toHaveLength(1);
    const [ctx] = w.emitted("drill-back")![0] as unknown as [
      { depth: number; record: Row | undefined },
    ];
    expect(ctx.depth).toBe(0);
    expect(ctx.record).toBeUndefined();
    expect(w.find('[data-part="drill-back"]').exists()).toBe(false);
    // 保留层实例未重建：根层 onLoad 未再次调用（重建会经 autoLoad 二次首载）
    expect(rootLoadSpy).toHaveBeenCalledTimes(1);
    // 根层行 DOM 仍在（visibility:hidden 保留实例）
    expect(w.find('[data-row-key="r1"]').exists()).toBe(true);
  });

  it("返回按钮：popTo 上一级并发 drill-back", async () => {
    const { w } = await mountDrill();
    await w.find('[data-row-key="r1"]').trigger("click");
    await flushPromises();
    await w.find('[data-part="drill-back"]').trigger("click");
    expect(w.emitted("drill-back")).toHaveLength(1);
    expect(w.find('[data-part="drill-back"]').exists()).toBe(false);
  });

  it("展示层透传：striped 经 tableProps 下发给每层", async () => {
    const { w } = await mountDrill({ striped: true });
    const level = w.findComponent(TableDrillLevel);
    const tableProps = level.props("tableProps") as TableDrillTableProps;
    expect(tableProps.striped).toBe(true);
    expect(level.props("parentRecord")).toBeUndefined();
  });
});
