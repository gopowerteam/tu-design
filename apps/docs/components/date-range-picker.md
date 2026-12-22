---
title: "DateRangePicker 日期时间范围选择"
description: 日期时间范围选择器：双月日历弹层（月/年视图切换），点选起点与终点，可选 granularity（分钟/秒）时间粒度与起止时间列。
---

# DateRangePicker

日期时间范围选择器：双月日历弹层（月/年视图切换），点选起点与终点。`granularity` 默认 `"day"`，`v-model` 为 `["yyyy-MM-dd", "yyyy-MM-dd"]` **有序元组**；设为 `"minute"` / `"second"` 时弹层出现开始/结束两组时间列，值对应为 `["yyyy-MM-ddTHH:mm", ...]` / `["yyyy-MM-ddTHH:mm:ss", ...]`（按完整日期时间 start ≤ end），空值归一 `null`。与 `TDatePicker` 同享值域约定与视觉规范。

安装：

```bash
npx @tu-design/cli add date-range-picker
```

## 基础用法

<DemoPreview file="date-range-picker/DateRangePickerDemo.vue" />

## min/max 边界

`min`/`max` 为 `"yyyy-MM-dd"` 字符串（含当日），边界外与 `isDateUnavailable` 命中的格子呈禁用态，点击不产生值：

<DemoPreview file="date-range-picker/DateRangePickerMinMax.vue" />

## 时间粒度

`granularity` 设为 `"minute"` 或 `"second"` 时，日历下方渲染「开始时间 / 结束时间」两组时间列，对应 ISO 日期时间格式收发起止值：

<DemoPreview file="date-range-picker/DateRangePickerDateTime.vue" />

- 时间粒度下 `closeOnSelect` 默认 `false`（选完终点后弹层保持展开，便于继续调整时间）；`"day"` 粒度默认 `true`。
- 仅完整区间后时间列可用；未完成区间时两组时间列禁用。
- 修改任一端时间后，两端按完整日期时间约束并排序，保证 start ≤ end（跨时间端点自动交换）。
- `min`/`max` 可使用日期或日期时间字符串；纯日期下界按当日 `00:00:00`、上界按当日 `23:59:59.999` 处理。时间边界由组件严格钳制（日历格子仍按日期禁用/可选）。

## 组件结构

DateRangePicker 为复合组件（起/止双输入框 + 日历弹层），基于 `@ark-ui/vue` 的 `DatePicker`（zag）原语封装，使用非受控 machine + `RootProvider`（受控 `modelValue` 变化经 `setValue` 同步进 machine）：

- **输入框 Control**：两个 `Input`（`index` 0/1，中间「→」分隔图标）+ `ClearTrigger` + `Trigger`；
- **弹层**：`Teleport` 到 body 的 `Positioner`/`Content`——脱离表单 DOM，隔离外层 `group-hover` 污染与 overflow 裁剪；
- **弹层内核**：内嵌 [`TCalendar`](/components/calendar)（embedded 形态，`numOfMonths` 透传，默认 `2` 双月）；时间粒度下在日历下方追加起止两组 `TimeColumns`。

值为内部 machine 主状态：range 两步交互下父组件回显滞后不会吃掉 pending start；对外 emit 归一为有序元组，两步选中进度由内部保留（见「值与交互」）。

## API

### Props

| 项                  | 类型                            | 默认值             | 说明                                                                           |
| ------------------- | ------------------------------- | ------------------ | ------------------------------------------------------------------------------ |
| `v-model`           | `[string, string] \| null`      | `null`             | 按 `granularity` 的有序 ISO 元组（完整日期时间 start ≤ end）；空值归一 `null`  |
| `defaultValue`      | `[string, string]`              | —                  | 非受控初值（格式同 `v-model`）                                                 |
| `open`              | `boolean`                       | —                  | 弹层开合受控（配合 `@update:open`）                                            |
| `defaultOpen`       | `boolean`                       | `false`            | 弹层初始展开                                                                   |
| `placeholder`       | `string`                        | `"请选择日期范围"` | 输入框占位符（起/止双框同占位）                                                |
| `granularity`       | `"day" \| "minute" \| "second"` | `"day"`            | 时间粒度；非 `day` 时弹层渲染起止时间列并切换值域格式                          |
| `disabled`          | `boolean`                       | —                  | 禁用态                                                                         |
| `invalid`           | `boolean`                       | —                  | 校验失败态（`data-invalid` + destructive 样式）                                |
| `readOnly`          | `boolean`                       | —                  | 只读态                                                                         |
| `min` / `max`       | `string`                        | —                  | 可选边界（日期或对应粒度日期时间字符串，含边界；纯日期按当日首尾时刻处理）     |
| `isDateUnavailable` | `(date: DateValue) => boolean`  | —                  | 不可选日期谓词（仅按日期判定）                                                 |
| `closeOnSelect`     | `boolean`                       | 随粒度             | 选完终点后是否自动关弹层；缺省 day 粒度 `true`、时间粒度 `false`（选起点不关） |
| `numOfMonths`       | `number`                        | `2`                | 日视图并排月数                                                                 |
| `locale`            | `string`                        | `"zh-CN"`          | 文案与周起点跟随 locale（中文默认周一起始）                                    |
| `class`             | `string`                        | —                  | 追加/覆盖样式（经 `cn` 合并）                                                  |

### Events

| 事件                 | 载荷                       | 说明                                                                                  |
| -------------------- | -------------------------- | ------------------------------------------------------------------------------------- |
| `update:model-value` | `[string, string] \| null` | 值变化；按 `granularity` 的有序 ISO 元组（完整日期时间 start ≤ end），空值归一 `null` |
| `update:open`        | `boolean`                  | 弹层开合                                                                              |

除声明 props 外，`id`、`aria-*` 等 attrs 会透传到内部 `input`，供 `TFormLabel`/`TFormControl` 关联。

### Slots

DateRangePicker 不声明自定义插槽（源码无 `<slot>` 出口）；弹层内容与卡片视觉由内嵌 `TCalendar` 承担。

## 值与交互

- **仅完整区间产生值**：点选起点为中间态，不产生 `update:modelValue`；选完终点才发出按 `granularity` 的有序元组（乱序点选按完整日期时间自动归一为 start ≤ end）。
- 受控用法下**无需在中间态回显**：内部保留选中进度，第二次点击总能完成区间（受控父组件延迟同步不影响交互）。
- 区间中段格子以浅色底标记（`data-in-range`），两端为主色（`data-selected`）。
- 边界与 `isDateUnavailable` 命中的格子按日期呈禁用态，点击不产生值；时间 min/max 边界由组件对最终日期时间两端完整钳制并排序。
- 输入框为**起/止双框**（zag 原生 range 结构，中间「→」分隔）：回显时起值入左框、止值入右框；点选与手动键入均可，键入日期部分 `yyyy-MM-dd` 或 `/` 分隔并补零，按 `Enter` 提交并按完整时间归一为有序区间（已有时间由 `preserveTime` 保留）；点任一框亦可开弹层。
- 时间粒度下时间列位于日历下方，未完成区间时禁用；修改任一端时间后两端按完整日期时间约束并排序（start > end 时自动交换端点）。

`isDateUnavailable` 的参数类型 `DateValue` 来自 `@ark-ui/vue` 的传递依赖：

```ts
import type { DateValue } from "@ark-ui/vue/date-picker";
```

## 注意事项

- 弹层标题可点击切换月/年视图；`PrevTrigger`/`NextTrigger` 按当前视图步进。
- 清除按钮发出 `null`；受控时父组件把 `null` 回传即可复位。
- `numOfMonths` 改为 `1` 可切换单月范围选择。
- `granularity="minute"` / `"second"` 时时间列显示在日历下方，输入框仍只键入日期部分，时间由时间列选择（修改时间自动保持 start ≤ end）。
- 相邻月的补位日期仅作区间连续性的视觉提示（灰字），**不可点击选中**（对齐 naive excluded 语义）；range/选中高亮只在日期所属月份的表内出现一次，不会跨表重复。

## 主题定制

DateRangePicker 样式由以下 CSS 变量驱动——输入框侧常量收敛在 `date-shared/shared.ts`，弹层与卡片随内嵌 `TCalendar`（完整机制见[主题](/guide/theming)）：

| 变量                                 | 用途                                                                 |
| ------------------------------------ | -------------------------------------------------------------------- |
| `--input`                            | 输入框与时间列边框色（`border-input`）                               |
| `--ring`                             | 输入框与时间列聚焦边框与聚焦环（`border-ring` / `ring-ring/50`）     |
| `--destructive`                      | `invalid` 态边框与环（`border-destructive` / `ring-destructive/20`） |
| `--popover` / `--popover-foreground` | 弹层面板底色/文字                                                    |
| `--background` / `--foreground`      | 时间列选择框底色/文字                                                |
| `--primary` / `--primary-foreground` | 卡片选中格与 range 两端底色/反色文字；今日文字色                     |
| `--accent`                           | 卡片格子 hover/键盘焦点底色；卡片导航钮 hover                        |
| `--muted-foreground`                 | 清除/日历图标钮与「→」分隔图标；卡片表头星期与导航钮                 |
| `--foreground`                       | 图标钮 hover 色；卡片视图标题文字                                    |
| `--border`                           | 弹层边框色；卡片表头底边                                             |
| `--radius`                           | 输入框与弹层圆角（`rounded-md` 派生）                                |

在任意容器上覆盖即得到作用域主题：

```html
<div style="--primary: oklch(0.55 0.18 260)">
  <TDateRangePicker v-model="range" />
</div>
```

::: tip 微前端环境
本组件为浮层组件，在 wujie 微前端 / Shadow DOM 沙箱下会自动适配传送目标与定位策略，详见[微前端与沙箱](/guide/micro-frontend)。
:::
