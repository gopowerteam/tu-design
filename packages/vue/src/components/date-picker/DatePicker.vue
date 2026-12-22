<script setup lang="ts">
import type { DateValue } from "@ark-ui/vue/date-picker";
import type { PickerPositioning } from "../date-shared/positioning";
import type { PropType } from "vue";
import { computed, provide } from "vue";
import { Calendar as TCalendar } from "../calendar";
import PickerShell from "../date-shared/PickerShell.vue";
import {
  CALENDAR_IN_PICKER,
  type DatePickerGranularity,
  formatIsoDateTime,
  parseIsoDateTime,
  parseIsoDateTimeBoundary,
} from "../date-shared/shared";
import { usePickerBridge } from "../date-shared/usePickerBridge";

const props = defineProps({
  /** 受控值（按 granularity 为 "yyyy-MM-dd" / "yyyy-MM-ddTHH:mm" / "yyyy-MM-ddTHH:mm:ss"）；undefined 走内部非受控，null 表示空 */
  modelValue: { type: String as PropType<string | null | undefined>, default: undefined },
  defaultValue: { type: String, default: undefined },
  /** 弹层开合受控；undefined 走内部非受控（default: undefined 禁用 Boolean casting） */
  open: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  defaultOpen: { type: Boolean, default: false },
  placeholder: { type: String, default: "请选择日期" },
  /** 时间粒度：day 仅日期；minute / second 显示时间列并以对应 ISO 格式收发值 */
  granularity: { type: String as PropType<DatePickerGranularity>, default: "day" },
  disabled: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  invalid: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  readOnly: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  /** 可选下界（日期或日期时间，含边界；纯日期按当日 00:00:00 处理） */
  min: { type: String, default: undefined },
  /** 可选上界（日期或日期时间，含边界；纯日期按当日 23:59:59.999 处理） */
  max: { type: String, default: undefined },
  /** 不可选日期谓词（参数为 ark 的 DateValue，见 date-picker.md 类型说明） */
  isDateUnavailable: {
    type: Function as PropType<(date: DateValue) => boolean>,
    default: undefined,
  },
  /** 选中后是否自动关弹层（undefined 时 day 粒度默认 true、时间粒度默认 false） */
  closeOnSelect: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  /** 文案与周起点跟随 locale（zh-CN 默认周一起始） */
  locale: { type: String, default: "zh-CN" },
  /** Ark DatePicker Root 的 positioning 配置（placement/gutter 等）；
      iframe realm（wujie graft / iframe 嵌入）下 strategy 未显式指定时默认 fixed
      （absolute 包含块错位修正，机制详注见 useSandboxOverlay / sandbox.ts） */
  positioning: {
    type: Object as PropType<PickerPositioning>,
    default: undefined,
  },
  class: { type: String, default: undefined },
});

const emit = defineEmits<{
  "update:modelValue": [value: string | null];
  "update:open": [open: boolean];
}>();

// attrs（id/aria-*）转发给真实 input，保证 TLabel/TFormControl 关联
defineOptions({ inheritAttrs: false });

// 弹层内的 TCalendar 探测到宿主标记 → embedded 内嵌形态（纯卡片内核，不自建 Root，值归本 Picker）
provide(CALENDAR_IN_PICKER, true);

/**
 * 按当前粒度解析外部/键入文本。
 * @param raw - ISO 日期或日期时间文本
 * @returns 对应 DateValue；非法输入返回 undefined
 */
function parseDate(raw: string): DateValue | undefined {
  return parseIsoDateTime(raw, props.granularity);
}

/**
 * 按当前粒度格式化输出文本与输入框回显。
 * @param date - DateValue
 * @returns 对应粒度的 ISO 字符串
 */
function formatDate(date: DateValue): string {
  return formatIsoDateTime(date, props.granularity);
}

const { rootValue, isOpen, setOpen, handleValueUpdate } = usePickerBridge({
  modelValue: () => props.modelValue,
  defaultValue: () => props.defaultValue,
  open: () => props.open,
  defaultOpen: () => props.defaultOpen,
  disabled: () => props.disabled,
  readOnly: () => props.readOnly,
  parse: parseDate,
  toPublicValue: formatDate,
  onUpdateModelValue: (value) => emit("update:modelValue", value),
  onUpdateOpen: (open) => emit("update:open", open),
});

const minDate = computed(() => parseIsoDateTimeBoundary(props.min ?? "", props.granularity, "min"));
const maxDate = computed(() => parseIsoDateTimeBoundary(props.max ?? "", props.granularity, "max"));
</script>

<template>
  <PickerShell
    v-bind="$attrs"
    :model-value="rootValue"
    :open="isOpen"
    :locale="props.locale"
    :min="minDate"
    :max="maxDate"
    :is-date-unavailable="props.isDateUnavailable"
    :close-on-select="props.closeOnSelect"
    :granularity="props.granularity"
    :read-only="props.readOnly"
    :disabled="props.disabled"
    :invalid="props.invalid"
    :placeholder="props.placeholder"
    :positioning="props.positioning"
    :class="props.class"
    :format="formatDate"
    :parse="parseDate"
    @update:model-value="handleValueUpdate"
    @update:open="setOpen"
  >
    <TCalendar />
  </PickerShell>
</template>
