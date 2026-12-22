<script setup lang="ts">
import { ref } from "vue";

// granularity="minute" → 有序 ["yyyy-MM-ddTHH:mm", "yyyy-MM-ddTHH:mm"] 元组，null 表示空
const range = ref<[string, string] | null>(["2026-10-09T09:00", "2026-10-10T18:30"]);
</script>

<template>
  <div class="space-y-2">
    <TDateRangePicker
      v-model="range"
      granularity="minute"
      placeholder="请选择日期时间范围"
      class="w-96"
    />
    <p class="text-sm text-muted-foreground">
      当前值：{{ range ? `${range[0]} ~ ${range[1]}` : "（空）" }}
    </p>
  </div>
</template>
