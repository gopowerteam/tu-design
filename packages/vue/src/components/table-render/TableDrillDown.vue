<script setup lang="ts">
import { computed, ref } from "vue";
import { cn } from "@/lib/utils";
import { Breadcrumb, type BreadcrumbItem } from "@/components/breadcrumb";
import ChevronIcon from "../icon-shared/ChevronIcon.vue";
import TableDrillLevel from "./TableDrillLevel.vue";
import { TABLE_DRILL_DEFAULT_MAX_DEPTH } from "./drill-down";
import type {
  DrillPathContext,
  TableDrillLevel as DrillLevelSpec,
  TableDrillTableProps,
} from "./drill-down";
import type { DataRecord } from "./types";

// boolean 透传 props 全部显式默认 undefined：禁用 Vue Boolean casting，
// 未传的开关必须以 undefined 透传给 TableRender（casting 会把 showSearch 等默认开的东西误关）
const props = withDefaults(
  defineProps<{
    /** 根层装配（depth 0） */
    root: DrillLevelSpec<any>;
    /** 行点击时解析下一层装配；返回 undefined = 该行不可下钻（不 push、不发事件） */
    resolveLevel: (
      record: DataRecord,
      ctx: DrillPathContext<DataRecord>,
    ) => DrillLevelSpec<any> | undefined;
    /** 最大深度（含根层）保险丝；超出时拒绝下钻并 DEV 告警一次 */
    maxDepth?: number;
    class?: string;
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
    /** 填充模式透传（父链需有确定高度；或经页面布局 provide 自动填充） */
    fillHeight?: boolean;
    /** 虚拟滚动透传（须同时给 height） */
    virtual?: boolean;
    /** 虚拟滚动容器高度透传 */
    height?: number | string;
  }>(),
  {
    maxDepth: TABLE_DRILL_DEFAULT_MAX_DEPTH,
    emptyText: undefined,
    bordered: undefined,
    bottomBordered: undefined,
    singleColumn: undefined,
    singleLine: undefined,
    striped: undefined,
    showSearch: undefined,
    showPagination: undefined,
    columnSettings: undefined,
    fillHeight: undefined,
    virtual: undefined,
    height: undefined,
  },
);

const emit = defineEmits<{
  /** 进入下一层（resolveLevel 命中后触发） */
  drill: [record: DataRecord, ctx: DrillPathContext<DataRecord>];
  /** 返回某层（面包屑跳层 / 返回按钮）；ctx 为返回后当前层的上下文 */
  "drill-back": [ctx: DrillPathContext<DataRecord>];
}>();

/** 栈元素：装配 + 触发记录 + 路径；自增 id 作渲染 key，弹栈后 Vue 不复用实例（setup 不重跑） */
interface DrillEntry {
  id: number;
  level: DrillLevelSpec<any>;
  /** 触发本层的行记录（根层 undefined） */
  record: DataRecord | undefined;
  /** 根 → 本层的触发记录路径（含 record 本身） */
  path: DataRecord[];
}

let nextEntryId = 1;
const entries = ref<DrillEntry[]>([
  { id: nextEntryId++, level: props.root, record: undefined, path: [] },
]);
const current = computed(() => entries.value[entries.value.length - 1]!);
const maxDepth = () => Math.max(1, Math.trunc(props.maxDepth));

/** 超深 DEV 告警只发一次 */
let depthWarned = false;

/**
 * 进入下一层：resolveLevel 命中则 push（新层 mount 后经 autoLoad 自动首载）
 * @param record - 被点击行记录
 */
function drill(record: DataRecord) {
  const depth = entries.value.length;
  if (depth >= maxDepth()) {
    if (import.meta.env.DEV && !depthWarned) {
      depthWarned = true;
      console.warn(
        `[tu-design] <TableDrillDown> 已达最大深度 ${maxDepth()}，本次下钻被拒绝；如需更深层级请调大 maxDepth。`,
      );
    }
    return;
  }
  const top = current.value!;
  const path = [...top.path, record];
  const level = props.resolveLevel(record, { depth, record, path });
  if (!level) return;
  entries.value.push({ id: nextEntryId++, level, record, path });
  emit("drill", record, { depth, record, path });
}

/**
 * 跳层 / 返回：裁剪目标层之后的栈（被裁层实例随数组卸载，保留层状态原样）
 * @param targetIndex - 目标层下标（0-based）
 */
function popTo(targetIndex: number) {
  if (targetIndex < 0 || targetIndex >= entries.value.length - 1) return;
  entries.value.splice(targetIndex + 1);
  const target = current.value!;
  emit("drill-back", { depth: targetIndex, record: target.record, path: target.path });
}

/**
 * 面包屑标题解析：函数形态以触发记录求值，字符串形态原样
 * @param entry - 栈元素
 * @returns 该层的标题文本
 */
function levelTitle(entry: DrillEntry): string {
  const title = entry.level.title;
  return typeof title === "function" ? title(entry.record) : title;
}

/** 导航栏 items：顶层（末位）无 value = 当前页，其余项 value 为层下标字符串 */
const breadcrumbItems = computed<BreadcrumbItem[]>(() =>
  entries.value.map((entry, index) => ({
    label: levelTitle(entry),
    ...(index < entries.value.length - 1 ? { value: String(index) } : {}),
  })),
);

/**
 * 面包屑跳层（value = 目标层下标字符串）
 * @param value - 目标层下标字符串
 */
function onBreadcrumbSelect(value: string) {
  popTo(Number(value));
}

/** 展示层 props 收集：v-bind 到每层 TableRender（未传字段保持 undefined 透传） */
const tableProps = computed<TableDrillTableProps>(() => ({
  emptyText: props.emptyText,
  bordered: props.bordered,
  bottomBordered: props.bottomBordered,
  singleColumn: props.singleColumn,
  singleLine: props.singleLine,
  striped: props.striped,
  showSearch: props.showSearch,
  showPagination: props.showPagination,
  columnSettings: props.columnSettings,
  fillHeight: props.fillHeight,
  virtual: props.virtual,
  height: props.height,
}));
</script>

<template>
  <div :class="cn('flex min-h-0 flex-col', props.class)">
    <!-- 导航栏：根层不渲染 -->
    <div
      v-if="entries.length > 1"
      class="bg-background flex shrink-0 items-center gap-1 border-b border-border px-2 py-1.5"
    >
      <button
        type="button"
        data-part="drill-back"
        class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm"
        aria-label="返回上一级"
        @click="popTo(entries.length - 2)"
      >
        <ChevronIcon class="size-4 rotate-180" />
      </button>
      <Breadcrumb :items="breadcrumbItems" class="min-w-0" @select="onBreadcrumbSelect" />
    </div>
    <!-- 层叠放区：当前层走正常流撑开容器；非顶层 absolute + visibility:hidden —— 不占流、
         不参与绘制，但组件实例与滚动状态保留（返回时免费恢复分页/排序/选中/滚动位置） -->
    <div class="relative min-h-0 flex-1">
      <div
        v-for="entry in entries"
        :key="entry.id"
        class="flex h-full min-h-0 flex-col"
        :class="entry === current ? 'relative' : 'absolute inset-0'"
        :style="entry === current ? undefined : { visibility: 'hidden' }"
      >
        <TableDrillLevel
          :level="entry.level"
          :parent-record="entry.record"
          :table-props="tableProps"
          @row-click="(record: DataRecord) => drill(record)"
        />
      </div>
    </div>
  </div>
</template>
