<script setup lang="ts">
import type { DateValue } from "@ark-ui/vue/date-picker";
import type { DatePickerRootProps } from "@ark-ui/vue/date-picker";
import { DatePicker as ArkDatePicker, useDatePicker } from "@ark-ui/vue/date-picker";
import type { PropType } from "vue";
import { computed, nextTick, provide, useAttrs, watch } from "vue";
import { cn } from "@/lib/utils";
import CalendarIcon from "../icon-shared/CalendarIcon.vue";
import CloseIcon from "../icon-shared/CloseIcon.vue";
import TimeColumns from "./TimeColumns.vue";
import {
  CALENDAR_IN_PICKER,
  PICKER_OVERLAY_ID_PARTS,
  type DatePickerGranularity,
  type TimeParts,
  applyTime,
  constrainDateTime,
  controlCls,
  iconBtnCls,
  normalizeDateInputSeparator,
  toDateBoundary,
} from "./shared";
import { useOverlayIds } from "../overlay-shared/useOverlayIds";
import { useSandboxTeleportTarget, withSandboxStrategy } from "../overlay-shared/useSandboxOverlay";
import { useTuProvider } from "../overlay-shared/config";

/** 单值日期族（Date/Month/Year/Week）共用外壳：触发器 + 清空/日历按钮 + 弹层容器。 */
defineOptions({ inheritAttrs: false });

const props = defineProps({
  modelValue: { type: Array as PropType<DateValue[]>, required: true },
  open: { type: Boolean, required: true },
  locale: { type: String, default: "zh-CN" },
  min: { type: Object as PropType<DateValue | undefined>, default: undefined },
  max: { type: Object as PropType<DateValue | undefined>, default: undefined },
  /** 不可选日期谓词（参数为 ark 的 DateValue） */
  isDateUnavailable: {
    type: Function as PropType<(date: DateValue) => boolean>,
    default: undefined,
  },
  /** 选中后是否自动关弹层；undefined 时默认 day 粒度 true、时间粒度 false */
  closeOnSelect: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  /** 时间粒度：day 仅日期；minute / second 在弹层渲染时间列 */
  granularity: { type: String as PropType<DatePickerGranularity>, default: "day" },
  readOnly: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  disabled: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  invalid: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  placeholder: { type: String, default: "请选择" },
  /** 锁定视图粒度（Month/Year 选择器）；undefined 走 Ark 默认 day 视图 */
  minView: { type: String as PropType<"day" | "month" | "year" | undefined>, default: undefined },
  maxView: { type: String as PropType<"day" | "month" | "year" | undefined>, default: undefined },
  format: { type: Function as PropType<(date: DateValue) => string>, required: true },
  parse: { type: Function as PropType<(raw: string) => DateValue | undefined>, required: true },
  /** Ark DatePicker Root 的 positioning 配置（placement/gutter 等）；
      iframe realm（wujie graft / iframe 嵌入）下 strategy 未显式指定时默认 fixed */
  positioning: {
    type: Object as PropType<DatePickerRootProps["positioning"]>,
    default: undefined,
  },
  class: { type: String, default: undefined },
});

const emit = defineEmits<{
  "update:modelValue": [value: DateValue[]];
  "update:open": [open: boolean];
}>();

// 弹层内的 TCalendar 探测到宿主标记 → embedded 内嵌形态（纯卡片内核，不自建 Root）
provide(CALENDAR_IN_PICKER, true);

// day 粒度保持原有选完即关；时间粒度默认保持弹层展开以便继续选时分秒
const effectiveCloseOnSelect = computed(() =>
  props.closeOnSelect === undefined ? props.granularity === "day" : props.closeOnSelect,
);
const timeGranularity = computed<"minute" | "second">(() =>
  props.granularity === "second" ? "second" : "minute",
);
// 传给 Ark 的日期级边界：时间粒度下 min 取当日 0 点、max 取当日 23:59，避免 Ark
// 仅按日期约束格点时把同日带时间值误判越界；精确时间边界由 wrapper 钳制
const arkMin = computed(() =>
  props.granularity !== "day" && props.min ? toDateBoundary(props.min, "min") : props.min,
);
const arkMax = computed(() =>
  props.granularity !== "day" && props.max ? toDateBoundary(props.max, "max") : props.max,
);

function openFromInput() {
  if (props.disabled || props.readOnly || props.open) return;
  emit("update:open", true);
}

// —— 沙箱适配（机制详注见 useSandboxOverlay / sandbox.ts）：Teleport 目标降级
// （shadow DOM / wujie graft → 应用挂载容器，避免面板落入 iframe body）+
// iframe realm 下 strategy 默认 fixed（absolute 包含块错位，fixed 唯一正确解）；
// 覆盖 Date/Month/Year/Week 四个单值日期组件，无 to prop，面板恒传送 ——
const teleportTarget = useSandboxTeleportTarget(() => undefined);
// Provider 显式配置快照：withSandboxStrategy 在 computed 内调用，inject 须于 setup 顶层捕获后传入
const tuProvider = useTuProvider();

const rootPositioning = computed(() =>
  withSandboxStrategy(props.positioning, { ...props.positioning }, tuProvider),
);

// ids 全量覆盖（无冒号）：规避 wujie patch getElementById 对 zag 缺省冒号 id 的
// SyntaxError 刷屏（详注见 useOverlayIds）。覆盖 machine 全部直接 getById 查询点
// （trigger/content/clearTrigger/control/positioner 与 monthSelect/yearSelect）及
// 间接路径（getInputEls 经 getControlEl）；其中 monthSelect/yearSelect 本库不渲染，
// 日历翻月（startValue track 每次触发 syncMonthSelectElement/syncYearSelectElement）
// 必 miss 刷警告（wujie 2.1.0 实测复现），覆盖后落到合法选择器静默 null。函数型口
// （label/table/tableHeader/tableBody/tableRow/cellTrigger/prev/next/viewTrigger/
// input）无 getById 查询点，不进 parts，user 经 attrs.ids 直传保留。
const attrs = useAttrs();
const { ids: rootIds } = useOverlayIds(attrs, {
  primary: "root",
  parts: PICKER_OVERLAY_ID_PARTS,
});
// Input 转发前剔除 ids：ids 已由 machine props 消费，直传会在真实 input 上产生
// `ids="[object Object]"` 垃圾属性。
const inputAttrs = computed(() => {
  const rest = { ...attrs };
  delete rest.ids;
  return rest;
});

/**
 * 判断两组 DateValue 是否等值（按序列化文本比对，规避不同类实例引用差异）。
 * @param a - 当前 machine 值
 * @param b - 外部传入值
 * @returns 长度与逐项文本均一致时返回 true
 */
function sameDateValues(a: readonly DateValue[], b: readonly DateValue[]): boolean {
  return (
    a.length === b.length && a.every((date, index) => date.toString() === b[index]?.toString())
  );
}

/**
 * 按 min/max 完整日期时间边界钳制值列表（Ark 只约束日期部分，时间边界在此补齐）。
 * @param values - machine 值或外部传入值
 * @returns 逐项约束后的新数组
 */
function clampValues(values: readonly DateValue[]): DateValue[] {
  return values.map((value) => constrainDateTime(value, props.min, props.max));
}

const initialValue = clampValues(props.modelValue);
let syncingExternal = false;

// 非受控 machine + RootProvider：不向 useDatePicker 传 modelValue/value，规避
// @zag-js/vue bindable 受控 set() 不写本地值导致 computed("valueAsString") 读到旧数组
// （手动键入终点后 inputValue 变 undefined → DOM 回填字面量 "undefined"）。
const pickerApi = useDatePicker(() => ({
  ids: rootIds.value,
  defaultValue: initialValue,
  open: props.open,
  locale: props.locale,
  minView: props.minView,
  maxView: props.maxView,
  min: arkMin.value,
  max: arkMax.value,
  isDateUnavailable: props.isDateUnavailable,
  closeOnSelect: effectiveCloseOnSelect.value,
  readOnly: props.readOnly,
  disabled: props.disabled,
  format: props.format,
  parse: props.parse,
  positioning: rootPositioning.value,
  onValueChange: (details) => {
    if (syncingExternal) return;
    const next = clampValues(details.value);
    if (!sameDateValues(next, details.value)) {
      syncingExternal = true;
      try {
        pickerApi.value.setValue(next);
      } finally {
        syncingExternal = false;
      }
    }
    emit("update:modelValue", next);
    // 受控父组件未回显时在下一 tick 以外部值为准（非法输入清空后被旧值纠正等）
    nextTick(() => {
      const external = clampValues(props.modelValue);
      if (sameDateValues(pickerApi.value.value, external)) return;
      syncingExternal = true;
      try {
        pickerApi.value.setValue(external);
      } finally {
        syncingExternal = false;
      }
    });
  },
  onOpenChange: (details) => emit("update:open", details.open),
}));

const selectedDate = computed(() => pickerApi.value.value[0]);

/**
 * 时间列变更：把当前日期与所选时分秒合成完整 DateTime，经边界钳制后写回 machine。
 * @param time - 时间列发出的时分秒
 */
function handleTimeChange(time: TimeParts): void {
  if (props.granularity === "day" || props.disabled || props.readOnly) return;
  const current = pickerApi.value.value[0];
  if (!current) return;
  const next = constrainDateTime(applyTime(current, time, props.granularity), props.min, props.max);
  pickerApi.value.setValue([next]);
}

// 外部受控值变化同步进非受控 machine；与当前 machine 值一致时跳过（回环守卫）
watch(
  () => props.modelValue,
  (next) => {
    const clamped = clampValues(next);
    if (sameDateValues(pickerApi.value.value, clamped)) return;
    syncingExternal = true;
    try {
      pickerApi.value.setValue(clamped);
    } finally {
      syncingExternal = false;
    }
  },
  { immediate: true },
);
</script>

<template>
  <ArkDatePicker.RootProvider :value="pickerApi">
    <ArkDatePicker.Control
      :class="cn(controlCls, props.class)"
      :data-invalid="invalid ? '' : undefined"
    >
      <ArkDatePicker.Input
        v-bind="inputAttrs"
        :placeholder="placeholder"
        :aria-invalid="invalid || undefined"
        class="bg-transparent h-full w-full min-w-0 flex-1 px-3 text-sm tabular-nums outline-none"
        @input.capture="normalizeDateInputSeparator"
        @click="openFromInput"
        @keydown.down.prevent="openFromInput"
      />
      <ArkDatePicker.ClearTrigger :class="iconBtnCls">
        <CloseIcon class="size-4" />
      </ArkDatePicker.ClearTrigger>
      <ArkDatePicker.Trigger :class="iconBtnCls">
        <CalendarIcon class="size-4" />
      </ArkDatePicker.Trigger>
    </ArkDatePicker.Control>

    <!-- 弹层 Teleport：脱离表单 DOM——隔离外层 FormControl 的 group class
       （group-hover 会污染面板内全部格子），并消除 overflow 容器裁剪弹层的隐患；
       目标经沙箱适配降级（shadow DOM / wujie graft → 应用挂载容器） -->
    <Teleport :to="teleportTarget">
      <ArkDatePicker.Positioner class="z-[var(--z-modal,60)]">
        <ArkDatePicker.Content
          :class="
            cn(
              'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 relative z-[var(--z-modal,60)] rounded-md border shadow-md',
            )
          "
        >
          <slot />
          <div
            v-if="props.granularity !== 'day'"
            class="border-border flex flex-col gap-2 border-t px-4 pt-3 pb-4"
          >
            <TimeColumns
              label="时间"
              :model-value="selectedDate"
              :granularity="timeGranularity"
              :disabled="props.disabled || !selectedDate"
              :read-only="props.readOnly"
              @change="handleTimeChange"
            />
          </div>
        </ArkDatePicker.Content>
      </ArkDatePicker.Positioner>
    </Teleport>
  </ArkDatePicker.RootProvider>
</template>
