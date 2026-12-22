import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import type { TrafficNode, TrafficView } from '@/api/nodeTraffic'

dayjs.extend(utc)
dayjs.extend(timezone)

export const views = {
  overview: '节点概览',
  user_rank: '用户排行',
  node_rank: '节点排行',
  detail: '每日明细',
}

export function availableViews(user: boolean, node: boolean): TrafficView[] {
  if (user && node) return ['detail']
  if (user) return ['detail', 'node_rank']
  if (node) return ['user_rank', 'detail']
  return ['overview']
}

export function nodeLabel(node: Partial<TrafficNode>) {
  if (!node.server_id) return '历史汇总'
  return [node.name || '已删除节点', node.server_type + ' #' + node.server_id, node.node_name]
    .filter(Boolean).join(' · ')
}

export const limits = {
  actual_min_gib: '实际下限',
  actual_max_gib: '实际上限',
  billed_min_gib: '计费下限',
  billed_max_gib: '计费上限',
}

export const advanced = { ...limits, server_rate: '倍率' }
export type AdvancedField = keyof typeof advanced
export const fields = Object.keys(advanced) as AdvancedField[]

export function setView(params: URLSearchParams, view: TrafficView) {
  const previous = params.get('view')
  if (previous !== view) {
    params.delete('sort')
    params.delete('direction')
  }
  if (view === 'overview') {
    params.delete('server_rate')
    params.delete('billed_min_gib')
    params.delete('billed_max_gib')
  }
  params.set('view', view)
  params.delete('current')
}

export function dateLabel(timestamp: number, zone: string) {
  return dayjs.unix(timestamp).tz(zone).format('YYYY-MM-DD')
}

// 保留服务端十进制字节和小数，不经 JS 浮点数转换。
export function hundredths(value: string) {
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole! + fraction.padEnd(2, '0'))
}

export function usage(bytes: string) {
  const value = hundredths(bytes)
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB']
  let unit = 0
  let scale = 1n
  while (value >= 102400n * scale && unit < units.length - 1) {
    unit++
    scale *= 1024n
  }
  const rounded = (value + scale / 2n) / scale
  return (rounded / 100n) + '.' + String(rounded % 100n).padStart(2, '0') + ' ' + units[unit]
}
