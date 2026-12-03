import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { scanRows, type ScanOptions } from "../src/components/table-render/row-index.ts";

interface BenchRow {
  id: number;
  name: string;
  children?: BenchRow[];
  [key: string]: unknown;
}

interface BenchResult {
  label: string;
  median: number;
  p95: number;
}

/**
 * 生成扁平行：id 唯一，避免查重分支干扰
 * @param count - 行数
 * @returns 扁平行数组
 */
function makeFlatRows(count: number): BenchRow[] {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `row-${index + 1}`,
  }));
}

/**
 * 生成三层树：roots × children × grandchildren，id 全局唯一
 * @param roots - 根节点数
 * @param children - 每个根的子节点数
 * @param grandchildren - 每个子节点的孙节点数
 * @returns 三层树数据
 */
function makeTree(roots: number, children: number, grandchildren: number): BenchRow[] {
  let nextId = 1;
  return Array.from({ length: roots }, () => {
    const root: BenchRow = { id: nextId++, name: `root-${nextId}` };
    root.children = Array.from({ length: children }, () => {
      const child: BenchRow = { id: nextId++, name: `child-${nextId}` };
      child.children = Array.from({ length: grandchildren }, () => ({
        id: nextId++,
        name: `leaf-${nextId}`,
      }));
      return child;
    });
    return root;
  });
}

/**
 * 生成最差重复集：每两个相邻行共享一个 id（50% 重复）
 * @param count - 行数
 * @returns 含重复 id 的行数组
 */
function makeDuplicateRows(count: number): BenchRow[] {
  return Array.from({ length: count }, (_, index) => ({
    id: Math.floor(index / 2) + 1,
    name: `dup-${index}`,
  }));
}

/**
 * 计算分位数（升序数组，0-1）
 * @param sorted - 升序样本
 * @param ratio - 分位比例
 * @returns 分位值
 */
function percentile(sorted: number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio));
  return sorted[index]!;
}

/**
 * 单场景基准：warmup 后取 median / p95
 * @param label - 场景名
 * @param rows - 待扫描数据
 * @param options - scanRows 开关
 * @param iterations - 计时轮数
 * @param warmup - 预热轮数
 * @returns 中位数与 p95
 */
function bench(
  label: string,
  rows: readonly BenchRow[],
  options: ScanOptions,
  iterations: number,
  warmup: number,
): BenchResult {
  for (let index = 0; index < warmup; index++) scanRows(rows, "id", "children", options);
  const samples: number[] = [];
  for (let index = 0; index < iterations; index++) {
    const start = performance.now();
    scanRows(rows, "id", "children", options);
    samples.push(performance.now() - start);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    label,
    median: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
  };
}

/**
 * 格式化毫秒，保留两位小数
 * @param value - 毫秒数
 * @returns 格式化文本
 */
function ms(value: number): string {
  return `${value.toFixed(2)}ms`;
}

/**
 * 打印一组结果
 * @param title - 分组标题
 * @param results - 基准结果
 * @returns 无返回值
 */
function printGroup(title: string, results: BenchResult[]): void {
  console.log(`\n${title}`);
  console.log("scenario".padEnd(16), "median".padStart(10), "p95".padStart(10));
  for (const result of results) {
    console.log(
      result.label.padEnd(16),
      ms(result.median).padStart(10),
      ms(result.p95).padStart(10),
    );
  }
}

const cpu = cpus()[0]?.model ?? "unknown";
console.log(`scanRows benchmark | node ${process.version} | ${cpu}`);

const flat5k = makeFlatRows(5_000);
const flat50k = makeFlatRows(50_000);
const flat100k = makeFlatRows(100_000);
const tree1m = makeTree(100, 100, 100);
const duplicate100k = makeDuplicateRows(100_000);

printGroup("flat 5k", [
  bench("none", flat5k, { withIndex: false, withDuplicates: false }, 7, 2),
  bench("index", flat5k, { withIndex: true, withDuplicates: false }, 7, 2),
  bench("duplicates", flat5k, { withIndex: false, withDuplicates: true }, 7, 2),
  bench("both", flat5k, { withIndex: true, withDuplicates: true }, 7, 2),
]);

printGroup("flat 50k", [
  bench("none", flat50k, { withIndex: false, withDuplicates: false }, 5, 1),
  bench("index", flat50k, { withIndex: true, withDuplicates: false }, 5, 1),
  bench("duplicates", flat50k, { withIndex: false, withDuplicates: true }, 5, 1),
  bench("both", flat50k, { withIndex: true, withDuplicates: true }, 5, 1),
]);

printGroup("flat 100k", [
  bench("none", flat100k, { withIndex: false, withDuplicates: false }, 5, 1),
  bench("index", flat100k, { withIndex: true, withDuplicates: false }, 5, 1),
  bench("duplicates", flat100k, { withIndex: false, withDuplicates: true }, 5, 1),
  bench("both", flat100k, { withIndex: true, withDuplicates: true }, 5, 1),
]);

printGroup("tree 1,010,100 nodes", [
  bench("none", tree1m, { withIndex: false, withDuplicates: false }, 3, 1),
  bench("index", tree1m, { withIndex: true, withDuplicates: false }, 3, 1),
  bench("duplicates", tree1m, { withIndex: false, withDuplicates: true }, 3, 1),
  bench("both", tree1m, { withIndex: true, withDuplicates: true }, 3, 1),
  bench("tree-strict", tree1m, { withIndex: true, withDuplicates: true, withMissing: true }, 3, 1),
]);

printGroup("worst duplicates 100k (50k pairs)", [
  bench("duplicates", duplicate100k, { withIndex: false, withDuplicates: true }, 3, 1),
  bench("both", duplicate100k, { withIndex: true, withDuplicates: true }, 3, 1),
]);
