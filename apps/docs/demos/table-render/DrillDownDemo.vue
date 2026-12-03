<script setup lang="ts">
import type { DrillPathContext, TableDrillLevel } from "@tu-design/vue";
import { ref } from "vue";

interface Region {
  id: string;
  name: string;
  total: number;
}

interface Order {
  id: string;
  product: string;
  amount: number;
}

const REGIONS: Region[] = [
  { id: "east", name: "华东大区", total: 3 },
  { id: "north", name: "华北大区", total: 2 },
  { id: "south", name: "华南大区", total: 4 },
];

const ORDERS: Record<string, Order[]> = {
  east: [
    { id: "E-1001", product: "云服务器 ECS", amount: 3200 },
    { id: "E-1002", product: "对象存储 OSS", amount: 860 },
    { id: "E-1003", product: "内容分发 CDN", amount: 1240 },
  ],
  north: [
    { id: "N-2001", product: "云数据库 RDS", amount: 2100 },
    { id: "N-2002", product: "云服务器 ECS", amount: 1750 },
  ],
  south: [
    { id: "S-3001", product: "负载均衡 SLB", amount: 640 },
    { id: "S-3002", product: "对象存储 OSS", amount: 980 },
    { id: "S-3003", product: "云服务器 ECS", amount: 2600 },
    { id: "S-3004", product: "短信服务 SMS", amount: 320 },
  ],
};

/** 当前路径（drill / drill-back 事件驱动，业务可同步到路由或状态） */
const path = ref<string>("全部大区");

/** 根层装配：大区汇总（title 用字符串；根层无触发记录） */
const rootLevel: TableDrillLevel<Region> = {
  title: "全部大区",
  rowKey: "id",
  columns: [
    { key: "name", title: "大区" },
    { key: "total", title: "订单数", align: "right" },
  ],
  onLoad: (params) => {
    // 真实场景按 params.form / params.page 查询；此处静态回写
    params.update(REGIONS, REGIONS.length);
  },
};

/**
 * 行点击 → 解析下一层装配；返回 undefined = 该行不可下钻（如行内禁用态）
 * @param record - 被点击行记录（大区）
 * @param ctx - 下钻路径上下文（depth / record / path）
 * @returns 明细层装配
 */
function resolveLevel(
  record: Region,
  ctx: DrillPathContext<Region>,
): TableDrillLevel<Region> | undefined {
  void ctx;
  return {
    title: record.name,
    rowKey: "id",
    columns: [
      { key: "id", title: "订单号", width: 140 },
      { key: "product", title: "商品", ellipsis: true },
      { key: "amount", title: "金额", align: "right" },
    ],
    onLoad: (params) => {
      // parent 为触发本层的行记录：据此过滤该大区的订单
      const rows = ORDERS[params.parent!.id] ?? [];
      setTimeout(() => params.update(rows, rows.length), 300);
    },
  };
}

/**
 * 下钻事件：记录层级路径
 * @param record - 触发下钻的行记录
 */
function onDrill(record: Region) {
  path.value = `全部大区 / ${record.name}`;
}

/**
 * 返回事件：恢复上层路径显示
 * @param ctx - 返回后当前层的上下文
 */
function onDrillBack(ctx: DrillPathContext<Region>) {
  path.value = ctx.depth === 0 ? "全部大区" : `全部大区 / ${ctx.record!.name}`;
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <p class="text-sm text-muted-foreground">
      当前位置：<span class="text-foreground font-medium">{{ path }}</span>
      —— 点击行下钻，面包屑或 ← 返回按钮回退；返回后上一层分页 / 排序 / 选中状态原样保留。
    </p>
    <div class="h-80">
      <TTableDrillDown
        :root="rootLevel"
        :resolve-level="resolveLevel"
        fill-height
        striped
        @drill="onDrill"
        @drill-back="onDrillBack"
      />
    </div>
  </div>
</template>
