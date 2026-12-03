import type { DataRecord, TableColumnNode, TableLoadParams } from "./types";

/** 下钻导航默认最大深度（含根层；防 resolveLevel 无限递归的保险丝） */
export const TABLE_DRILL_DEFAULT_MAX_DEPTH = 5;

/**
 * 下钻层装配描述：一层的列配置与数据供给（setup 期定版，不支持运行时切换）。
 * rowKey 必填——TableRender 拆分式为 required prop，且 setRowKey 在组件 setup 回填。
 */
export interface TableDrillLevel<T extends DataRecord = DataRecord> {
  /** 面包屑标题；函数形态收到触发本层的行记录（根层为 undefined，此时请用字符串） */
  title: string | ((record: T | undefined) => string);
  /** 本层列配置（每层独立，支持分组列节点） */
  columns: TableColumnNode<T>[];
  /** 行主键字段（必填，语义同拆分式 rowKey prop） */
  rowKey: string;
  /** 服务端逐层取数；params 额外携带 parent = 触发本层的行记录（根层 undefined） */
  onLoad: (params: TableLoadParams<T> & { parent: T | undefined }) => void | Promise<unknown>;
  /** 每页条数（语义同拆分式 pageSize prop；缺省走 TableRender 默认 10） */
  pageSize?: number;
}

/** 下钻路径上下文：resolveLevel 与 drill / drill-back 事件共享的定位信息 */
export interface DrillPathContext<T extends DataRecord = DataRecord> {
  /** 目标层深度：0 = 根层（ctx 描述的是 resolveLevel 即将创建的新层） */
  depth: number;
  /** 触发目标层的行记录（根层 undefined） */
  record: T | undefined;
  /** 根 → 目标层的触发记录路径（含 record 本身；根层为空数组） */
  path: T[];
}

/** 容器向每层 TableRender 透传的展示层 props（纯渲染层，与引擎装配无关） */
export interface TableDrillTableProps {
  /** 空态文案透传 */
  emptyText?: string;
  /** 外框透传 */
  bordered?: boolean;
  /** 底部边框透传 */
  bottomBordered?: boolean;
  /** 行分割线开关透传 */
  singleColumn?: boolean;
  /** 列分割线开关透传 */
  singleLine?: boolean;
  /** 斑马纹透传 */
  striped?: boolean;
  /** 内置搜索区开关透传 */
  showSearch?: boolean;
  /** 内置分页条开关透传 */
  showPagination?: boolean;
  /** 列设置入口开关透传 */
  columnSettings?: boolean;
  /** 填充模式透传 */
  fillHeight?: boolean;
  /** 虚拟滚动透传（须同时给 height） */
  virtual?: boolean;
  /** 虚拟滚动容器高度透传 */
  height?: number | string;
}
