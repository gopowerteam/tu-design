---
title: "DatePicker 日期选择"
description: 日期时间选择器：输入框 + 日历弹层（月/年视图切换），支持手动键入、清空、`min`/`max` 边界、不可选日期谓词与 `granularity` 时间粒度（分钟/秒）。
---

# DatePicker

日期时间选择器：输入框 + 日历弹层（月/年视图切换），支持手动键入、清空、`min`/`max` 边界、不可选日期谓词与时间粒度。`granularity` 默认 `"day"`，`v-model` 为 `"yyyy-MM-dd"`；设为 `"minute"` / `"second"` 时弹层出现时间列，值对应为 `"yyyy-MM-ddTHH:mm"` / `"yyyy-MM-ddTHH:mm:ss"`，空值归一 `null`。

安装：

```bash
npx @tu-design/cli add date-picker
```

## 基础用法

<DemoPreview file="date-picker/DatePickerDemo.vue" />

## min/max 边界

`min`/`max` 为 `"yyyy-MM-dd"` 字符串（含当日），边界外与 `isDateUnavailable` 命中的格子呈禁用态，点击不产生值：

<DemoPreview file="date-picker/DatePickerMinMax.vue" />

## 时间粒度

`granularity` 设为 `"minute"` 或 `"second"` 时，日历弹层下方渲染时间列，值与输入框按对应 ISO 格式（`yyyy-MM-ddTHH:mm` / `yyyy-MM-ddTHH:mm:ss`）回显和收发：

<DemoPreview file="date-picker/DatePickerDateTime.vue" />

- 时间粒度下 `closeOnSelect` 默认 `false`（选日期后弹层保持展开，便于继续选时分秒）；`"day"` 粒度默认 `true`。
- 输入框仍只键入日期部分（`yyyy-MM-dd` 或 `/` 分隔），已选时间由 `preserveTime` 保留；时间通过弹层时间列选择。
- `min`/`max` 可使用日期或日期时间字符串；纯日期下界按当日 `00:00:00`、上界按当日 `23:59:59.999` 处理。时间边界由组件严格钳制（日历格子仍按日期禁用/可选）。

## 表单集成

校验走 Standard Schema（此处用 valibot 的 `isoDate`）：

<DemoPreview file="form/DatePickerFormDemo.vue" />

```vue
<TFormField name="startDate" v-slot="{ field }">
  <TFormItem>
    <TFormLabel>开始日期</TFormLabel>
    <TFormControl>
      <TDatePicker
        :model-value="field.state.value"
        @update:model-value="field.handleChange"
        @blur="field.handleBlur"
      />
    </TFormControl>
    <TFormMessage />
  </TFormItem>
</TFormField>
```

```ts
startDate: v.pipe(v.string(), v.isoDate("请选择有效日期")),
```

## 组件结构

DatePicker 为复合组件（输入框 + 日历弹层），基于 `@ark-ui/vue` 的 `DatePicker`（zag）原语封装：

- **输入框 Control**：`Input`（键入/回显，经 `format`/`parse` 钩子收敛 ISO 值域）+ `ClearTrigger`（清空钮）+ `Trigger`（日历图标钮）；
- **弹层**：`Teleport` 到 body 的 `Positioner`/`Content`——脱离表单 DOM，隔离外层 `group-hover` 污染与 overflow 裁剪；
- **弹层内核**：内嵌 [`TCalendar`](/components/calendar)——组件 `provide(CALENDAR_IN_PICKER)` 后，弹层内的 TCalendar 自动进入 embedded 内嵌形态（纯卡片内核，零配置），值与选择状态归本 Picker 的 Root 管理；时间粒度下在日历下方追加 `TimeColumns` 时间列。

## API

### Props

| 项                  | 类型                            | 默认值         | 说明                                                                                                 |
| ------------------- | ------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------- |
| `v-model`           | `string \| null`                | `null`         | 按 `granularity` 为 `"yyyy-MM-dd"` / `"yyyy-MM-ddTHH:mm"` / `"yyyy-MM-ddTHH:mm:ss"`；空值归一 `null` |
| `defaultValue`      | `string`                        | —              | 非受控初值（格式同 `v-model`）                                                                       |
| `open`              | `boolean`                       | —              | 弹层开合受控（配合 `@update:open`）                                                                  |
| `defaultOpen`       | `boolean`                       | `false`        | 弹层初始展开                                                                                         |
| `placeholder`       | `string`                        | `"请选择日期"` | 输入框占位符                                                                                         |
| `granularity`       | `"day" \| "minute" \| "second"` | `"day"`        | 时间粒度；非 `day` 时弹层渲染时间列并切换值域格式                                                    |
| `disabled`          | `boolean`                       | —              | 禁用态                                                                                               |
| `invalid`           | `boolean`                       | —              | 校验失败态（`data-invalid` + destructive 样式）                                                      |
| `readOnly`          | `boolean`                       | —              | 只读态                                                                                               |
| `min` / `max`       | `string`                        | —              | 可选边界（日期或对应粒度日期时间字符串，含边界；纯日期按当日首尾时刻处理）                           |
| `isDateUnavailable` | `(date: DateValue) => boolean`  | —              | 不可选日期谓词（仅按日期判定）                                                                       |
| `closeOnSelect`     | `boolean`                       | 随粒度         | 选中后是否自动关弹层；缺省 day 粒度 `true`、时间粒度 `false`                                         |
| `locale`            | `string`                        | `"zh-CN"`      | 文案与周起点跟随 locale（中文默认周一起始）                                                          |
| `class`             | `string`                        | —              | 追加/覆盖样式（经 `cn` 合并）                                                                        |

### Events

| 事件                 | 载荷             | 说明                                                      |
| -------------------- | ---------------- | --------------------------------------------------------- |
| `update:model-value` | `string \| null` | 值变化；按 `granularity` 为对应 ISO 格式，空值归一 `null` |
| `update:open`        | `boolean`        | 弹层开合                                                  |

除声明 props 外，`id`、`aria-*` 等 attrs 会透传到内部 `input`，供 `TFormLabel`/`TFormControl` 关联。

### Slots

DatePicker 不声明自定义插槽（源码无 `<slot>` 出口）；弹层内容与卡片视觉由内嵌 `TCalendar` 承担。

## 值与换算

- 输入框手动键入与回显默认走 **ISO 格式**：`"day"` 为 `yyyy-MM-dd`，`"minute"` 为 `yyyy-MM-ddTHH:mm`，`"second"` 为 `yyyy-MM-ddTHH:mm:ss`；内部以 `format`/`parse` 钩子收敛，不随 locale 漂移。输入框键入仅支持日期部分（补零必填，`-` 与 locale 分隔符 zh-CN 为 `/` 均可，如 `2026-10-09` / `2026/10/09`），已选时间通过 `preserveTime` 保留；时间请通过弹层时间列选择。
- 换算基于 `@internationalized/date` 纯日历/日期时间解析，无时区参与；非法字符串（如 `"abc"`）被忽略，不产生脏值。仅日期输入解析为日期值，时间粒度输出时按 `00:00[:00]` 补零。
- 不可选日期（越界 / `isDateUnavailable` 命中）格子按日期呈现禁用态；时间边界的 min/max 由组件对最终日期时间值完整钳制（低于 min 取 min、高于 max 取 max）。

`isDateUnavailable` 的参数类型 `DateValue` 来自 `@ark-ui/vue` 的传递依赖：

```ts
import type { DateValue } from "@ark-ui/vue/date-picker";
```

## 路线图

日期家族后续变体均以独立组件交付，值类型遵循「string 家族 / ISO 化 / 区间一律 `[start, end]` 元组」约定。时间粒度已由 `DatePicker` / `DateRangePicker` 的 `granularity` 支持（`minute` / `second`，无需独立 DateTimePicker 组件）。`MonthPicker` / `YearPicker` 已交付（`minView`/`maxView` 视图锁定实现，见 [TMonthPicker](/components/month-picker) / [TYearPicker](/components/year-picker)）：

| 变体              | 实现路径                           | v-model                    |
| ----------------- | ---------------------------------- | -------------------------- |
| `DateRangePicker` | zag 原生 `selectionMode="range"`   | `[string, string] \| null` |
| `WeekPicker`      | range 模式模拟点一格选整周         | `[string, string] \| null` |
| `QuarterPicker`   | 自定义格子渲染（12 月映射 4 季度） | 待定                       |

弹层卡片已合并为公开日历组件 [`TCalendar`](/components/calendar)（standalone 独立形态；两组件共用同一卡片内核，视觉打磨单点）。Full 尺寸日历为未来的 `size` 档：同一内核换自适应容器宽（流式布局 + 单元格插槽扩展），与形态维度正交组合，后续专项交付。

## 注意事项

- 弹层标题可点击切换月/年视图；`PrevTrigger`/`NextTrigger` 按当前视图步进。
- 输入框键入补零必填，兼容 `-` 与 locale 分隔符（zh-CN 为 `/`，如 `2026-10-09` / `2026/10/09`）；`v-model` 值恒为对应粒度的 ISO（`2026-10-09` / `2026-10-09T10:30` / `2026-10-09T10:30:45`）。
- 时间粒度下点选日期保留已有时分秒；时间列修改越 min/max 时间边界时自动钳到边界。输入框仅键入日期部分，时间由时间列选择。
- 聚焦输入框后点击或按 `↓` 可打开日历；按 `Enter` 提交键入日期（时间粒度保留已有时间）。

## 主题定制

DatePicker 样式由以下 CSS 变量驱动——输入框侧常量收敛在 `date-shared/shared.ts`，弹层与卡片随内嵌 `TCalendar`（完整机制见[主题](/guide/theming)）：

| 变量                                 | 用途                                                                 |
| ------------------------------------ | -------------------------------------------------------------------- |
| `--input`                            | 输入框与时间列边框色（`border-input`）                               |
| `--ring`                             | 输入框与时间列聚焦边框与聚焦环（`border-ring` / `ring-ring/50`）     |
| `--destructive`                      | `invalid` 态边框与环（`border-destructive` / `ring-destructive/20`） |
| `--popover` / `--popover-foreground` | 弹层面板底色/文字                                                    |
| `--background` / `--foreground`      | 时间列选择框底色/文字                                                |
| `--primary` / `--primary-foreground` | 卡片选中格底色/反色文字；今日文字色                                  |
| `--accent`                           | 卡片格子 hover/键盘焦点底色；卡片导航钮 hover                        |
| `--muted-foreground`                 | 清除/日历图标钮色；卡片表头星期与导航钮                              |
| `--foreground`                       | 图标钮 hover 色；卡片视图标题文字                                    |
| `--border`                           | 弹层边框色；卡片表头底边                                             |
| `--radius`                           | 输入框与弹层圆角（`rounded-md` 派生）                                |

在任意容器上覆盖即得到作用域主题：

```html
<div style="--primary: oklch(0.55 0.18 260)">
  <TDatePicker v-model="date" />
</div>
```

::: tip 微前端环境
本组件为浮层组件，在 wujie 微前端 / Shadow DOM 沙箱下会自动适配传送目标与定位策略，详见[微前端与沙箱](/guide/micro-frontend)。
:::
