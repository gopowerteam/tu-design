<template>
  <div class="flex w-full max-w-md flex-col gap-4">
    <p class="text-sm text-muted-foreground">
      携带 <code>value</code> 的项渲染为按钮，点击触发 <code>select</code> 事件；当前选中：
      <span class="text-foreground font-medium">{{ current ?? "（点击面包屑切换）" }}</span>
    </p>
    <TBreadcrumb
      :items="[
        { label: '全部订单', value: 'all' },
        { label: '待发货', value: 'pending' },
        { label: '订单详情' },
      ]"
      @select="onSelect"
    />
    <TBreadcrumb
      :items="[{ label: '置灰项', value: 'locked', disabled: true }, { label: '详情' }]"
    />
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";

const current = ref<string>();

/**
 * select 事件处理：记录点击项的 value
 * @param value - 被点击项的 value
 */
function onSelect(value: string) {
  current.value = value;
}
</script>
