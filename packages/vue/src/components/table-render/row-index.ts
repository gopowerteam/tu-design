/** 任意结构的数据行（弱类型容器，字段由调用方决定） */
export type RowRecord = Record<string, unknown>;

/** 行扫描开关：索引/查重/缺失计数均可按需裁剪（未启用时零遍历） */
export interface ScanOptions {
  withIndex: boolean;
  withDuplicates: boolean;
  /** 是否统计缺 key 行数，默认 false（只有树形严格校验需要） */
  withMissing?: boolean;
}

/** 行扫描结果：`index` 永不为 undefined（关闭时为空 Map） */
export interface ScanResult<T> {
  index: Map<string, T>;
  duplicates: string[];
  /** rowKey 已配置时，值为空（null/undefined/空白字符串）的行数 */
  missing: number;
}

/**
 * rowKey 字段值是否有效：非 null/undefined，且非空白字符串
 * @param value - rowKey 字段值
 * @returns 是否可作为行标识
 */
export function hasRowKeyValue(value: unknown): boolean {
  return (
    value !== undefined && value !== null && !(typeof value === "string" && value.trim() === "")
  );
}

/**
 * 行主键 → 行标识字符串（行身份单一权威）
 *
 * 仅当 rowKey 已配置且记录字段有效时取 `String(value)`；
 * 否则退化为 `index-${index}`；树形子行追加父行 id 前缀 `${parentId}.index-${index}`，
 * 避免不同父行/根行共用 `index-N`。
 * @param record - 行记录
 * @param key - rowKey 字段名；未配置时为空
 * @param index - 行索引（根数据下标或父行内的子行下标）
 * @param parentId - 父行 id；根行为 undefined
 * @returns 行标识字符串
 */
export function toRowId(
  record: RowRecord,
  key: string | undefined,
  index: number,
  parentId?: string,
): string {
  const value = key ? record[key] : undefined;
  if (hasRowKeyValue(value)) return String(value);
  const own = `index-${index}`;
  return parentId === undefined ? own : `${parentId}.${own}`;
}

/**
 * 单遍 DFS 扫描数据窗口：建立 id → 行索引并按批查重
 *
 * 递归条件只看记录上的 childrenKey 是否为数组（与 tree 开关无关，故树形子行也纳入）；
 * 索引与查重**只收纳非空 rowKey 值**——缺字段记录不生成 `index-N` 索引键、不参与查重，
 * 避免 DFS 下兜底键相撞造成的假重复。索引为后写覆盖，duplicates 批内去重且保持首次发现序。
 * @param rows - 数据窗口（当前页/当前数据源）
 * @param key - rowKey 字段名；未配置时索引与查重均为空
 * @param childrenKey - 子行字段名
 * @param options - 索引/查重/缺失计数开关
 * @returns 行索引、重复 id 列表与缺失计数（跨调用无残留）
 */
export function scanRows<T extends RowRecord>(
  rows: readonly T[],
  key: string | undefined,
  childrenKey: string,
  options: ScanOptions,
): ScanResult<T> {
  const withMissing = options.withMissing === true;
  // 三项全关是合法的零消费场景（例如未启用选择/查重/树形校验）：
  // 直接返回，避免对全量数据做无意义 DFS。
  if (!options.withIndex && !options.withDuplicates && !withMissing) {
    return { index: new Map(), duplicates: [], missing: 0 };
  }

  const index = new Map<string, T>();
  const duplicates: string[] = [];
  // 查重去重集合；withIndex 时可直接用 index 判重，无需再维护 seen。
  const duplicateSet = options.withDuplicates ? new Set<string>() : undefined;
  const seen = options.withDuplicates && !options.withIndex ? new Set<string>() : undefined;
  let missing = 0;

  function visit(list: readonly T[]) {
    for (const record of list) {
      const value = key ? record[key] : undefined;
      if (hasRowKeyValue(value)) {
        const id = String(value);
        if (options.withIndex) {
          if (options.withDuplicates && index.has(id) && !duplicateSet!.has(id)) {
            duplicateSet!.add(id);
            duplicates.push(id);
          }
          index.set(id, record);
        } else if (options.withDuplicates) {
          if (seen!.has(id)) {
            if (!duplicateSet!.has(id)) {
              duplicateSet!.add(id);
              duplicates.push(id);
            }
          } else {
            seen!.add(id);
          }
        }
      } else if (key && withMissing) {
        missing++;
      }
      const children = record[childrenKey];
      if (Array.isArray(children)) visit(children as readonly T[]);
    }
  }

  visit(rows);
  return { index, duplicates, missing };
}
