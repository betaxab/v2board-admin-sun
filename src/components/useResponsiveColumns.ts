import { useState } from 'react'
import { Grid } from 'antd'
import type { ColumnsState } from '@ant-design/pro-components/table'

type ColumnMap = Record<string, ColumnsState>

/** 手机端取消固定列，跨断点时保留用户设置的列顺序和显隐。 */
export function useResponsiveColumns(fixed: Record<string, 'left' | 'right'>) {
  const screens = Grid.useBreakpoint()
  const pinned = screens.md ?? window.matchMedia('(min-width: 768px)').matches

  function applyBreakpoint(columns: ColumnMap): ColumnMap {
    const next = { ...columns }
    for (const [key, side] of Object.entries(fixed)) {
      next[key] = { ...columns[key], fixed: pinned ? side : undefined }
    }
    return next
  }

  const [value, setValue] = useState(() => applyBreakpoint({}))
  const [previous, setPrevious] = useState(pinned)
  if (previous !== pinned) {
    setPrevious(pinned)
    setValue(applyBreakpoint(value))
  }

  return {
    value,
    defaultValue: applyBreakpoint({}),
    onChange(next: ColumnMap) {
      // ProTable 3 同步受控值时也会回调，并可能在 TableProvider 渲染期间执行。
      if (next !== value) queueMicrotask(() => setValue(next))
    },
  }
}
