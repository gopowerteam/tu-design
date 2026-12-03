<script setup lang="ts">
import type { DataRecord, TableLoadParams } from "./types";
import { useTableRender } from "./useTableRender";
import TableRender from "./TableRender.vue";
import type { TableDrillLevel, TableDrillTableProps } from "./drill-down";

const props = defineProps<{
  /** 层装配描述（title 之外的 columns / rowKey / onLoad / pageSize）；setup 期定版 */
  level: TableDrillLevel<any>;
  /** 触发本层的行记录（根层 undefined）；注入本层 onLoad 的 parent 参数 */
  parentRecord: DataRecord | undefined;
  /** 容器透传的展示层 props（v-bind 到 TableRender） */
  tableProps: TableDrillTableProps;
}>();

const emit = defineEmits<{
  /** 行点击转发（容器接管为下钻判定） */
  "row-click": [record: DataRecord, index: number, event: MouseEvent];
}>();

// 拆分式装配：TanStack useVueTable 须在 setup 调用——每层一个引擎实例，
// 分页/排序/选中/加载态天然隔离，返回上层时实例未卸载即状态原样保留
const definition = useTableRender({
  columns: props.level.columns,
  rowKey: props.level.rowKey,
  onLoad: (params: TableLoadParams<any>) =>
    props.level.onLoad({ ...params, parent: props.parentRecord }),
  ...(props.level.pageSize !== undefined ? { pageSize: props.level.pageSize } : {}),
});

/**
 * 行点击转发（TableRender row-click → 容器下钻判定）
 * @param record - 行记录
 * @param index - 数据源下标
 * @param event - 原生点击事件
 */
function onRowClick(record: DataRecord, index: number, event: MouseEvent) {
  emit("row-click", record, index, event);
}
</script>

<template>
  <TableRender
    :definition="definition"
    :row-key="props.level.rowKey"
    v-bind="props.tableProps"
    @row-click="onRowClick"
  />
</template>
