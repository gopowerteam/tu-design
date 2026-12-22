<script setup lang="ts">
import type { DateValue } from "@ark-ui/vue/date-picker";
import { DatePicker as ArkDatePicker, useDatePicker } from "@ark-ui/vue/date-picker";
import type { PropType } from "vue";
import { computed, provide, useAttrs, watch } from "vue";
import { cn } from "@/lib/utils";
import { Calendar as TCalendar } from "../calendar";
import CalendarIcon from "../icon-shared/CalendarIcon.vue";
import CloseIcon from "../icon-shared/CloseIcon.vue";
import TimeColumns from "../date-shared/TimeColumns.vue";
import {
  CALENDAR_IN_PICKER,
  PICKER_OVERLAY_ID_PARTS,
  type DatePickerGranularity,
  type TimeParts,
  applyTime,
  constrainDateTime,
  controlCls,
  formatIsoDateTime,
  iconBtnCls,
  normalizeDateInputSeparator,
  parseIsoDateTime,
  parseIsoDateTimeBoundary,
  parseIsoDateTimeRange,
  toDateBoundary,
} from "../date-shared/shared";
import { useControlledBoolean } from "../overlay-shared/useControlledBoolean";
import { useOverlayIds } from "../overlay-shared/useOverlayIds";
import { useSandboxTeleportTarget, withSandboxStrategy } from "../overlay-shared/useSandboxOverlay";
import { useTuProvider } from "../overlay-shared/config";
import type { PickerPositioning } from "../date-shared/positioning";

const props = defineProps({
  /** 受控值 [start, end]（按 granularity 为 "yyyy-MM-dd" / "yyyy-MM-ddTHH:mm" / "yyyy-MM-ddTHH:mm:ss"，start ≤ end）；undefined 走内部非受控，null 表示空 */
  modelValue: {
    type: Array as unknown as PropType<[string, string] | null | undefined>,
    default: undefined,
  },
  defaultValue: {
    type: Array as unknown as PropType<[string, string] | undefined>,
    default: undefined,
  },
  /** 弹层开合受控；undefined 走内部非受控（default: undefined 禁用 Boolean casting） */
  open: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  defaultOpen: { type: Boolean, default: false },
  placeholder: { type: String, default: "请选择日期范围" },
  /** 时间粒度：day 仅日期；minute / second 在弹层渲染开始/结束时间列 */
  granularity: { type: String as PropType<DatePickerGranularity>, default: "day" },
  disabled: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  invalid: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  readOnly: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  /** 可选下界（日期或日期时间，含边界；纯日期按当日 00:00:00 处理） */
  min: { type: String, default: undefined },
  /** 可选上界（日期或日期时间，含边界；纯日期按当日 23:59:59.999 处理） */
  max: { type: String, default: undefined },
  /** 不可选日期谓词（参数为 ark 的 DateValue） */
  isDateUnavailable: {
    type: Function as PropType<(date: DateValue) => boolean>,
    default: undefined,
  },
  /** 选完终点后是否自动关弹层（undefined 时 day 粒度默认 true、时间粒度默认 false） */
  closeOnSelect: { type: Boolean as PropType<boolean | undefined>, default: undefined },
  /** 日视图并排月数 */
  numOfMonths: { type: Number, default: 2 },
  /** 文案与周起点跟随 locale（zh-CN 默认周一起始） */
  locale: { type: String, default: "zh-CN" },
  /** Ark DatePicker Root 的 positioning 配置（placement/gutter 等）；
      iframe realm（wujie graft / iframe 嵌入）下 strategy 未显式指定时默认 fixed */
  positioning: {
    type: Object as PropType<PickerPositioning>,
    default: undefined,
  },
  class: { type: String, default: undefined },
});

const emit = defineEmits<{
  "update:modelValue": [value: [string, string] | null];
  "update:open": [open: boolean];
}>();

// attrs（id/aria-*）转发给真实 input，保证 TLabel/TFormControl 关联
defineOptions({ inheritAttrs: false });

// 弹层内的 TCalendar 探测到宿主标记 → embedded 内嵌形态（纯卡片内核，不自建 Root，值归本 Picker）
provide(CALENDAR_IN_PICKER, true);

// ids 全量覆盖（无冒号）：规避 wujie patch getElementById 对 zag 缺省冒号 id 的
// SyntaxError 刷屏（详注见 useOverlayIds）。与 date-shared/PickerShell 同构覆盖
// machine 全部直接 getById 查询点（trigger/content/clearTrigger/control/positioner
// 与 monthSelect/yearSelect）及间接路径（getInputEls 经 getControlEl）。range 形态
// 恒渲染 Control/Trigger/ClearTrigger 与 Positioner，但 mount 期 open effect 与
// 翻月期 startValue track 仍会查询未渲染的 monthSelect/yearSelect，缺省冒号 id 必
// miss 刷警告（wujie 2.1.0 实测复现）；覆盖后落到合法选择器静默 null。函数型口
// （label/table/cellTrigger/prev/next/viewTrigger/input）无 getById 查询点，不进
// parts，user 经 attrs.ids 直传保留。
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

// —— 沙箱适配（机制详注见 useSandboxOverlay / sandbox.ts）：Teleport 目标降级
// （shadow DOM / wujie graft → 应用挂载容器，避免面板落入 iframe body）+
// iframe realm 下 strategy 默认 fixed（absolute 包含块错位，fixed 唯一正确解）；
// 无 to prop，面板恒传送 ——
const teleportTarget = useSandboxTeleportTarget(() => undefined);
// Provider 显式配置快照：withSandboxStrategy 在 computed 内调用，inject 须于 setup 顶层捕获后传入
const tuProvider = useTuProvider();

const rootPositioning = computed(() =>
  withSandboxStrategy(props.positioning, { ...props.positioning }, tuProvider),
);

const minDate = computed(() => parseIsoDateTimeBoundary(props.min ?? "", props.granularity, "min"));
const maxDate = computed(() => parseIsoDateTimeBoundary(props.max ?? "", props.granularity, "max"));
// 传给 Ark 的日期级边界：时间粒度下 min 取当日 0 点、max 取当日 23:59，避免 Ark
// 仅按日期约束格点时把同日带时间值误判越界；精确时间边界由 wrapper 钳制
const arkMin = computed(() =>
  props.granularity !== "day" && minDate.value
    ? toDateBoundary(minDate.value, "min")
    : minDate.value,
);
const arkMax = computed(() =>
  props.granularity !== "day" && maxDate.value
    ? toDateBoundary(maxDate.value, "max")
    : maxDate.value,
);
const effectiveCloseOnSelect = computed(() =>
  props.closeOnSelect === undefined ? props.granularity === "day" : props.closeOnSelect,
);
const timeGranularity = computed<"minute" | "second">(() =>
  props.granularity === "second" ? "second" : "minute",
);

const { isOpen, setOpen } = useControlledBoolean({
  controlled: () => props.open,
  defaultValue: () => props.defaultOpen,
  onChange: (open) => emit("update:open", open),
});

/**
 * 按当前粒度格式化区间输出。
 * @param next - machine 值数组
 * @returns 完整区间返回 [ISO, ISO] 元组，否则 null
 */
function normalize(next: DateValue[]): [string, string] | null {
  return next.length === 2
    ? [formatIsoDateTime(next[0], props.granularity), formatIsoDateTime(next[1], props.granularity)]
    : null;
}

function sameTuple(a: [string, string] | null, b: [string, string] | null | undefined): boolean {
  if (a === null || b === undefined) return a === null && (b === null || b === undefined);
  return Array.isArray(b) && a[0] === b[0] && a[1] === b[1];
}

/**
 * 按当前粒度解析 ISO 日期/日期时间。
 * @param raw - 输入文本
 * @returns DateValue；非法输入返回 undefined
 */
function parseDate(raw: string): DateValue | undefined {
  return parseIsoDateTime(raw, props.granularity);
}

/**
 * 按当前粒度格式化 DateValue。
 * @param date - 日期值
 * @returns ISO 字符串
 */
function formatDate(date: DateValue): string {
  return formatIsoDateTime(date, props.granularity);
}

/**
 * 判断两组 DateValue 是否等值（按序列化文本比对）。
 * @param a - 当前 machine 值
 * @param b - 外部解析后的值
 * @returns 长度与逐项文本均一致时返回 true
 */
function sameDateValues(a: readonly DateValue[], b: readonly DateValue[]): boolean {
  return (
    a.length === b.length && a.every((date, index) => date.toString() === b[index]?.toString())
  );
}

/**
 * 区间值完整约束：两项分别做 min/max 日期时间钳制，完整区间按完整时间排序（start ≤ end）。
 * @param values - 原始值列表
 * @returns 约束后的新数组
 */
function constrainRange(values: readonly DateValue[]): DateValue[] {
  const constrained = values.map((value) => constrainDateTime(value, minDate.value, maxDate.value));
  if (constrained.length !== 2) return constrained;
  return constrained[0].compare(constrained[1]) <= 0
    ? constrained
    : [constrained[1], constrained[0]];
}

// 非受控 machine + RootProvider：不向 useDatePicker 传 modelValue/value，规避
// @zag-js/vue bindable 受控 set() 不写本地值导致 computed("valueAsString") 读到旧数组
// （手动键入终点后 inputValue 变 undefined → DOM 回填字面量 "undefined"）。
// range 两步交互仍以 machine 内部值为准；外部 modelValue 变化经 watch 同步，
// 对外 emit 归一为 [ISO, ISO] | null。
const initialValue = constrainRange(
  parseIsoDateTimeRange(
    props.modelValue !== undefined ? props.modelValue : props.defaultValue,
    props.granularity,
  ) ?? [],
);
let syncingExternal = false;

const pickerApi = useDatePicker(() => ({
  ids: rootIds.value,
  selectionMode: "range",
  numOfMonths: props.numOfMonths,
  outsideDaySelectable: true,
  defaultValue: initialValue,
  open: isOpen.value,
  locale: props.locale,
  min: arkMin.value,
  max: arkMax.value,
  isDateUnavailable: props.isDateUnavailable,
  closeOnSelect: effectiveCloseOnSelect.value,
  readOnly: props.readOnly,
  disabled: props.disabled,
  format: formatDate,
  parse: parseDate,
  positioning: rootPositioning.value,
  onValueChange: (details) => {
    if (syncingExternal) return;
    const next = constrainRange(details.value);
    if (!sameDateValues(next, details.value)) {
      syncingExternal = true;
      try {
        pickerApi.value.setValue(next);
      } finally {
        syncingExternal = false;
      }
    }
    emit("update:modelValue", normalize(next));
  },
  onOpenChange: (details) => setOpen(details.open),
}));

const selectedValues = computed(() => pickerApi.value.value);
const hasCompleteRange = computed(() => selectedValues.value.length === 2);
const startValue = computed(() => selectedValues.value[0] ?? null);
const endValue = computed(() => selectedValues.value[1] ?? null);

/**
 * 修改开始/结束时间：合成新 DateTime 后两端约束并排序，一次写回 machine。
 * @param index - 端点序号（0=开始，1=结束）
 * @param time - 时间列发出的时分秒
 */
function handleTimeChange(index: 0 | 1, time: TimeParts): void {
  if (props.granularity === "day" || props.disabled || props.readOnly) return;
  const current = pickerApi.value.value;
  if (current.length !== 2) return;
  const next = current.map((value, i) =>
    i === index ? applyTime(value, time, props.granularity) : value,
  );
  pickerApi.value.setValue(constrainRange(next));
}

watch(
  () => props.modelValue,
  (v) => {
    // undefined 表示受控未传入：由 defaultValue / 非受控 machine 主导，不得清空初值
    if (v === undefined) return;
    // 回环守卫：emit 值原样回流（含 pending 期父组件回传 null）则跳过，避免打断选择
    if (sameTuple(normalize(pickerApi.value.value), v)) return;
    const parsed = parseIsoDateTimeRange(v, props.granularity) ?? [];
    const constrained = constrainRange(parsed);
    if (sameDateValues(pickerApi.value.value, constrained)) return;
    syncingExternal = true;
    try {
      pickerApi.value.setValue(constrained);
    } finally {
      syncingExternal = false;
    }
  },
  { immediate: true },
);

// 点击/键盘 ↓ 输入框即开弹层（zag 默认仅 Trigger 开，openOnClick prop 默认关闭；
// 显式驱动保证各环境行为一致并显式走受控 emit）
function openFromInput() {
  if (props.disabled || props.readOnly || isOpen.value) return;
  setOpen(true);
}
</script>

<template>
  <!-- outside-day-selectable：zag getDayTableCellState 的 getUnitDuration 把 months 强制置 1，
       多月视图下第二月起所有当月格被误判 outside-range 而禁用；此开关对冲（见 calendar/CalendarBody 注释） -->
  <ArkDatePicker.RootProvider :value="pickerApi">
    <ArkDatePicker.Control
      :class="cn(controlCls, props.class)"
      :data-invalid="props.invalid ? '' : undefined"
    >
      <ArkDatePicker.Input
        v-bind="inputAttrs"
        :index="0"
        :placeholder="props.placeholder"
        :aria-invalid="props.invalid || undefined"
        class="bg-transparent h-full w-full min-w-0 flex-1 px-3 text-sm tabular-nums outline-none"
        @input.capture="normalizeDateInputSeparator"
        @click="openFromInput"
        @keydown.down.prevent="openFromInput"
      />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="text-muted-foreground size-3.5 shrink-0"
        aria-hidden="true"
      >
        <path d="M5 12h14" />
        <path d="m12 5 7 7-7 7" />
      </svg>
      <ArkDatePicker.Input
        :index="1"
        :placeholder="props.placeholder"
        :aria-invalid="props.invalid || undefined"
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
          <TCalendar :num-of-months="props.numOfMonths" />
          <div
            v-if="props.granularity !== 'day'"
            class="border-border flex flex-col gap-3 border-t px-4 pt-3 pb-4"
          >
            <TimeColumns
              label="开始时间"
              :model-value="startValue"
              :granularity="timeGranularity"
              :disabled="props.disabled || !hasCompleteRange"
              :read-only="props.readOnly"
              @change="handleTimeChange(0, $event)"
            />
            <TimeColumns
              label="结束时间"
              :model-value="endValue"
              :granularity="timeGranularity"
              :disabled="props.disabled || !hasCompleteRange"
              :read-only="props.readOnly"
              @change="handleTimeChange(1, $event)"
            />
          </div>
        </ArkDatePicker.Content>
      </ArkDatePicker.Positioner>
    </Teleport>
  </ArkDatePicker.RootProvider>
</template>
