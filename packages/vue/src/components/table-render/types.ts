import type { ColumnRender, ColumnRenders } from "./column-renders";
import type { FormRenderDefinition } from "../form-render";
import type { Row, Table as TanstackTable } from "@tanstack/vue-table";
import type { TableRenderFeatures } from "./constants";
import type { MaybeRefOrGetter, Ref, VNodeChild } from "vue";

/** 任意数据行（表格是弱类型数据容器，行结构由调用方的 T 决定） */
export interface DataRecord {
  [key: string]: any;
}

/** 表体行渲染单元：TanStack Row 引用 + 可见列值矩阵（TableRender → TableBodyRow） */
export interface TableBodyLine {
  /** TanStack Row：树形渲染读 depth / getCanExpand / getIsExpanded / toggleExpanded；TData 随引擎实例泛型 */
  row: Row<TableRenderFeatures, any>;
  key: string;
  /** 数据源下标（TanStack row.index；跨页连续、不受排序影响）；事件/自定义渲染第 2 参沿用此值 */
  index: number;
  /** 当前页内 0-based 显示位次（排序/展开后的可见顺序）；斑马纹、aria 与 serial 使用 */
  displayIndex: number;
  record: DataRecord;
  /** 行级可选过滤：selectable 谓词交由引擎 enableRowSelection 判定 */
  canSelect: boolean;
  /** 可见列的值矩阵（列显隐只裁剪列；状态不受影响） */
  cells: VNodeChild[];
}

/**
 * 列配置。
 *
 * 命名总纲：能力/性质用 `-able` 形容词（sortable/ellipsis），
 * 配置值用名词（title/align/width），无 `allow-*`。
 */
export interface TableColumnOptions<T extends DataRecord = DataRecord> {
  /** 列标识，同时作为默认取值字段 */
  key: string;
  title: string;
  /** 单元格水平对齐；未配置默认居中（表头/表体一致），显式 "left" 退出默认。
   * 树形首列例外：启用 tree 后恒左对齐（caret 定列 + 同层标签对齐），此字段对该列不生效。 */
  align?: "left" | "center" | "right";
  /** 列宽。数字（px）：布局硬约束 —— 参与表格 min-width 求和与 fixed 列 sticky 偏移推算；
   * 字符串（如 "10rem"）：仅渲染提示值，不参与求和与 sticky。 */
  width?: number | string;
  /** 自定义单元格渲染，取值链 render > formatter > record[key] */
  render?: (r: ColumnRenders<T>) => ColumnRender<T>;
  /** 纯数据格式化；render 存在时被忽略 */
  formatter?: (record: T) => string | number | Date | undefined;
  /** 超宽截断 + 原生 title 提示；"tooltip" 形态改用库内 Tooltip（不设原生 title） */
  ellipsis?: boolean | "tooltip";
  /** 是否可排序（能力开关） */
  sortable?: boolean;
  /** 初始排序方向；需 sortable: true，否则 DEV 警告并忽略 */
  defaultSort?: "asc" | "desc";
  /** 固定列：横向滚动时 sticky 在左/右；须同时提供数字 width，否则 DEV 警告并按普通列渲染 */
  fixed?: "left" | "right";
}

/**
 * 表头分组成员（多级表头）。
 *
 * 仅承载展示语义（title/align）；排序、宽度、固定等能力全部下沉到叶子列，
 * 分组不参与 sortable/fixed/width（配置时 DEV 警告并忽略）。
 */
export interface TableColumnGroupOptions<T extends DataRecord = DataRecord> {
  /** 分组标题（表头单元格文本） */
  title: string;
  /** 分组单元格水平对齐；未配置默认居中 */
  align?: "left" | "center" | "right";
  /** 子列节点（叶子列或更深分组），任意层级 */
  children: TableColumnNode<T>[];
}

/** 列节点：叶子列或分组（递归），defineTable/defineColumns 的入参元素类型 */
export type TableColumnNode<T extends DataRecord = DataRecord> =
  | TableColumnOptions<T>
  | TableColumnGroupOptions<T>;

export interface PageableOptions {
  /** 1-based 页码（对外 API 唯一口径） */
  pageIndex: number;
  pageSize: number;
  /**
   * 总记录数：
   * - 静态模式 = 引擎可见行数（树形默认含展开子行，随展开/收起变化）
   * - 服务端模式 = onLoad 回写的 total
   */
  total: number;
  /** 只读：状态投影不允许调用方直接改写每页条数选项 */
  pageSizeOpts: readonly number[];
}

/**
 * 分页只读投影：在 PageableOptions 基础上补充总页数。
 * 手工构造 definition 时可省略 pageCount，组件层按 total/pageSize 兜底。
 */
export interface TablePageProjection extends PageableOptions {
  /** 总页数（clamp 判据）；未提供时组件按 ceil(total/pageSize) 计算 */
  pageCount?: number;
}

export interface SortableOptions {
  key: string;
  direction: "asc" | "desc";
}

/** onLoad 入参：数据协议与 x-render 同构，request 生态由调用方自理 */
export interface TableLoadParams<T extends DataRecord = DataRecord> {
  /** 搜索表单值（来自 options.search 的表单当前值）；未配置 search 时为 {} */
  form: DataRecord;
  /**
   * 分页参数：page.total 为**上一次**的 total（不是本次即将取回的总数），
   * 可作请求参考；本次总数请经 update(data, total) 回写。
   */
  page: PageableOptions;
  /** 无排序或已取消排序时为 undefined */
  sort?: SortableOptions;
  /** 回写数据；total 缺省时保留旧值 */
  update: (data: T[], total?: number) => void;
}

/** defineTable 的声明式配置 */
export interface DefineTableOptions<T extends DataRecord = DataRecord> {
  /** 列节点树：叶子列或分组（多级表头），任意层级；扁平数组天然合法 */
  columns: TableColumnNode<T>[];
  /** 服务端模式数据源；与 data 二选一，onLoad 优先 */
  onLoad?: (params: TableLoadParams<T>) => void | Promise<unknown>;
  /**
   * 静态模式数据源（本地分页/排序）：数组、ref 或 getter。
   * ref/getter 自动跟随；普通数组为快照（原地修改后需 reload()，整体替换外部变量不会被感知）。
   */
  data?: MaybeRefOrGetter<T[] | undefined>;
  /** 是否在挂载后自动加载，默认 true；仅服务端模式生效 */
  autoLoad?: boolean;
  /** 受控加载态（与内部 load 状态取或）；静态模式异步取数时用于骨架占位 */
  loading?: MaybeRefOrGetter<boolean | undefined>;
  /** 外部错误态（与内部 onLoad 错误取并，内部优先）；静态模式可由业务注入 */
  error?: MaybeRefOrGetter<Error | undefined>;
  /**
   * 客户端分页数据引用变化时是否归位第 1 页，默认 true（仅静态模式生效）。
   * 关闭后：数据变化保持当前页，仅在页码越界时钳制到有效页。
   */
  autoResetPageIndex?: MaybeRefOrGetter<boolean | undefined>;
  /**
   * 每页条数 / 受控每页条数。约定：传入（非 undefined）即受控，缺省（undefined）时
   * 以默认 10 行运行；页码归位：pageIndex 未受控时内部归位第 1 页并经 update:page-index 通知，
   * 两个都受控时由父层自行联动。支持传 ref/getter（聚合式受控）
   */
  pageSize?: MaybeRefOrGetter<number | undefined>;
  pageSizeOpts?: number[];
  /**
   * 修改每页条数时是否归位第 1 页，默认 true。
   * false 时沿用 TanStack v9 语义：保持当前首行（按新容量重算页码）。
   */
  resetPageOnPageSizeChange?: MaybeRefOrGetter<boolean | undefined>;
  /** 行选择：radio 单选 / checkbox 多选；字符串为简写 */
  rowSelection?: "radio" | "checkbox" | TableSelectionOptions<T>;
  /** 行主键字段；rowSelection 启用且此值无效时禁用选择 */
  rowKey?: string;
  /**
   * 重复 rowKey 回调（所有环境生效）：当前数据窗口存在重复行主键时触发，
   * 与 DEV 告警共用同一查重结果；同签名只触发一次，rowKey 变化或重复消失后重置。
   * 回调抛错不会影响加载（DEV 下额外 console.error）。
   */
  onDuplicateRowKey?: OnDuplicateRowKey;
  /**
   * 搜索表单（defineForm 返回值）：仅服务端模式生效，每次 onLoad 的 form 参数
   * 携带 `search.form.state.values` 当前值。静态模式传入时 DEV 警告并忽略。
   * 泛型为 any：FormRenderDefinition 对 T 不变（FormRenderItem.key 字面量收窄），
   * DataRecord 版会拒收一切具体 defineForm<Q> 结果（对齐 FormRender.vue prop 约定）。
   */
  search?: FormRenderDefinition<any>;
  /** 虚拟滚动：开启后表体行在当前页行窗口内虚拟化（分页语义不变）；须同时配置 height，否则 DEV 警告并降级普通渲染 */
  virtual?: boolean;
  /** 虚拟滚动容器高度（数字 px 或 CSS 高度）；仅 virtual: true 时生效 */
  height?: number | string;
  /** 树形数据：子行展开/收起（展开按钮在首个业务列内；首列恒左对齐、caret 槽位固定）；
   * 配置无效时 DEV 警告并忽略 */
  tree?: TreeOptions;
  /**
   * 行拖拽排序（仅当前页内，把手列触发）：true 或对象配置。
   * 与 tree/virtual 互斥（DEV 警告并忽略）；列排序激活期间把手置灰；
   * 当前页存在缺 rowKey 字段的记录时禁用（DEV 警告一次）。
   * 静态模式引擎先行重排内部数据并经 drag-sort 通知（调用方应回写自身数据源）；
   * 服务端模式只发 drag-sort，由调用方持久化后 reload
   */
  draggable?: boolean | TableDraggableOptions<T>;
  /**
   * 受控页码（1-based）。约定：传入（非 undefined）即受控，缺省保持非受控；
   * 内部翻页经 update:page-index 通知，外部变更经受控 watch 同步（语义等值跳过，防回弹循环）
   */
  pageIndex?: MaybeRefOrGetter<number | undefined>;
  /** 受控排序。内部/外部变化均经 sort-change 通知；指向不可排序列时 DEV 警告并忽略 */
  sort?: MaybeRefOrGetter<SortableOptions | undefined>;
  /** 受控选中集（数组，与 update:selected-keys 载荷同构）。经 setSelection 写入（selectable 过滤、待定 key 继承） */
  selectedKeys?: MaybeRefOrGetter<Array<string | number> | undefined>;
  /**
   * 列显隐：默认可见列集（「重置」基准；未知 key 静默忽略；未传 = 全部可见）。
   * 列显隐不触发 onLoad、不重置 pageIndex/sort/selectedKeys
   */
  columnVisibility?: ColumnVisibilityOptions;
  /**
   * 受控可见列 key（columns 原序子集）。约定：传入（非 undefined）即受控；
   * 内部显隐经 update:visible-keys 通知；空数组钳制为首列可见（warn 一次）
   */
  visibleKeys?: MaybeRefOrGetter<string[] | undefined>;
  /**
   * 拆分式默认可见列集；与聚合式 columnVisibility.defaultVisibleKeys 同传时
   * DEV 警告 definition 优先
   */
  defaultVisibleKeys?: MaybeRefOrGetter<string[] | undefined>;
}

/** 行拖拽排序配置（draggable 对象形态；true 等价 {}） */
export interface TableDraggableOptions<T extends DataRecord = DataRecord> {
  /** 行级可拖过滤（对齐 selectable 范式）；返回 false 的行把手置灰 */
  draggable?: (record: T) => boolean;
  /** 把手列宽，默认 32（对齐 selection.width 范式） */
  width?: number;
}

/** drag-sort 事件载荷：from/to 为页内索引（0-based，与 rows 同口径）；rows = 当前页新行序 */
export interface TableDragSortPayload<T extends DataRecord = DataRecord> {
  from: number;
  to: number;
  record: T;
  rows: T[];
}

/** 重复 rowKey 回调载荷（不含行对象，避免把业务数据带出组件） */
export interface DuplicateRowKeyPayload {
  /** 当前 rowKey 字段名；未配置时为空串 */
  rowKey: string;
  /** 去重后的重复 id 样本（最多 20 个，保持首次发现序） */
  duplicates: string[];
  /** 当前数据窗口内重复 id 总数（去重后） */
  count: number;
}

/** 重复 rowKey 回调：所有环境生效，供生产监控/告警接入 */
export type OnDuplicateRowKey = (payload: DuplicateRowKeyPayload) => void;

/** 树形行主键策略 */
export type TreeRowKeyMode = "fallback" | "warn" | "strict";

/** 树形行主键校验错误（tree-disabled 事件载荷） */
export interface TreeRowKeyError {
  /** 失败原因：缺 key / 重复 key / rowKey 配置无效 */
  reason: "missing-row-key" | "duplicate-row-key" | "invalid-row-key";
  /** 当前数据窗口内缺 key 的行数 */
  missing: number;
  /** 当前数据窗口内重复的 id 列表（批内去重、首次发现序） */
  duplicates: string[];
  /** 可直接用于日志/提示的完整文案 */
  message: string;
}

/**
 * 树形数据配置（T 系列）。
 *
 * 首列恒左对齐（覆盖该列 align）：caret 固定 16px 槽位，叶子行等宽占位，
 * 保证同层级标签左边缘对齐；暂不提供居中/右对齐开关。
 */
export interface TreeOptions {
  /** 子行字段名，默认 "children" */
  childrenKey?: string;
  /** 默认全部展开，默认 false */
  defaultExpandAll?: boolean;
  /** 每层缩进 px，默认 16 */
  indentSize?: number;
  /**
   * 展开子行是否参与分页，默认 true（展开行与父行共享页码，可能跨页）。
   * false 时先分页再展开：子行始终跟随父行所在页，单页渲染行数可超过 pageSize；
   * total/pageCount 按顶层行计算。
   */
  paginateExpandedRows?: boolean;
  /**
   * 行主键策略，默认 "warn"：
   * - "fallback"：缺 rowKey 时使用索引/父路径兜底；
   * - "warn"：严格校验；DEV 报错并禁用树形，生产禁用树形；
   * - "strict"：严格校验；DEV 抛错，生产禁用树形。
   */
  rowKeyMode?: TreeRowKeyMode;
}

/** 列显隐配置 */
export interface ColumnVisibilityOptions {
  /** 默认可见列 key 列表（「重置」基准）；未知 key 静默忽略；未传 = 全部可见 */
  defaultVisibleKeys?: string[];
}

/** 行选择配置（S 系列） */
export interface TableSelectionOptions<T extends DataRecord = DataRecord> {
  type: "radio" | "checkbox";
  /** 选择列宽，默认 48 */
  width?: number;
  /** 行级可选过滤；false 的行选择控件置灰且被全选跳过 */
  selectable?: (record: T) => boolean;
  /** radio 再点已选中行是否取消，默认 true */
  cancelable?: boolean;
  /** 翻页/重载后是否保留选中，默认 true */
  reserveOnPageChange?: boolean;
}

/** useTableRender 的入参（data 已在 DefineTableOptions 支持 ref/getter，此别名保持语义区分） */
export type UseTableRenderOptions<T extends DataRecord = DataRecord> = DefineTableOptions<T>;

/** defineTable / useTableRender 的返回物：列配置 + 引擎实例 + 只读状态 + 实例动作 */
export interface TableRenderDefinition<T extends DataRecord = DataRecord> {
  columns: TableColumnOptions<T>[];
  /**
   * 原始列节点树（表头矩阵与列设置面板的树形结构来源）。
   * 可选：手工构造定义对象时缺省，组件侧回退为扁平的 `columns`（单级表头）。
   */
  columnTree?: TableColumnNode<T>[];
  /** TanStack 表格实例（逃逸舱口） */
  table: TanstackTable<TableRenderFeatures, T>;
  page: Readonly<TablePageProjection>;
  /**
   * 分页受控标识（聚合式按 options 字段是否传入判定）：
   * TableRender 据此在"非动作路径"（钳制/自动归位）也回写 update:page-index / update:page-size。
   * 拆分式由组件 props 判定，不读取此字段。
   */
  pageControlled?: { pageIndex: boolean; pageSize: boolean };
  sort: Readonly<{ value: SortableOptions | undefined }>;
  loading: Readonly<{ value: boolean }>;
  /** 重新加载；resetPage 为 true 时先回到第 1 页 */
  reload: (resetPage?: boolean) => void;
  /** 排序三态切换：无 → asc → desc → 取消 */
  toggleSort: (key: string) => void;
  setPageIndex: (pageIndex: number) => void;
  setPageSize: (pageSize: number) => void;
  /** 选中行快照（含跨页保留行；跨页行可能为过期数据） */
  selection: Readonly<{
    value: T[];
    /** rowSelection 配置有效（含 rowKey 就绪）时为 true */
    enabled: boolean;
    type: "radio" | "checkbox";
    width: number;
  }>;
  /** 选中主键集合；每次选中集变化替换为新 Set */
  selectedKeys: Readonly<Ref<Set<string | number>>>;
  /** 程序化设置选中集；不存在的 key 保留 */
  setSelection: (keys: Array<string | number>) => void;
  clearSelection: () => void;
  /** 行控件切换：checked 为 false 时移除（radio 受 cancelable 约束） */
  toggleRowSelected: (key: string, checked: boolean) => void;
  /** 搜索表单定义（options.search 校验后的回传，供 TableRender 渲染搜索区；被忽略时为 undefined） */
  search: FormRenderDefinition<any> | undefined;
  /** 内部装配口：definition 未配置 search 时由 TableRender 回填组件 prop（对齐 setRowKey） */
  setSearch: (search: FormRenderDefinition<any> | undefined) => void;
  /** 虚拟滚动配置透传（未配置为 undefined），供组件渲染层判定（definition 优先于 prop） */
  virtual: boolean | undefined;
  /** 虚拟滚动容器高度配置透传（仅 virtual: true 时被组件使用） */
  height: number | string | undefined;
  /** 树形配置（引擎校验后的回传，供组件读取 indentSize；无效配置被忽略时为 undefined） */
  tree: TreeOptions | undefined;
  /** 树形是否可用：rowKeyMode 非 fallback 且当前数据窗口行主键无效时为 false（手工 definition 可省略） */
  treeUsable?: Readonly<Ref<boolean>>;
  /** 最近一次树形行主键校验错误；恢复有效时 undefined（手工 definition 可省略） */
  treeError?: Readonly<Ref<TreeRowKeyError | undefined>>;
  /** 行拖拽配置（引擎校验后的回传；与 tree/virtual 冲突被忽略时为 undefined） */
  draggable: TableDraggableOptions<T> | undefined;
  /**
   * 页内重排（from/to 为页内 0-based 索引）：静态模式先行重排内部全量数据，
   * 服务端模式不改内部数据；返回 drag-sort 载荷（守卫不通过/无效索引时为 undefined）
   */
  reorderRows: (from: number, to: number) => TableDragSortPayload<T> | undefined;
  /** 错误投影：内部 onLoad 失败优先，其次 options.error（静态模式可注入） */
  error: Readonly<Ref<Error | undefined>>;
  /** 可见列 key（columns 原序子集）；受控/非受控统一投影 */
  visibleKeys: Readonly<Ref<readonly string[]>>;
  /** 列显隐动作：规范化（未知忽略、columns 原序、空钳制为首列）后更新 */
  setVisibleKeys: (keys: string[]) => void;
  /** 解析后的默认可见集（重置基准；未配置为 undefined = 全部可见） */
  defaultVisibleKeys: string[] | undefined;
  /** 聚合式列显隐配置回传（拆分式为 undefined） */
  columnVisibility: ColumnVisibilityOptions | undefined;
  /** 内部装配口：拆分式由 TableRender 在 setup 时回填 rowKey */
  setRowKey: (rowKey: string | undefined) => void;
}
