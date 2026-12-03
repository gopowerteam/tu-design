---
title: Breadcrumb 面包屑
description: 面包屑导航，展示层级路径。
---

# Breadcrumb

面包屑导航，展示层级路径。`items` 数据驱动，携带 `value` 的项渲染为可点击按钮，缺省项为当前页。

安装：

```bash
npx @tu-design/cli add breadcrumb
```

## 基础用法

数组顺序即渲染顺序；无 `value` 的项（约定置于末位）渲染为当前页（`aria-current="page"`），项间以 ChevronRight 图标分隔：

<DemoPreview file="breadcrumb/BreadcrumbDemo.vue" />

## 可点击项与置灰

携带 `value` 的项渲染为按钮，点击触发 `select` 事件（载荷为该项的 `value` 与原始项对象）；`disabled: true` 的项置灰且不可点击：

<DemoPreview file="breadcrumb/BreadcrumbSelect.vue" />

## 组件结构

Breadcrumb 为单组件、纯实现（不依赖 Ark UI）：`nav[aria-label]` → `ol` → 项 `li` 与分隔 `li` 交替；分隔符 `aria-hidden` 不进无障碍树。与 shadcn 组合式（Breadcrumb/BreadcrumbItem/…）不同，本组件采用 items 数组形态（对齐 Tabs 范式），层级数据（如下钻导航栈）可直接映射为 items。

## API

### Props

| Prop        | 类型               | 默认值         | 说明                             |
| ----------- | ------------------ | -------------- | -------------------------------- |
| `items`     | `BreadcrumbItem[]` | —（必填）      | 面包屑项序列，渲染顺序即数组顺序 |
| `ariaLabel` | `string`           | `'Breadcrumb'` | nav 元素的 `aria-label`          |
| `class`     | `string`           | —              | 追加/覆盖样式（经 `cn` 合并）    |

### BreadcrumbItem

| 字段       | 类型      | 说明                                                       |
| ---------- | --------- | ---------------------------------------------------------- |
| `label`    | `string`  | 显示文本                                                   |
| `value`    | `string`  | 点击时经 `select` 事件抛出；携带即为可点击项，缺省为当前页 |
| `disabled` | `boolean` | 置灰不可点击（仅携带 `value` 的项生效）                    |

### Events

| 事件     | 载荷                                    | 说明                 |
| -------- | --------------------------------------- | -------------------- |
| `select` | `(value: string, item: BreadcrumbItem)` | 可点击项被点击时触发 |

### Slots

Breadcrumb 不声明自定义插槽。

## 主题定制

Breadcrumb 样式由以下 CSS 变量驱动（完整机制见[主题](/guide/theming)）：

| 变量                 | 用途                      |
| -------------------- | ------------------------- |
| `--muted-foreground` | 可点击项与分隔符的默认色  |
| `--foreground`       | 当前页文本与悬停高亮色    |
| `--ring`             | 键盘 focus-visible 焦点环 |

在任意容器上覆盖即得到作用域主题：

```html
<div style="--muted-foreground: oklch(0.55 0.02 260)">
  <TBreadcrumb :items="items" />
</div>
```
