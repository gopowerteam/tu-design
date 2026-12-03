/** 面包屑项 */
export interface BreadcrumbItem {
  /** 显示文本 */
  label: string;
  /** 点击时经 select 事件抛出的值；携带即为可点击项，缺省渲染为当前页（aria-current="page"） */
  value?: string;
  /** 置灰不可点击（仅携带 value 的项生效） */
  disabled?: boolean;
}
