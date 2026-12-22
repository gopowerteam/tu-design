<script setup lang="ts">
import { ref } from "vue";

// granularity="minute" → yyyy-MM-ddTHH:mm；granularity="second" → yyyy-MM-ddTHH:mm:ss
const minute = ref<string | null>("2026-10-09T10:30");
const second = ref<string | null>("2026-10-09T10:30:45");
</script>

<template>
  <div class="space-y-4">
    <div class="space-y-2">
      <p class="text-sm font-medium">分钟粒度（granularity="minute"）</p>
      <TDatePicker v-model="minute" granularity="minute" class="w-80" />
      <p class="text-sm text-muted-foreground">当前值：{{ minute ?? "（空）" }}</p>
    </div>
    <div class="space-y-2">
      <p class="text-sm font-medium">秒粒度（granularity="second"）</p>
      <TDatePicker v-model="second" granularity="second" class="w-80" />
      <p class="text-sm text-muted-foreground">当前值：{{ second ?? "（空）" }}</p>
    </div>
  </div>
</template>
