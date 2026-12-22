import type { ColumnDef, RowSelectionState } from "@tanstack/vue-table";
import { computed, onMounted, reactive, readonly, ref, shallowRef, toValue, watch } from "vue";
import type { Ref } from "vue";
import { flattenColumns } from "./columns";
import { useTable } from "@tanstack/vue-table";
import { TABLE_FEATURES, type TableRenderFeatures } from "./constants";
import type {
  DataRecord,
  DuplicateRowKeyPayload,
  SortableOptions,
  TableDraggableOptions,
  TableDragSortPayload,
  TablePageProjection,
  TableRenderDefinition,
  TableSelectionOptions,
  TreeOptions,
  TreeRowKeyError,
  TreeRowKeyMode,
  UseTableRenderOptions,
} from "./types";
import type { FormRenderDefinition } from "../form-render";
import { hasRowKeyValue, scanRows, toRowId, type ScanResult } from "./row-index";

const DEFAULT_PAGE_SIZE_OPTS = [10, 20, 50, 100];

const TREE_ROW_KEY_MODES: readonly TreeRowKeyMode[] = ["fallback", "warn", "strict"];

/**
 * 每页条数兜底：只接受正数（避免 0/负数/NaN 让分页窗口失真）
 * @param value - 待校验的每页条数
 * @returns 合法正数原样返回，否则 10
 */
function validPageSize(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.floor(value) : 10;
}

/**
 * DEV 兜底提示：生产构建静默，只留可读的降级行为
 * @param message - 提示文本
 */
function warn(message: string) {
  if (import.meta.env.DEV) console.warn(`[tu-design] <TableRender> ${message}`);
}

/**
 * 归一化 onLoad 失败值：非 Error 对象优先提取字符串 message，避免退化为 "[object Object]"；
 * 原始值保存在 cause 供消费方解析业务错误体。
 * @param err - onLoad 抛出或 reject 的任意值
 * @returns 归一化后的 Error
 */
function normalizeLoadError(err: unknown): Error {
  if (err instanceof Error) return err;

  let message: string | undefined;
  if (typeof err === "object" && err !== null) {
    const rawMessage = (err as { message?: unknown }).message;
    if (typeof rawMessage === "string" && rawMessage.length > 0) {
      message = rawMessage;
    } else {
      try {
        const serialized = JSON.stringify(err);
        if (serialized !== undefined) message = serialized;
      } catch {
        // 循环引用 / BigInt 等无法序列化对象回退 String()
      }
    }
  }
  if (message === undefined) message = String(err);
  return new Error(message, { cause: err });
}

/**
 * 静态首帧可见行数：defaultExpandAll 时递归统计全部节点，否则仅顶层行。
 * 仅用于首屏 total 占位，挂载后由引擎 getRowCount() 接管。
 * @param list - 当前数据窗口
 * @param childrenKey - 子行字段名
 * @param expandAll - 是否默认全展开
 * @returns 可见行数
 */
function initialRowCount<T extends DataRecord>(
  list: readonly T[],
  childrenKey: string,
  expandAll: boolean,
): number {
  if (!expandAll) return list.length;
  let count = 0;
  const visit = (rows: readonly T[]) => {
    for (const row of rows) {
      count += 1;
      const children = (row as DataRecord)[childrenKey];
      if (Array.isArray(children)) visit(children as readonly T[]);
    }
  };
  visit(list);
  return count;
}

/**
 * 表格数据内核：TanStack 无头引擎组装 + 1-based 对外投影 + 实例动作。
 *
 * 状态真相源是 TanStack 引擎（pageIndex 为 0-based），
 * `page`/`sort` 是对外的 1-based 只读投影，由 watch 同步。
 * @param options - 表格配置：列定义、数据源（静态 data 或服务端 onLoad）、分页排序、
 *   行选择、树形、列显隐、搜索表单等
 * @returns 表格渲染定义（含只读投影与实例动作），供 TableRender 组件消费
 */
export function useTableRender<T extends DataRecord>(
  options: UseTableRenderOptions<T>,
): TableRenderDefinition<T> {
  const columnTree = options.columns;
  const columns = flattenColumns(options.columns);
  // 传入 onLoad 即服务端模式：分页/排序交由数据源，引擎不做本地加工
  const serverMode = typeof options.onLoad === "function";

  if (columns.length === 0) warn("columns 为空，表格将没有表头。");
  if (serverMode && options.data !== undefined) {
    warn("onLoad 与 data 不能同时传入，已按 onLoad（服务端模式）处理。");
  }

  // ---- 受控模式（v-model） ------------------------------------------------
  // 约定：options 字段传入（非 undefined）即受控；受控值经 watch 同步进 TanStack，
  // 内部交互仍走既有动作路径（emit 由组件负责）。等值守卫防「父回写 → 同步 → 回弹」循环。
  const controlledPageIndex = () => toValue(options.pageIndex);
  const controlledPageSize = () => toValue(options.pageSize);
  const controlledSort = () => toValue(options.sort);
  const controlledSelectedKeys = () => toValue(options.selectedKeys);
  const controlledVisibleKeys = () => toValue(options.visibleKeys);

  // ---- 树形数据（T 系列） ------------------------------------------------------
  // 唯一解析点：无效配置 warn 并忽略；解析结果回传供组件读取 indentSize
  let tree: TreeOptions | undefined;
  if (options.tree !== undefined) {
    if (typeof options.tree !== "object" || options.tree === null) {
      warn("tree 必须是对象配置，已忽略。");
    } else if (
      options.tree.childrenKey !== undefined &&
      typeof options.tree.childrenKey !== "string"
    ) {
      warn("tree.childrenKey 必须是字符串，已忽略。");
    } else {
      tree = options.tree;
      if (tree.rowKeyMode !== undefined && !TREE_ROW_KEY_MODES.includes(tree.rowKeyMode)) {
        warn('tree.rowKeyMode 必须是 "fallback" | "warn" | "strict"，已回退 "warn"。');
        tree = { ...tree, rowKeyMode: "warn" };
      }
      if (
        tree.paginateExpandedRows !== undefined &&
        typeof tree.paginateExpandedRows !== "boolean"
      ) {
        warn("tree.paginateExpandedRows 必须是布尔值，已忽略。");
        tree = { ...tree, paginateExpandedRows: undefined };
      }
    }
  }
  const childrenKey = tree?.childrenKey ?? "children";
  const treeMode: TreeRowKeyMode = tree?.rowKeyMode ?? "warn";

  // ---- 搜索表单（FormRender 联动） -------------------------------------------
  // any：FormRenderDefinition 对 T 不变，DataRecord 版拒收具体 defineForm<Q> 结果（见 types.ts）
  let search: FormRenderDefinition<any> | undefined;

  /**
   * search 唯一装配入口：静态模式 / 缺 form·items 时 DEV 警告并忽略
   * @param next - 待装配的搜索表单定义，undefined 表示移除
   */
  function applySearch(next: FormRenderDefinition<any> | undefined) {
    if (next === undefined) {
      search = undefined;
      return;
    }
    if (!serverMode) {
      warn("search 仅服务端模式生效（未传 onLoad），已忽略。");
      search = undefined;
      return;
    }
    if (!next.form || !Array.isArray(next.items)) {
      warn("search 缺少 form 或 items，已忽略。");
      search = undefined;
      return;
    }
    search = next;
  }

  applySearch(options.search);

  /**
   * 拆分式/组件级装配口：definition 未配置 search 时由 TableRender 回填 prop（对齐 setRowKey）
   * @param next - 待回填的搜索表单定义
   */
  function setSearch(next: FormRenderDefinition<any> | undefined) {
    if (search || !next) return;
    applySearch(next);
  }

  const page = reactive({
    pageIndex: 1,
    pageSize: validPageSize(controlledPageSize()),
    total: 0,
    pageSizeOpts: options.pageSizeOpts ?? DEFAULT_PAGE_SIZE_OPTS,
  });
  /** 服务端：首次 update() 落值后置 true；静态模式恒 true（total 立即就绪） */
  const loadedOnce = ref(!serverMode);
  /** 总页数：纯派生（禁止缓存，规避 watcher 顺序/过期值） */
  const pageCount = computed(() => Math.max(1, Math.ceil(page.total / Math.max(1, page.pageSize))));
  /**
   * 分页只读投影：getter 读取 reactive page，模板/计算属性可追踪；
   * pageCount 纯派生，不参与写状态。
   */
  const pageProjection: Readonly<TablePageProjection> = {
    get pageIndex() {
      return page.pageIndex;
    },
    get pageSize() {
      return page.pageSize;
    },
    get total() {
      return page.total;
    },
    get pageSizeOpts() {
      return page.pageSizeOpts;
    },
    get pageCount() {
      return pageCount.value;
    },
  };
  /** 服务端把总页数交给引擎（未知时 -1），保证 getPageCount/逃逸舱口一致 */
  const enginePageCount = computed(() => (loadedOnce.value ? pageCount.value : -1));
  // defaultSort：静态模式进 TanStack 初始 sorting，服务端模式进首载 sort 参数
  const defaults = columns.filter((column) => column.defaultSort !== undefined);
  if (defaults.length > 1) {
    warn(`多列 defaultSort 仅首列 "${defaults[0].key}" 生效，其余已忽略。`);
  }
  if (defaults[0] && defaults[0].sortable !== true) {
    warn(`列 "${defaults[0].key}" 的 defaultSort 需要同时开启 sortable，已忽略。`);
  }
  const sorted = defaults.find((column) => column.sortable === true);

  // 初始值合并：受控初值优先于 defaultSort / pageSize 配置（避免 mount 后二次跳转与重复 load）
  const initialSort = controlledSort();
  const sort = ref<SortableOptions | undefined>(
    initialSort ?? (sorted ? { key: sorted.key, direction: sorted.defaultSort! } : undefined),
  );
  const internalLoading = ref(false);
  const internalError = ref<Error | undefined>(undefined);
  /** 加载态投影：内部 load 状态 ∪ options.loading（静态模式异步取数可注入） */
  const loading = computed(() => toValue(options.loading) === true || internalLoading.value);
  /** 错误投影：内部 onLoad 错误优先，其次 options.error */
  const error = computed(() => internalError.value ?? toValue(options.error));
  const rows = shallowRef<T[]>([]);

  // ---- 行拖拽排序（draggable） ------------------------------------------------
  // 唯一解析点：与 tree/virtual 互斥（warn 并忽略）；解析结果回传供组件渲染把手列。
  // 排序激活/rowKey 记录级缺失是动态守卫，由组件渲染层判定（把手置灰）。
  let draggableConfig: TableDraggableOptions<T> | undefined;
  if (options.draggable !== undefined && options.draggable !== false) {
    if (tree) {
      warn("draggable 与 tree 不能同时启用，已忽略 draggable。");
    } else if (options.virtual === true) {
      warn("draggable 与 virtual 不能同时启用，已忽略 draggable。");
    } else {
      const config = options.draggable === true ? {} : options.draggable;
      if (config.width !== undefined && typeof config.width !== "number") {
        warn("draggable.width 必须是数字，已按默认 32 处理。");
        delete config.width;
      }
      draggableConfig = config;
      if (sort.value !== undefined) {
        warn("draggable 与初始排序（defaultSort/受控 sort）同时配置，排序激活期间拖拽不可用。");
      }
    }
  }

  // ---- 行选择（S 系列） ------------------------------------------------------
  // 字符串简写 → 对象
  const rawSelection = options.rowSelection;
  const selectionConfig: TableSelectionOptions<T> | undefined =
    rawSelection === undefined
      ? undefined
      : typeof rawSelection === "string"
        ? { type: rawSelection }
        : rawSelection;
  // rowKey 由 defineTable 配置或 TableRender setup 时回填；就绪前选择不可用
  const rowKey = ref(options.rowKey);
  const selectionEnabled = computed(() => selectionConfig !== undefined && !!rowKey.value);
  const selectedKeys = ref(new Set<string | number>()) as Ref<Set<string | number>>;
  const selectionRows = shallowRef<T[]>([]);
  /** 当前数据窗口：行 id → 行对象（仅启用行选择时维护，缺 rowKey 记录不入索引） */
  let windowIndex = new Map<string, T>();
  /** 仅选中行：行 id → 行对象（投影重建时剪枝，跨页选中行由此驻留） */
  let selectedRows = new Map<string, T>();
  /** 已上报的重复集签名：同批重复 reload 不变则不刷屏 */
  let reportedDuplicateSignature: string | undefined;
  /** 缺 rowKey 字段的 DEV 告警只发一次 */
  let missingRowKeyWarned = false;
  /** 树形是否可用：warn/strict 模式下当前数据窗口主键无效时禁用 */
  const treeUsable = ref(true);
  /** 最近一次树形主键校验错误（供组件发 tree-disabled 事件） */
  const treeError = ref<TreeRowKeyError | undefined>(undefined);
  /** 树形错误签名：同批错误不重复打印（strict 仍每次抛错） */
  let treeErrorSignature: string | undefined;
  /** 单次扫描缓存：applyRows 先算，rows watcher 的 syncRowsState 直接复用 */
  let pendingScan:
    | { rows: readonly T[]; key: string | undefined; result: ScanResult<T> }
    | undefined;
  /** 受控选择状态：单一真相源，onRowSelectionChange 只通知不落盘（避免 setRowSelection 回环） */
  const rowSelectionState = ref<RowSelectionState>({});

  /**
   * 桩对象：行对象既不在当前窗口也未驻留时，仅携带 rowKey 字段的占位
   * @param key - 行 id
   * @returns 携带 rowKey 字段（无 rowKey 时为空对象）的占位行
   */
  function stubRow(key: string): T {
    const field = rowKey.value;
    return (field ? { [field]: key } : {}) as T;
  }

  /**
   * 重建对外选择投影：键集 = 受控 rowSelectionState 的 truthy 键
   *
   * 行解析优先级：当前窗口 → 已驻留选中行 → 桩对象。先解析写入新 Map 再整体替换
   * （禁止先清后读，否则跨页行退化为桩）；键集内容与现 selectedKeys 等值时复用旧 Set
   * 引用，仅刷新行投影——事件因此只在选中键集变化时发出。
   */
  function rebuildSelectionProjection() {
    const keys = Object.keys(rowSelectionState.value).filter((key) => rowSelectionState.value[key]);
    const nextRows = new Map<string, T>();
    for (const key of keys) {
      nextRows.set(key, windowIndex.get(key) ?? selectedRows.get(key) ?? stubRow(key));
    }
    selectedRows = nextRows;
    const current = selectedKeys.value;
    const sameKeys = nextRows.size === current.size && keys.every((key) => current.has(key));
    // 行投影始终刷新（数据窗口刷新后选中行对象随之更新）
    selectionRows.value = [...nextRows.values()];
    if (!sameKeys) selectedKeys.value = new Set(keys);
  }

  /**
   * 选中集写入的唯一入口：赋受控 state + 重建对外投影
   * @param next - TanStack 行选择状态（row id → 是否选中）
   */
  function applyRowSelection(next: RowSelectionState) {
    rowSelectionState.value = next;
    rebuildSelectionProjection();
  }

  /**
   * 当前扫描需求：选择索引 / 查重 / 树形缺失计数合并为一次 DFS
   * @param rowsToScan - 待扫描数据窗口
   * @param key - rowKey 字段名
   * @returns 扫描结果（各开关关闭时为空结果）
   */
  function scanForState(rowsToScan: readonly T[], key: string | undefined): ScanResult<T> {
    const withIndex = !!(selectionConfig && key);
    const withDuplicates =
      import.meta.env.DEV ||
      !!options.onDuplicateRowKey ||
      (tree !== undefined && treeMode !== "fallback");
    const withMissing = tree !== undefined && treeMode !== "fallback";
    return scanRows(rowsToScan, key, childrenKey, { withIndex, withDuplicates, withMissing });
  }

  /**
   * 重复 id 上报：DEV 告警与生产回调共用同一查重结果
   * @param duplicates - 当前数据窗口内的重复 id（批内去重、首次发现序）
   * @param warnDev - 是否在 DEV 打印 console.warn（树形严格模式由 tree-disabled 统一上报）
   */
  function reportDuplicates(duplicates: string[], warnDev = true) {
    if (duplicates.length === 0) {
      reportedDuplicateSignature = undefined;
      return;
    }
    const key = rowKey.value ?? "";
    const sample = duplicates.slice(0, 20);
    const signature = `${key}:${duplicates.length}:${JSON.stringify(sample)}`;
    if (signature === reportedDuplicateSignature) return;
    reportedDuplicateSignature = signature;
    if (warnDev && import.meta.env.DEV) {
      const preview = duplicates
        .slice(0, 3)
        .map((id) => `"${id}"`)
        .join("、");
      warn(
        `rowKey "${key}" 存在重复值（${duplicates.length} 条，例如 ${preview}），行标识与行选择以后出现的记录为准。`,
      );
    }
    const callback = options.onDuplicateRowKey;
    if (!callback) return;
    const payload: DuplicateRowKeyPayload = {
      rowKey: key,
      duplicates: sample,
      count: duplicates.length,
    };
    try {
      callback(payload);
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error("[tu-design] <TableRender> onDuplicateRowKey 回调执行失败：", error);
      }
    }
  }

  /**
   * 构造树形主键校验错误
   * @param key - 校验使用的 rowKey 字段名
   * @param reason - 失败原因
   * @param missing - 缺 key 行数
   * @param duplicates - 重复 id 列表
   * @returns 可供告警/事件消费的错误对象
   */
  function makeTreeRowKeyError(
    key: string | undefined,
    reason: TreeRowKeyError["reason"],
    missing: number,
    duplicates: string[],
  ): TreeRowKeyError {
    const field = key ? `"${key}"` : "（未配置）";
    const details: string[] = [];
    if (reason === "invalid-row-key") details.push(`rowKey ${field} 无效`);
    if (missing > 0) details.push(`${missing} 条记录缺少 rowKey ${field}`);
    if (duplicates.length > 0) {
      const sample = duplicates
        .slice(0, 3)
        .map((id) => `"${id}"`)
        .join("、");
      details.push(`rowKey ${field} 存在重复值（${duplicates.length} 条，例如 ${sample}）`);
    }
    return {
      reason,
      missing,
      duplicates: duplicates.slice(0, 20),
      message: `tree 已启用，但${details.join("；")}，树形已禁用（仅渲染顶层行）。`,
    };
  }

  /**
   * 树形主键校验失败处理：禁用树形；strict 在 DEV 抛错，warn 在 DEV 打印一次
   * @param error - 校验错误
   */
  function failTreeRowKey(error: TreeRowKeyError): void {
    treeUsable.value = false;
    treeError.value = error;
    if (!import.meta.env.DEV) return;
    if (treeMode === "strict") throw new Error(`[tu-design] <TableRender> ${error.message}`);
    const signature = `${error.reason}:${error.missing}:${error.duplicates.slice(0, 20).join(",")}`;
    if (signature === treeErrorSignature) return;
    treeErrorSignature = signature;
    console.error(`[tu-design] <TableRender> ${error.message}`);
  }

  /**
   * 数据入口校验树形主键：写 rows 前完成，避免先渲染兜底 id 再报错
   * @param nextRows - 即将写入的数据窗口
   * @param key - 候选 rowKey（setRowKey 可在赋值前校验）
   * @param allowPending - rowKey 尚未回填时是否允许跳过（聚合式构造期）
   * @param scan - 已计算的扫描结果（applyRows / setRowKey 复用，避免二次 DFS）
   */
  function validateTreeRowKeys(
    nextRows: readonly T[],
    key: string | undefined = rowKey.value,
    allowPending = true,
    scan?: ScanResult<T>,
  ): void {
    if (!tree || treeMode === "fallback") {
      treeUsable.value = true;
      treeError.value = undefined;
      treeErrorSignature = undefined;
      return;
    }
    if (!key) {
      if (allowPending) return;
      failTreeRowKey(makeTreeRowKeyError(key, "invalid-row-key", 0, []));
      return;
    }
    const { missing, duplicates } = scan ?? scanForState(nextRows, key);
    if (missing > 0 || duplicates.length > 0) {
      failTreeRowKey(
        makeTreeRowKeyError(
          key,
          missing > 0 ? "missing-row-key" : "duplicate-row-key",
          missing,
          duplicates,
        ),
      );
      return;
    }
    treeUsable.value = true;
    treeError.value = undefined;
    treeErrorSignature = undefined;
  }

  /**
   * 写入数据窗口：先计算一次扫描并校验树形主键，再落 rows
   * @param nextRows - 新的数据窗口
   */
  function applyRows(nextRows: T[]): void {
    pendingScan = undefined;
    const scan = scanForState(nextRows, rowKey.value);
    validateTreeRowKeys(nextRows, rowKey.value, true, scan);
    pendingScan = { rows: nextRows, key: rowKey.value, result: scan };
    rows.value = nextRows;
  }

  /**
   * 数据窗口扫描：消费 applyRows 的缓存，一次 DFS 同时服务索引/查重/缺失计数
   *
   * 索引仅在启用行选择且 rowKey 就绪时维护；查重按 DEV / 回调 / 树形严格模式启用。
   */
  function syncRowsState() {
    const key = rowKey.value;
    let scan: ScanResult<T>;
    if (pendingScan && pendingScan.rows === rows.value && pendingScan.key === key) {
      scan = pendingScan.result;
      pendingScan = undefined;
    } else {
      pendingScan = undefined;
      scan = scanForState(rows.value, key);
    }
    const withIndex = !!(selectionConfig && key);
    if (withIndex) {
      windowIndex = scan.index;
      if (selectedKeys.value.size > 0) rebuildSelectionProjection();
    }
    // 严格树形模式下重复值由树形校验统一上报，避免同批错误打印两次
    reportDuplicates(scan.duplicates, !tree || treeMode === "fallback");
  }

  /**
   * 行主键 → TanStack row id；rowKey 缺失时退化为索引（DEV 告警一次）
   * @param record - 行记录
   * @param index - 行索引（rowKey 缺失时的退化 id 来源）
   * @param parentId - 父行 id（树形子行兜底 id 的父路径）
   * @returns 稳定的行标识字符串
   */
  function rowIdOf(record: T, index: number, parentId?: string): string {
    const key = rowKey.value;
    const value = key ? record[key] : undefined;
    if (
      key &&
      !hasRowKeyValue(value) &&
      (!tree || treeMode === "fallback") &&
      !missingRowKeyWarned &&
      import.meta.env.DEV
    ) {
      missingRowKeyWarned = true;
      warn(`部分记录缺少 rowKey 字段 "${key}"，已退化为索引标识（树形子行按父路径区分）。`);
    }
    return toRowId(record, key, index, parentId);
  }

  // ---- 引擎组装 -------------------------------------------------------------
  // v9 适配器在构造时快照 options，data 变更要等 flush 才同步进引擎；
  // 因此先完成一次数据装载再构造（否则首屏行模型为空）
  syncData();

  // v9 受控选择：state 切片为 computed 投影，解析与落盘由 onRowSelectionChange 负责
  const selectionSlice = computed(() => ({ rowSelection: rowSelectionState.value }));

  // 显式泛型：features 槽位的 TData 缺省为 any，令 useTable 推断发散（VueTable→Table 不可赋值）
  const table = useTable<TableRenderFeatures, T>({
    features: TABLE_FEATURES,
    data: rows,
    getRowId: (originalRow, index, parent) => rowIdOf(originalRow, index, parent?.id),
    // 树形：子行走 childrenKey（空数组与缺字段都视为叶子）；展开模型接入后
    // getRowModel() 返回「父行 + 可见子行」的扁平序列，行带 depth/toggleExpanded
    getSubRows: (originalRow) => {
      // warn/strict 模式下主键无效时禁用树形：子行不进入 row model，
      // 避免兜底 id 相撞；fallback 模式保持原有子行渲染。
      if (tree && treeMode !== "fallback" && !treeUsable.value) return [];
      const children = (originalRow as DataRecord)[childrenKey];
      return Array.isArray(children) ? children : [];
    },
    columns: columns.map<ColumnDef<TableRenderFeatures, T>>((column) => ({
      accessorKey: column.key,
      header: column.title,
      enableSorting: column.sortable === true,
    })),
    initialState: {
      // 排序从投影初值构造（覆盖 defaultSort 与受控 sort 两种来源）
      sorting: sort.value ? [{ id: sort.value.key, desc: sort.value.direction === "desc" }] : [],
      // 初始 pageSize 须进 TanStack（此前只写对外投影，静态模式初始 pageSize≠10 不生效）；
      // 受控初值优先（组件层受控 getter 未传时返回 undefined，须防御性取数值配置）
      pagination: {
        pageIndex: Math.max(0, (controlledPageIndex() ?? 1) - 1),
        pageSize: validPageSize(controlledPageSize()),
      },
      // defaultExpandAll：true = 全部展开；否则全收起（TanStack expanded 空对象）
      expanded: tree?.defaultExpandAll === true && treeUsable.value ? true : {},
    },
    // 自动归位由库内接管（rows watcher），避免与 clamp 双写者竞态
    autoResetPageIndex: false,
    // 展开行是否参与分页（仅树形有意义；未配置时不要显式传 undefined，否则会覆盖特性默认 true）
    ...(tree?.paginateExpandedRows !== undefined
      ? { paginateExpandedRows: tree.paginateExpandedRows }
      : {}),
    // 服务端总页数交给引擎（-1 = 未知）；静态模式由引擎按 rowCount 派生
    pageCount: serverMode ? enginePageCount : undefined,
    manualPagination: serverMode,
    manualSorting: serverMode,
    state: selectionSlice,
    enableRowSelection: selectionConfig?.selectable
      ? (row) => selectionConfig.selectable!(row.original)
      : selectionConfig !== undefined,
    enableMultiRowSelection: selectionConfig?.type !== "radio",
    onRowSelectionChange: (updater) => {
      const prev = rowSelectionState.value;
      const next = typeof updater === "function" ? updater(prev) : updater;
      // radio 且 cancelable: false 时，解绑结果为空集则保持原状
      if (
        selectionConfig?.type === "radio" &&
        selectionConfig.cancelable === false &&
        !Object.keys(next).some((key) => next[key])
      ) {
        return;
      }
      applyRowSelection(next);
    },
  });

  // 构造期数据窗口扫描：受控 selectedKeys 的 immediate watch 在此之后注册，
  // 需先备好窗口索引，setSelection 才能解析到完整行对象
  syncRowsState();

  // 树形从禁用恢复时重置展开态，避免旧 id 的展开记录串到新数据
  watch(treeUsable, (usable) => {
    if (usable) table.resetExpanded();
  });

  watch(
    () => table.atoms.pagination.get(),
    (pagination) => {
      if (page.pageIndex === pagination.pageIndex + 1 && page.pageSize === pagination.pageSize)
        return;
      page.pageIndex = pagination.pageIndex + 1;
      page.pageSize = pagination.pageSize;
    },
    { immediate: true },
  );

  watch(
    () => table.atoms.sorting.get(),
    (sorting) => {
      const next: SortableOptions | undefined = sorting[0]
        ? { key: sorting[0].id, direction: sorting[0].desc ? "desc" : "asc" }
        : undefined;
      // 仅在语义发散时回写：toggleSort 已同步落值，等价对象回写会触发多余的重复加载
      if (sort.value?.key === next?.key && sort.value?.direction === next?.direction) return;
      sort.value = next;
    },
    { immediate: true },
  );

  // 静态数据源：ref/getter 会自动跟随；普通数组为快照（原地修改后 reload() 可重同步，
  // 整体替换外部变量不会被感知，请改用 ref/getter）。深改嵌套后调用 reload() 或替换顶层引用。
  // 首装已由上方 syncData() 完成；此处不带 immediate，避免构造后再写一次 rows
  // 触发 v9 适配器挂起同步、吞掉一次渲染更新（点击后 DOM 慢一拍的根源）
  function syncData() {
    const data = toValue(options.data);
    if (data !== undefined && !Array.isArray(data)) {
      warn("data 必须是数组，已按空表处理。");
    }
    // 复制出新引用：就地修改同一个普通数组时 shallowRef 不会触发，行模型会停留在旧快照
    const nextRows = Array.isArray(data) ? [...data] : [];
    applyRows(nextRows);
    if (!serverMode) {
      const expandAll =
        tree?.defaultExpandAll === true && tree.paginateExpandedRows !== false && treeUsable.value;
      page.total = initialRowCount(nextRows, childrenKey, expandAll);
    }
  }

  watch(() => toValue(options.data), syncData);

  /**
   * 越界钳制：仅 total 已知后执行（服务端首次 update 前允许任意受控页码）。
   * 以引擎当前页为准（而非投影），避免投影 watcher 尚未回写时基于旧页码二次钳制。
   */
  function clampPageIndex() {
    if (!loadedOnce.value) return;
    const current = table.atoms.pagination.get().pageIndex + 1;
    if (current > pageCount.value) setPageIndex(pageCount.value);
  }

  /**
   * 页码设置唯一入口：1-based → 引擎 0-based，并按当前 pageCount 即时收紧上限
   * @param pageIndex - 目标页码（1-based）
   */
  function setPageIndex(pageIndex: number) {
    const max = loadedOnce.value ? pageCount.value - 1 : Number.MAX_SAFE_INTEGER;
    table.setPageIndex(Math.min(Math.max(0, pageIndex - 1), max));
  }

  /**
   * 每页条数设置唯一入口：默认归位第 1 页；关闭开关时沿用 TanStack v9 保首行语义
   * @param pageSize - 目标每页条数
   */
  function setPageSize(pageSize: number) {
    table.setPageSize(pageSize);
    if (toValue(options.resetPageOnPageSizeChange) ?? true) table.setPageIndex(0);
  }

  // total/pageCount 落定后钳制（树形收起、pageSize 变化、服务端 total 缩水）
  watch([pageCount, loadedOnce], clampPageIndex);

  /** 排序应用的唯一管线：服务端模式归位第 1 页+ 投影落值 + TanStack setSorting。
   * 受控 sort 的外部同步与此共用（直接 setSorting 会漏服务端重载）
   * @param next - 目标排序（key + direction），undefined 表示取消排序
   */
  function applySort(next: SortableOptions | undefined) {
    // 服务端模式按新排序取数，必须先归位到首页
    if (serverMode && page.pageIndex !== 1) setPageIndex(1);
    // 同步落值：对外投影不能等 watcher（emit 需要立即读到新排序）
    sort.value = next;
    table.setSorting(next ? [{ id: next.key, desc: next.direction === "desc" }] : []);
  }

  /**
   * 排序三态：无 → asc → desc → 取消；非 sortable 列为空操作
   * @param key - 目标列 key
   */
  function toggleSort(key: string) {
    if (!columns.some((column) => column.key === key && column.sortable === true)) return;

    const current = sort.value;
    const direction =
      current?.key !== key ? "asc" : current.direction === "asc" ? "desc" : undefined;

    applySort(direction ? { key, direction } : undefined);
  }

  /**
   * 页内重排（drag-sort 唯一管线）：from/to 为页内 0-based 索引。
   * 静态模式按对象身份定位全量位置后 splice（页内索引 → 全量映射不依赖裸索引 arithmetic，
   * 行对象与 rows.value 同引用）；服务端模式 rows.value 即当前页数据，只算新序不落盘。
   * @param from - 源行页内索引
   * @param to - 目标行页内索引（拖拽落位行；源行移除后插入该原位）
   * @returns drag-sort 载荷；守卫不通过或索引无效时 undefined
   */
  function reorderRows(from: number, to: number): TableDragSortPayload<T> | undefined {
    if (!draggableConfig || sort.value !== undefined) return undefined;
    const pageRows = table.getRowModel().rows.map((row) => row.original);
    if (from === to || from < 0 || to < 0 || from >= pageRows.length || to >= pageRows.length) {
      return undefined;
    }
    const record = pageRows[from]!;
    const next = [...pageRows];
    next.splice(from, 1);
    next.splice(to, 0, record);
    if (!serverMode) {
      const all = [...rows.value];
      const target = pageRows[to]!;
      all.splice(all.indexOf(record), 1);
      const targetIndex = all.indexOf(target);
      // 下移插在目标之后、上移插在目标之前（与页内 splice 语义一致）
      all.splice(from < to ? targetIndex + 1 : targetIndex, 0, record);
      applyRows(all);
    }
    return { from, to, record, rows: next };
  }

  // 服务端模式：请求序号守卫，乱序返回的旧响应直接丢弃
  let requestId = 0;

  async function load() {
    const id = ++requestId;
    internalLoading.value = true;
    // 下一次 load 开始时清除上一次的错误（无论该 load 是否为当前请求）
    internalError.value = undefined;
    try {
      await options.onLoad?.({
        // 事件/取数时机读取是安全的（form.state 非响应式但同步）；浅拷贝避免调用方改写真值
        form: search ? { ...search.form.state.values } : {},
        page: {
          pageIndex: page.pageIndex,
          pageSize: page.pageSize,
          total: page.total,
          pageSizeOpts: page.pageSizeOpts,
        },
        sort: sort.value,
        update: (data, total) => {
          if (id !== requestId) return;
          applyRows(Array.isArray(data) ? data : []);
          // total 缺省时保留旧值；只有拿到 total 才视为总页数已知（可钳制）
          if (typeof total === "number") {
            page.total = total;
            loadedOnce.value = true;
          }
        },
      });
    } catch (err) {
      // 乱序旧请求的失败直接丢弃（同款竞态守卫）
      if (id === requestId) {
        const normalized = normalizeLoadError(err);
        internalError.value = normalized;
        console.error("[tu-design] <TableRender> onLoad 执行失败：", normalized);
      }
    } finally {
      if (id === requestId) internalLoading.value = false;
    }
  }

  // 服务端模式下分页/排序变化即重取数；同一 tick 内多次变更只触发一次
  watch(
    () => (serverMode ? [page.pageIndex, page.pageSize, sort.value] : null),
    () => {
      void load();
    },
  );

  // ---- 受控同步：外部变更 → TanStack -------------------------------------
  // 各 watch 均带语义等值守卫：内部先行（动作已生效）或父回写回弹时跳过，
  // 严禁死循环与重复 onLoad（load watch 绑定投影，投影等值守卫兜底）。
  // pageIndex 受控（1-based；最小归 1）
  watch(controlledPageIndex, (next) => {
    if (next === undefined || page.pageIndex === next) return;
    setPageIndex(next);
  });

  // pageSize 受控：同步容量；pageIndex 未受控且开关开启时归位第 1 页（两方都受控由父层联动）
  watch(controlledPageSize, (next) => {
    if (next === undefined || page.pageSize === next) return;
    table.setPageSize(validPageSize(next));
    if (
      (toValue(options.resetPageOnPageSizeChange) ?? true) &&
      controlledPageIndex() === undefined
    ) {
      table.setPageIndex(0);
    }
  });

  // sort 受控：经 applySort 管线（服务端归位 + 重载不漏）；不可排序列警告并忽略
  watch(controlledSort, (next) => {
    if (next === undefined && sort.value === undefined) return;
    if (
      next &&
      sort.value &&
      next.key === sort.value.key &&
      next.direction === sort.value.direction
    ) {
      return;
    }
    if (next && !columns.some((c) => c.key === next.key && c.sortable === true)) {
      warn(`sort 受控值指向不可排序列 "${next.key}"，已忽略。`);
      return;
    }
    applySort(next);
  });

  // selectedKeys 受控：经 setSelection 写入（selectable 过滤 / 待定 key 语义继承）
  watch(
    controlledSelectedKeys,
    (next) => {
      if (next === undefined) return;
      const current = selectedKeys.value;
      // 语义等值（内容而非引用）：内部勾选先行或父回写回弹时跳过，防 Set 重建触发的事件回环
      if (next.length === current.size && next.every((key) => current.has(key))) return;
      setSelection(next);
    },
    { immediate: true },
  );

  // ---- 列显隐（column visibility） -------------------------------------
  // 统一投影：受控初值 > defaultVisibleKeys（拆分式/聚合式） > 全部可见。
  // 列显隐只动本 ref——不触发 onLoad、不重置 pageIndex/sort/selectedKeys。
  let emptyVisibleWarned = false;

  /**
   * 规范化：未知 key 静默忽略、按 columns 原序、空数组钳制为首列（warn 一次）
   * @param keys - 目标可见列 key 列表（任意顺序，可含未知 key）
   * @returns 规范化后的可见列 key 列表（columns 原序）
   */
  function normalizeVisibleKeys(keys: readonly string[]): string[] {
    const known = columns.filter((column) => keys.includes(column.key)).map((column) => column.key);
    if (known.length > 0) return known;
    if (columns.length > 0) {
      if (!emptyVisibleWarned) {
        warn("可见列不能为空，已钳制为首列可见。");
        emptyVisibleWarned = true;
      }
      return [columns[0]!.key];
    }
    return [];
  }

  function sameVisibleKeys(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((key, index) => key === b[index]);
  }

  const parsedDefaultVisibleKeys = (() => {
    const raw = toValue(options.defaultVisibleKeys) ?? options.columnVisibility?.defaultVisibleKeys;
    return raw ? normalizeVisibleKeys(raw) : undefined;
  })();

  const visibleKeysInternal = ref<string[]>(
    controlledVisibleKeys()
      ? normalizeVisibleKeys(controlledVisibleKeys()!)
      : (parsedDefaultVisibleKeys ?? columns.map((column) => column.key)),
  );

  /**
   * 列显隐动作（面板交互/程序化）：规范化后更新统一投影
   * @param keys - 目标可见列 key 列表
   */
  function setVisibleKeys(keys: string[]) {
    visibleKeysInternal.value = normalizeVisibleKeys(keys);
  }

  // visibleKeys 受控：外部变更同步投影（规范化后语义等值跳过，防回弹）
  watch(controlledVisibleKeys, (next) => {
    if (next === undefined) return;
    const normalized = normalizeVisibleKeys(next);
    if (sameVisibleKeys(normalized, visibleKeysInternal.value)) return;
    visibleKeysInternal.value = normalized;
  });

  onMounted(() => {
    // 静态模式：挂载后（rowKey 已回填）才首次求值行模型，避免用 index-N 兜底 id 固化行身份
    if (!serverMode) {
      page.total = table.getRowCount();
      watch(
        () => table.getRowCount(),
        (count) => {
          page.total = count;
        },
      );
    }
    // 初始越界钳制：延迟到挂载后，确保 TableRender 的受控通知 watcher 已安装
    clampPageIndex();
    if (serverMode && (options.autoLoad ?? true)) void load();
    // rowKey 在 defineTable 阶段可能尚未就绪（聚合式由 TableRender 回填），挂载时终审
    if (selectionConfig && !rowKey.value) {
      warn("rowSelection 需要有效的 rowKey 字段，已禁用行选择。");
    }
    if (tree && treeMode !== "fallback" && !rowKey.value) {
      failTreeRowKey(makeTreeRowKeyError(rowKey.value, "invalid-row-key", 0, []));
    }
  });

  function reload(resetPage = false) {
    if (serverMode) {
      // 归位由分页 watch 触发重载；页码本就为首页时直接重载（避免双请求）
      if (resetPage && page.pageIndex !== 1) setPageIndex(1);
      else void load();
      return;
    }
    if (resetPage) setPageIndex(1);
    syncData();
  }

  // ---- 行选择动作与联动（S 系列） -------------------------------------------

  /**
   * 程序化设置选中集；既不在当前窗口也未驻留的 key 收窄为桩对象（不参与 selectable 过滤），
   * 当前窗口/已驻留行按 selectable 谓词过滤
   * @param keys - 目标选中行的 key 列表（整体替换现有选中集）
   */
  function setSelection(keys: Array<string | number>) {
    const next: RowSelectionState = {};
    for (const key of keys) {
      const id = String(key);
      const row = windowIndex.get(id) ?? selectedRows.get(id);
      // 已知行按 selectable 谓词过滤；待定 key（无行对象）无法判定的不拦
      if (row && selectionConfig?.selectable && !selectionConfig.selectable(row)) continue;
      next[id] = true;
    }
    applyRowSelection(next);
  }

  function clearSelection() {
    applyRowSelection({});
  }

  function toggleRowSelected(key: string, checked: boolean) {
    // radio 且 cancelable: false 时，交互解绑最后一个选中为空操作
    if (!checked && selectionConfig?.type === "radio" && selectionConfig.cancelable === false) {
      return;
    }
    if (!checked) {
      const { [key]: _removed, ...rest } = rowSelectionState.value;
      applyRowSelection(rest);
      return;
    }
    // radio：单选互斥；checkbox：累加
    const next: RowSelectionState =
      selectionConfig?.type === "radio"
        ? { [key]: true }
        : { ...rowSelectionState.value, [key]: true };
    applyRowSelection(next);
  }

  /**
   * 拆分式装配口：TableRender setup 时回传组件 rowKey
   * @param key - 行主键字段名
   */
  function setRowKey(key: string | undefined) {
    if (rowKey.value === key) return;
    // 先用候选 key 计算并校验：strict DEV 抛错时 rowKey 尚未落值，避免半更新
    const scan = scanForState(rows.value, key);
    validateTreeRowKeys(rows.value, key, false, scan);
    rowKey.value = key;
    // 幂等重置：重复告警按新 rowKey 重新计签，两个行 Map 作废后按新口径重建
    reportedDuplicateSignature = undefined;
    windowIndex = new Map();
    selectedRows = new Map();
    pendingScan = { rows: rows.value, key, result: scan };
    syncRowsState();
  }

  /** 数据窗口变化且配置 reserveOnPageChange: false 时清空选中（双清空幂等） */
  function maybeClearSelection() {
    if (selectionConfig && selectionConfig.reserveOnPageChange === false) clearSelection();
  }

  // 数据窗口变化（翻页或数据替换）：先重扫窗口/查重，再按配置清空选中
  watch(rows, () => {
    syncRowsState();
    maybeClearSelection();
    // 客户端分页：数据引用变化默认归位第 1 页（库内接管，替代 TanStack autoResetPageIndex）。
    // 关闭开关时保持当前页，越界由 pageCount watcher 钳制。
    if (!serverMode && (toValue(options.autoResetPageIndex) ?? true)) setPageIndex(1);
  });
  // 服务端翻页：新数据到达前先按页码清空（与上方 rows 清空幂等）
  watch(() => page.pageIndex, maybeClearSelection);

  return {
    columns,
    columnTree,
    table,
    page: pageProjection,
    pageControlled: {
      pageIndex: options.pageIndex !== undefined,
      pageSize: options.pageSize !== undefined,
    },
    sort: readonly(sort),
    loading: readonly(loading),
    error: readonly(error),
    reload,
    toggleSort,
    setPageIndex,
    setPageSize,
    selection: {
      get value(): T[] {
        return selectionRows.value;
      },
      get enabled(): boolean {
        return selectionEnabled.value;
      },
      get type(): "radio" | "checkbox" {
        return selectionConfig?.type ?? "checkbox";
      },
      get width(): number {
        return selectionConfig?.width ?? 48;
      },
    },
    selectedKeys: selectedKeys as Readonly<Ref<Set<string | number>>>,
    setSelection,
    clearSelection,
    toggleRowSelected,
    // getter 而非快照：setSearch 由 TableRender 在 setup 回填，读取须反映最新值
    get search() {
      return search;
    },
    setSearch,
    // 纯配置透传（渲染层消费；不支持运行时切换）
    virtual: options.virtual,
    height: options.height,
    tree,
    treeUsable: readonly(treeUsable),
    treeError,
    draggable: draggableConfig,
    reorderRows,
    // 列显隐：统一投影 + 动作 + 重置基准
    visibleKeys: readonly(visibleKeysInternal),
    setVisibleKeys,
    defaultVisibleKeys: parsedDefaultVisibleKeys,
    columnVisibility: options.columnVisibility,
    setRowKey,
  };
}
