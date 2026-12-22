<template>
  <div class="flex flex-col items-center gap-3">
    <div class="flex flex-wrap items-center justify-center gap-3">
      <TBadge>Default</TBadge>
      <TBadge variant="secondary">Secondary</TBadge>
      <TBadge variant="destructive">Destructive</TBadge>
      <TBadge variant="success">Success</TBadge>
      <TBadge variant="warning">Warning</TBadge>
      <TBadge variant="outline">Outline</TBadge>
    </div>
    <p class="text-xs text-muted-foreground">
      六种变体：default / secondary / destructive / success / warning / outline
    </p>
  </div>
</template>
