import {
  parseDate,
  parseDateTime,
  toCalendarDate,
  toCalendarDateTime,
  type DateValue,
} from "@internationalized/date";
import type { InjectionKey } from "vue";

/**
 * 日期家族共享模块：ISO 值域解析（日期/月/年/区间/时间粒度）与日历样式常量。
 * 供 DatePicker / DateRangePicker 及后续变体（Month/Year/WeekPicker）复用。
 */

/**
 * TCalendar 双形态标记：Picker 在 setup 里 provide(true)，
 * 弹层内的 TCalendar 检测到宿主即保持「纯卡片内核」（embedded 内嵌形态，不自建 Root）；
 * 独立使用时 inject 落到 fallback false → 自建 Root（standalone 独立形态，恒开）。
 */
export const CALENDAR_IN_PICKER: InjectionKey<boolean> = Symbol("tu-calendar-in-picker");

/** ISO 日期串格式（yyyy-MM-dd）：日期家族公开值域的基础格式 */
export type IsoDate = string;

/** 时间粒度：day=仅日期，minute=精确到分钟，second=精确到秒 */
export type DatePickerGranularity = "day" | "minute" | "second";

/** 时间列选择值（24 小时制） */
export interface TimeParts {
  hour: number;
  minute: number;
  second: number;
}

/**
 * 日期选择器 Ark ids 全量覆盖 part 列表：含本库不渲染的 monthSelect/yearSelect，
 * 供单值 PickerShell 与 DateRangePicker 共享（规避 wujie 下缺省冒号 id 触发刷屏）。
 */
export const PICKER_OVERLAY_ID_PARTS = [
  "root",
  "content",
  "clearTrigger",
  "control",
  "trigger",
  "positioner",
  "monthSelect",
  "yearSelect",
] as const;

/**
 * zag 按 locale 分隔符清洗键入字符（zh-CN 为 "/"），解析前统一归一为 "-"。
 * @param raw - 原始键入文本
 * @returns 去除首尾空白并把 "/" 归一为 "-" 后的文本
 */
function normalizeSeparators(raw: string): string {
  return raw.trim().replace(/\//g, "-");
}

/**
 * 数字补零为两位字符串（月份/日期/时分秒）。
 * @param value - 待补零数字
 * @returns 至少两位的十进制字符串
 */
function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * 日期输入归一（input 捕获阶段）：把输入的 "-" 分隔符替换为 locale 分隔符 "/"，
 * 避免 zag 按 locale 清洗字符时剔除 "-"；替换等长并恢复原光标区间。
 * @param event - input 事件（target 为文本输入框）
 */
export function normalizeDateInputSeparator(event: Event): void {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.value.includes("-")) return;
  const start = input.selectionStart;
  const end = input.selectionEnd;
  input.value = input.value.replace(/-/g, "/");
  if (start !== null && end !== null) input.setSelectionRange(start, end);
}

/**
 * "yyyy-MM-dd" → DateValue（@internationalized/date 纯日历解析，无时区参与）。
 * 兼容 "/" 分隔（zag 键入清洗路径，如 "2026/10/09"），归一后做严格 ISO 校验；
 * 非法/非补零（如 "abc"、"2026-2-3"）返回 undefined，由调用方忽略。
 * @param raw - 待解析的日期文本
 * @returns 解析成功返回对应 DateValue；非法/非补零输入返回 undefined
 */
export function parseIsoDate(raw: string): DateValue | undefined {
  const normalized = normalizeSeparators(raw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return undefined;
  try {
    return parseDate(normalized);
  } catch {
    return undefined;
  }
}

/**
 * DateValue → "yyyy-MM-dd"（CalendarDate.toString 原生 ISO 输出）。
 * @param date - 目标日期
 * @returns ISO "yyyy-MM-dd" 格式日期串
 */
export function formatIsoDate(date: DateValue): string {
  return date.toString();
}

/**
 * DateValue → 按粒度输出的 ISO 字符串（day: yyyy-MM-dd；minute: yyyy-MM-ddTHH:mm；
 * second: yyyy-MM-ddTHH:mm:ss）。CalendarDate 无时间字段时按 00:00[:00] 补零。
 * @param date - 目标日期/日期时间
 * @param granularity - 输出时间粒度，默认 day
 * @returns 对应粒度的 ISO 值域字符串
 */
export function formatIsoDateTime(
  date: DateValue,
  granularity: DatePickerGranularity = "day",
): string {
  const dayPart = `${String(date.year).padStart(4, "0")}-${pad2(date.month)}-${pad2(date.day)}`;
  if (granularity === "day") return dayPart;
  const hour = "hour" in date ? date.hour : 0;
  const minute = "hour" in date ? date.minute : 0;
  const minutePart = `${dayPart}T${pad2(hour)}:${pad2(minute)}`;
  if (granularity === "minute") return minutePart;
  const second = "hour" in date ? date.second : 0;
  return `${minutePart}:${pad2(second)}`;
}

/**
 * ISO 日期/日期时间文本 → DateValue，按粒度解析并归一。
 * 兼容 "/" 日期分隔与 T/空格 时间分隔；仅日期输入始终返回 CalendarDate（保留 Ark
 * preserveTime 语义）；含时间输入按粒度补零/截断（minute 丢弃秒，second 缺秒补 00）。
 * @param raw - 待解析文本，如 "2026-10-09"、"2026/10/09 10:30"、"2026-10-09T10:30:45"
 * @param granularity - 解析粒度，默认 day（day 忽略时间部分）
 * @returns 解析成功返回 DateValue；非法/非补零输入返回 undefined
 */
export function parseIsoDateTime(
  raw: string,
  granularity: DatePickerGranularity = "day",
): DateValue | undefined {
  const normalized = normalizeSeparators(raw);
  const matched = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(normalized);
  if (!matched) return undefined;
  const [, datePart, hourPart, minutePart, secondPart] = matched;
  try {
    // 先校验日历日期（含 2 月 30 日等非法日期拦截），非法时直接落 catch
    const date = parseDate(datePart!);
    if (!hourPart || !minutePart || granularity === "day") return date;
    const second = granularity === "second" && secondPart ? secondPart : "00";
    const canonical = `${datePart}T${hourPart}:${minutePart}:${second}`;
    return parseDateTime(canonical);
  } catch {
    return undefined;
  }
}

/**
 * 时间粒度区间解析：逐侧 parseIsoDateTime，按完整日期时间排序（start ≤ end）。
 * @param raw - [起, 止] 文本二元组，可为 null 或 undefined
 * @param granularity - 解析粒度，默认 day
 * @returns 有序 [start, end]；空输入或任一侧非法返回 undefined
 */
export function parseIsoDateTimeRange(
  raw: [string, string] | null | undefined,
  granularity: DatePickerGranularity = "day",
): [DateValue, DateValue] | undefined {
  if (!raw) return undefined;
  const start = parseIsoDateTime(raw[0] ?? "", granularity);
  const end = parseIsoDateTime(raw[1] ?? "", granularity);
  if (!start || !end) return undefined;
  const ordered = toCalendarDateTime(start).compare(toCalendarDateTime(end)) <= 0;
  return ordered ? [start, end] : [end, start];
}

/**
 * 时间粒度区间格式化：把有序 [start, end] 转为公开字符串元组。
 * @param range - 区间日期值二元组，可为 null 或 undefined
 * @param granularity - 输出粒度，默认 day
 * @returns 对应粒度的 [start, end] 字符串元组；空输入返回 null
 */
export function formatIsoDateTimeRange(
  range: readonly [DateValue, DateValue] | null | undefined,
  granularity: DatePickerGranularity = "day",
): [string, string] | null {
  if (!range) return null;
  return [formatIsoDateTime(range[0], granularity), formatIsoDateTime(range[1], granularity)];
}

/**
 * min/max 边界解析：纯日期边界在时间粒度下按边语义展开（min=当日 00:00:00.000，
 * max=当日 23:59:59.999）；显式带时间的边界保留精确时间。
 * @param raw - 边界文本（日期或日期时间）
 * @param granularity - 选择器粒度
 * @param edge - 边界语义：min=下界，max=上界
 * @returns 约束用边界 DateValue；非法输入返回 undefined
 */
export function parseIsoDateTimeBoundary(
  raw: string,
  granularity: DatePickerGranularity,
  edge: "min" | "max",
): DateValue | undefined {
  const parsed = parseIsoDateTime(raw, granularity);
  if (!parsed) return undefined;
  if (granularity === "day" || "hour" in parsed) return parsed;
  const base = toCalendarDateTime(parsed);
  if (edge === "min") {
    return base.set({ hour: 0, minute: 0, second: 0, millisecond: 0 });
  }
  return base.set({ hour: 23, minute: 59, second: 59, millisecond: 999 });
}

/**
 * 生成传给 Ark 日期网格的日期级边界：min 取当日 00:00:00.000、max 取当日
 * 23:59:59.999，避免带时间值的选中态在同日边界被 Ark 误判越界（Ark 仅按日期约束
 * 格点，时间边界由本模块 constrainDateTime 保证）。
 * @param date - 业务边界 DateValue
 * @param edge - 边界语义：min/max
 * @returns 用于 Ark props 的日期级 CalendarDateTime 边界
 */
export function toDateBoundary(date: DateValue, edge: "min" | "max"): DateValue {
  const base = toCalendarDateTime(date);
  if (edge === "min") {
    return base.set({ hour: 0, minute: 0, second: 0, millisecond: 0 });
  }
  return base.set({ hour: 23, minute: 59, second: 59, millisecond: 999 });
}

/**
 * 完整日期时间约束：同时比较日期与时间，低于 min 返回 min，高于 max 返回 max。
 * 用于弥补 Ark constrainValue 仅保留日期的限制（min/max 时间边界由 wrapper 严格保证）。
 * @param date - 待约束值
 * @param min - 下界（可选）
 * @param max - 上界（可选）
 * @returns 约束后的值（越界时返回对应边界）
 */
export function constrainDateTime(date: DateValue, min?: DateValue, max?: DateValue): DateValue {
  const comparable = toCalendarDateTime(date);
  if (min && comparable.compare(toCalendarDateTime(min)) < 0) return min;
  if (max && comparable.compare(toCalendarDateTime(max)) > 0) return max;
  return date;
}

/**
 * 读取 DateValue 的时间部分；CalendarDate 无时间字段时按 00:00:00 返回。
 * @param date - 目标值，可为空
 * @returns 24 小时制时分秒
 */
export function readTimeParts(date: DateValue | null | undefined): TimeParts {
  if (!date || !("hour" in date)) return { hour: 0, minute: 0, second: 0 };
  return { hour: date.hour, minute: date.minute, second: date.second };
}

/**
 * 把时间部分写到 DateValue 上生成 CalendarDateTime；minute 粒度秒归 0，
 * second 粒度毫秒归 0；day 粒度原样返回。
 * @param date - 原日期/日期时间
 * @param time - 目标时分秒
 * @param granularity - 时间粒度
 * @returns 应用时间后的 DateValue
 */
export function applyTime(
  date: DateValue,
  time: TimeParts,
  granularity: DatePickerGranularity,
): DateValue {
  if (granularity === "day") return date;
  const base = toCalendarDateTime(date);
  return base.set({
    hour: time.hour,
    minute: time.minute,
    second: granularity === "second" ? time.second : 0,
    millisecond: 0,
  });
}

/**
 * 去除时间部分，仅保留日历日期（Ark 日历格点以日期为语义，避免 DateTime 值的
 * 时间分量污染格点值/data-value 与 preserveTime 结果）。
 * @param date - 日期或日期时间值
 * @returns 日期级 CalendarDate（原本即日期时原样返回）
 */
export function stripTime(date: DateValue): DateValue {
  return "hour" in date ? toCalendarDate(date) : date;
}

/**
 * "yyyy-MM" → DateValue（锚定 1 日）；非法/非补零返回 undefined。
 * @param raw - 待解析的月份文本
 * @returns 解析成功返回锚定 1 日的 DateValue；非法输入返回 undefined
 */
export function parseIsoMonth(raw: string): DateValue | undefined {
  const normalized = normalizeSeparators(raw);
  if (!/^\d{4}-\d{2}$/.test(normalized)) return undefined;
  try {
    return parseDate(`${normalized}-01`);
  } catch {
    return undefined;
  }
}

/**
 * DateValue → "yyyy-MM"（不能走 toString()，会带 day）。
 * @param date - 目标日期
 * @returns 补零的 "yyyy-MM" 格式月份串
 */
export function formatIsoMonth(date: DateValue): string {
  return `${date.year}-${String(date.month).padStart(2, "0")}`;
}

/**
 * "yyyy" → DateValue（锚定 1 月 1 日）；非四位年份返回 undefined。
 * @param raw - 待解析的年份文本
 * @returns 解析成功返回锚定 1 月 1 日的 DateValue；非法输入返回 undefined
 */
export function parseIsoYear(raw: string): DateValue | undefined {
  const normalized = normalizeSeparators(raw);
  if (!/^\d{4}$/.test(normalized)) return undefined;
  try {
    return parseDate(`${normalized}-01-01`);
  } catch {
    return undefined;
  }
}

/**
 * DateValue → "yyyy"。
 * @param date - 目标日期
 * @returns 四位年份串
 */
export function formatIsoYear(date: DateValue): string {
  return String(date.year);
}

// —— 周粒度换算（WeekPicker 复用）：不引入新依赖，纯日历计算 ——

/**
 * locale 周起点（1=周一 … 7=周日，ISO 语义）。
 * 取 Intl.Locale.weekInfo.firstDay（Node ≥ 22 / 现代浏览器可用），异常兜底周一。
 * @param locale - BCP 47 语言标签（如 "zh-CN"、"en-US"）
 * @returns 该 locale 的周起点序号（1=周一 … 7=周日）；异常时兜底 1（周一）
 */
function localeFirstDay(locale: string): number {
  try {
    const info = (new Intl.Locale(locale) as Intl.Locale & { weekInfo?: { firstDay?: number } })
      .weekInfo;
    if (info?.firstDay && info.firstDay >= 1 && info.firstDay <= 7) return info.firstDay;
  } catch {
    // 非法 locale 落兜底
  }
  return 1;
}

/**
 * DateValue → 周起点（跟随 locale；zh-CN 周一起始、en-US 周日起始）。
 * @param date - 目标日期
 * @param locale - BCP 47 语言标签，决定每周起始日
 * @returns 该日期所在周的起点日期
 */
export function weekStartOf(date: DateValue, locale = "zh-CN"): DateValue {
  // 纯公历星期计算：ISO 日期 → UTC Date 的 getUTCDay（0=周日…6=周六），无时区歧义
  const utcDay = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
  const firstDayIndex = localeFirstDay(locale) % 7; // 归一为 0=周日…6=周六
  const diff = (utcDay - firstDayIndex + 7) % 7;
  return diff === 0 ? date : date.subtract({ days: diff });
}

/**
 * DateValue → 周终点（= 周起点 + 6 天）。
 * @param date - 目标日期
 * @param locale - BCP 47 语言标签，决定每周起始日
 * @returns 该日期所在周的终点日期
 */
export function weekEndOf(date: DateValue, locale = "zh-CN"): DateValue {
  return weekStartOf(date, locale).add({ days: 6 });
}

/**
 * 两日期是否同属一周（跟随 locale）。
 * @param a - 待比较的第一个日期
 * @param b - 待比较的第二个日期
 * @param locale - BCP 47 语言标签，决定每周起始日
 * @returns 两日期同属一周时返回 true，否则返回 false
 */
export function isSameWeek(a: DateValue, b: DateValue, locale = "zh-CN"): boolean {
  return weekStartOf(a, locale).compare(weekStartOf(b, locale)) === 0;
}

/**
 * DateValue → "yyyy-MM-dd ~ yyyy-MM-dd"（所在周区间，输入框回显用）。
 * @param date - 目标日期
 * @param locale - BCP 47 语言标签，决定每周起始日
 * @returns 形如 "yyyy-MM-dd ~ yyyy-MM-dd" 的周区间串
 */
export function formatIsoWeek(date: DateValue, locale = "zh-CN"): string {
  return `${formatIsoDate(weekStartOf(date, locale))} ~ ${formatIsoDate(weekEndOf(date, locale))}`;
}

/**
 * 区间解析：逐侧 parseIsoDate + 顺序归一（start ≤ end）；null / 任一侧非法返回 undefined。
 * @param raw - [起, 止] 文本二元组，可为 null 或 undefined
 * @returns 顺序归一后的 [start, end]；输入为空或任一侧非法时返回 undefined
 */
export function parseIsoRange(
  raw: [string, string] | null | undefined,
): [DateValue, DateValue] | undefined {
  if (!raw) return undefined;
  const start = parseIsoDate(raw[0] ?? "");
  const end = parseIsoDate(raw[1] ?? "");
  if (!start || !end) return undefined;
  return start.compare(end) <= 0 ? [start, end] : [end, start];
}

// —— 输入框侧共享样式常量（Control 容器与触发钮；卡片视觉见 calendar/CalendarBody）——

export const controlCls =
  "border-input flex h-9 w-full items-center overflow-hidden rounded-md border bg-transparent shadow-xs transition-[color,box-shadow] outline-none focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px] data-invalid:border-destructive data-invalid:ring-destructive/20 data-invalid:ring-[3px]";
export const iconBtnCls =
  "text-muted-foreground/70 hover:text-foreground flex h-full w-8 shrink-0 items-center justify-center outline-none disabled:cursor-not-allowed disabled:opacity-30";
