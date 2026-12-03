<script setup lang="ts">
import { cn } from "@/lib/utils";
import ChevronIcon from "../icon-shared/ChevronIcon.vue";
import type { BreadcrumbItem } from "./types";

interface Props {
  /** 面包屑项序列，渲染顺序即数组顺序；无 value 的项渲染为当前页（约定置于末位） */
  items: BreadcrumbItem[];
  /** nav 元素的 aria-label */
  ariaLabel?: string;
  class?: string;
}

const props = withDefaults(defineProps<Props>(), { ariaLabel: "Breadcrumb" });

const emit = defineEmits<{
  /** 可点击项被点击；载荷为该项的 value 与原始项对象 */
  select: [value: string, item: BreadcrumbItem];
}>();
</script>

<template>
  <nav :aria-label="props.ariaLabel" :class="cn('flex', props.class)">
    <ol
      class="text-muted-foreground flex flex-wrap items-center gap-1.5 break-words text-sm sm:gap-2"
    >
      <template v-for="(item, index) in props.items" :key="item.value ?? index">
        <li v-if="index > 0" aria-hidden="true" class="text-muted-foreground/70">
          <ChevronIcon class="size-3.5" />
        </li>
        <li class="inline-flex items-center">
          <button
            v-if="item.value !== undefined"
            type="button"
            class="focus-visible:ring-ring/50 hover:text-foreground cursor-pointer rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50"
            :disabled="item.disabled === true"
            @click="emit('select', item.value, item)"
          >
            {{ item.label }}
          </button>
          <span v-else aria-current="page" class="text-foreground font-normal">
            {{ item.label }}
          </span>
        </li>
      </template>
    </ol>
  </nav>
</template>
