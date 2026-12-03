<script setup lang="ts">
import { computed, ref } from "vue";
import { defineTable } from "@tu-design/vue";

interface Order {
  id: number;
  customer: string;
  amount: number;
  status: "paid" | "pending" | "closed";
}

const ALL: Order[] = Array.from({ length: 137 }, (_, i) => ({
  id: 1000 + i,
  customer: `客户${i + 1}`,
  amount: 100 + ((i * 37) % 900),
  status: (["paid", "pending", "closed"] as const)[i % 3]!,
}));

const keyword = ref("");

/**
 * 模拟服务端：延迟返回 + 按关键词/分页切片，切片结果深拷贝为全新对象
 * （贴近真实服务端语义：每次 reload 返回的都是新引用，而非缓存行对象）
 * @param params - 查询参数：page 分页信息、update 回传切片结果与总数的回调
 */
function query(params: {
  page: { pageIndex: number; pageSize: number };
  update: (data: Order[], total?: number) => void;
}) {
  const { page, update } = params;
  const term = keyword.value.trim();

  const rows = term
    ? ALL.filter((row) => row.customer.includes(term) || String(row.id).includes(term))
    : ALL;

  const start = (page.pageIndex - 1) * page.pageSize;
  setTimeout(() => {
    update(
      rows.slice(start, start + page.pageSize).map((row) => ({ ...row })),
      rows.length,
    );
  }, 400);
}

const table = defineTable<Order>({
  columns: [
    { key: "id", title: "订单号", width: 120 },
    { key: "customer", title: "客户", ellipsis: true },
    {
      key: "amount",
      title: "金额",
      align: "right",
      formatter: (row) => `¥${row.amount.toFixed(2)}`,
    },
    { key: "status", title: "状态" },
  ],
  rowSelection: "checkbox",
  onLoad: query,
});

const selected = computed(() => [...table.selectedKeys.value]);

function search() {
  keyword.value = keyword.value.trim();
  table.reload(true); // 归位到第 1 页并重新取数
}
</script>

<template>
  <div class="w-full space-y-3">
    <div class="flex items-center gap-2">
      <TInput
        :model-value="keyword"
        class="w-56"
        placeholder="客户 / 订单号（模糊匹配）"
        @update:model-value="keyword = $event"
        @keyup.enter="search"
      />
      <TButton @click="search">查询</TButton>
      <TButton variant="outline" @click="table.reload()">重新加载当前页</TButton>
      <TButton variant="ghost" @click="((keyword = ''), table.reload(true))"> 重置 </TButton>
    </div>

    <TTableRender :definition="table" row-key="id" empty-text="没有匹配的订单" />

    <p class="text-muted-foreground text-xs">
      服务端模式 + 行选择：每次 reload 返回的行都是<b>全新对象</b>，选中按
      <code>rowKey</code> 键集跟随恢复（默认 <code>reserveOnPageChange: true</code>）。
      当前已选 {{ selected.length }} 单<template v-if="selected.length">
        ：<code>{{ selected.join("、") }}</code></template
      >；键集不变时 <code>selection-change</code> 不重发。
    </p>
  </div>
</template>
