<script setup lang="ts">
import type { DateValue } from "@internationalized/date";
import type { PropType } from "vue";
import { computed } from "vue";
import { readTimeParts, type TimeParts } from "./shared";

/** 时间列选择器：原生 select 时分（second 粒度含秒），供日期族弹层面板复用。 */
const props = defineProps({
  /** 当前日期/日期时间值；空值、禁用或只读时整体禁用 */
  modelValue: { type: Object as PropType<DateValue | null | undefined>, default: undefined },
  /** 时间粒度（仅 minute / second 渲染） */
  granularity: {
    type: String as PropType<"minute" | "second">,
    default: "minute",
  },
  /** 分组标签（同时作为各 select 的 aria-label 前缀） */
  label: { type: String, default: "时间" },
  disabled: { type: Boolean, default: false },
  readOnly: { type: Boolean, default: false },
});

const emit = defineEmits<{
  change: [value: TimeParts];
}>();

const hourOptions = Array.from({ length: 24 }, (_, value) => ({
  value,
  label: String(value).padStart(2, "0"),
}));
const minuteOptions = Array.from({ length: 60 }, (_, value) => ({
  value,
  label: String(value).padStart(2, "0"),
}));

const inactive = computed(() => props.disabled || props.readOnly || !props.modelValue);
const parts = computed(() => readTimeParts(props.modelValue));

/**
 * 读取原生 select 的数值选项值。
 * @param event - change 事件
 * @returns 选中的数字值
 */
function numberFromEvent(event: Event): number {
  return Number((event.target as HTMLSelectElement).value);
}

/**
 * 合并单个字段变化并发出完整时分秒（无变化不重复 emit）。
 * @param patch - 本次变化的时间字段
 */
function emitChange(patch: Partial<TimeParts>): void {
  if (inactive.value) return;
  const current = readTimeParts(props.modelValue);
  const next: TimeParts = {
    hour: patch.hour ?? current.hour,
    minute: patch.minute ?? current.minute,
    second: patch.second ?? current.second,
  };
  if (
    next.hour === current.hour &&
    next.minute === current.minute &&
    next.second === current.second
  ) {
    return;
  }
  emit("change", next);
}
</script>

<template>
  <div class="flex flex-col gap-1.5" data-part="time-columns" :data-granularity="props.granularity">
    <span class="text-muted-foreground text-xs">{{ props.label }}</span>
    <div class="flex items-center gap-2">
      <select
        class="border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 h-8 rounded-md border px-2 text-sm tabular-nums outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
        data-part="time-hour"
        :aria-label="`${props.label} 时`"
        :value="String(parts.hour)"
        :disabled="inactive"
        @change="emitChange({ hour: numberFromEvent($event) })"
      >
        <option v-for="option in hourOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
      <span class="text-muted-foreground text-sm">:</span>
      <select
        class="border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 h-8 rounded-md border px-2 text-sm tabular-nums outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
        data-part="time-minute"
        :aria-label="`${props.label} 分`"
        :value="String(parts.minute)"
        :disabled="inactive"
        @change="emitChange({ minute: numberFromEvent($event) })"
      >
        <option v-for="option in minuteOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
      <template v-if="props.granularity === 'second'">
        <span class="text-muted-foreground text-sm">:</span>
        <select
          class="border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 h-8 rounded-md border px-2 text-sm tabular-nums outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
          data-part="time-second"
          :aria-label="`${props.label} 秒`"
          :value="String(parts.second)"
          :disabled="inactive"
          @change="emitChange({ second: numberFromEvent($event) })"
        >
          <option v-for="option in minuteOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </template>
    </div>
  </div>
</template>
