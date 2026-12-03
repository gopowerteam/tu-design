<template>
  <div class="flex w-full max-w-md flex-col gap-6">
    <div class="space-y-1">
      <p class="text-sm font-medium leading-none">基础用法</p>
      <p class="text-xs text-muted-foreground">
        末项无 <code>value</code>，渲染为当前页（<code>aria-current="page"</code>），其余项以
        ChevronRight 分隔。
      </p>
    </div>
    <TBreadcrumb
      :items="[
        { label: '首页', value: 'home' },
        { label: '组件', value: 'components' },
        { label: '面包屑' },
      ]"
    />
  </div>
</template>
