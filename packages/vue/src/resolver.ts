/**
 * unplugin-vue-components 专用 Resolver：
 * 消费者配置后可在模板中直接使用 <TButton> / <t-button>，无需手动 import。
 *
 * 采用白名单而非裸 /^T[A-Z]/ 正则，避免误捕 Vue 内置组件
 * （Transition/Teleport 等 T 开头名称会被 slice(1) 解析成错误导入）。
 * 白名单与 index.ts 的组件导出保持同步（resolver.test.ts 强制校验）。
 */
export const COMPONENT_NAMES = [
  "Alert",
  "AlertDialog",
  "Avatar",
  "AvatarGroup",
  "Badge",
  "Breadcrumb",
  "Button",
  "Calendar",
  "Card",
  "Cascader",
  "Checkbox",
  "ContextMenu",
  "CurrencyInput",
  "DatePicker",
  "DateRangePicker",
  "Descriptions",
  "Dialog",
  "Drawer",
  "DropdownMenu",
  "Empty",
  "Form",
  "FormControl",
  "FormDescription",
  "FormField",
  "FormItem",
  "FormLabel",
  "FormMessage",
  "FormRender",
  "FormSubscribe",
  "Input",
  "Label",
  "MonthPicker",
  "NumberInput",
  "PasswordInput",
  "PinInput",
  "Popconfirm",
  "Popover",
  "Progress",
  "RadioGroup",
  "Select",
  "Separator",
  "Skeleton",
  "Slider",
  "Slot",
  "Spin",
  "Switch",
  "TableDrillDown",
  "TablePagination",
  "TableRender",
  "Tabs",
  "Textarea",
  "Timeline",
  "ToastProvider",
  "TreeSelect",
  "Tooltip",
  "TuDesignProvider",
  "WeekPicker",
  "YearPicker",
] as const;

/** 结构兼容 unplugin-vue-components 的 ComponentResolveResult，无需依赖其类型 */
export interface ComponentResolveResult {
  name: string;
  from: string;
}

export type ComponentResolver = (name: string) => ComponentResolveResult | undefined;

/**
 * 创建 unplugin-vue-components 的自动导入 Resolver：T 前缀（PascalCase）且命中
 * 白名单的组件名（如 TButton）被解析为对应库导出；其余名称返回 undefined
 * 交由后续 Resolver 或默认流程处理。
 * @returns Resolver 函数（组件名到导入描述的映射）
 */
export function TuDesignResolver(): ComponentResolver {
  return (name) => {
    if (!/^T[A-Z]/.test(name)) return;
    const partial = name.slice(1);
    if (!(COMPONENT_NAMES as readonly string[]).includes(partial)) return;
    return { name: partial, from: "@tu-design/vue" };
  };
}
