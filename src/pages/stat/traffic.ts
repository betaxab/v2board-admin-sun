import { localized, tr } from '@/i18n'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import type { TrafficNode, TrafficView } from '@/api/nodeTraffic'

dayjs.extend(utc)
dayjs.extend(timezone)

export const getViews = localized(() => ({
  overview: tr('traffic.nodeOverview'),
  user_rank: tr('traffic.userRanking'),
  node_rank: tr('traffic.nodeRanking'),
  detail: tr('traffic.dailyDetails'),
}))

export function availableViews(user: boolean, node: boolean): TrafficView[] {
  if (user && node) return ['detail']
  if (user) return ['detail', 'node_rank']
  if (node) return ['user_rank', 'detail']
  return ['overview']
}

export function nodeLabel(node: Partial<TrafficNode>) {
  if (!node.server_id) return tr('traffic.historicalTotals')
  return [node.name || tr('traffic.deletedNode'), node.server_type + ' #' + node.server_id, node.node_name]
    .filter(Boolean).join(' · ')
}

export const getLimits = localized(() => ({
  actual_min_gib: tr('traffic.actualMin'),
  actual_max_gib: tr('traffic.actualMax'),
  billed_min_gib: tr('traffic.billedMin'),
  billed_max_gib: tr('traffic.billedMax'),
}))

export const getAdvanced = localized(() => ({ ...getLimits(), server_rate: tr('common.multiplier') }))
export type AdvancedField = keyof ReturnType<typeof getAdvanced>
export const fields = Object.keys(getAdvanced()) as AdvancedField[]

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
  const units = ['units.B', 'units.KiB', 'units.MiB', 'units.GiB', 'units.TiB', 'units.PiB'] as const
  let unit = 0
  let scale = 1n
  while (value >= 102400n * scale && unit < units.length - 1) {
    unit++
    scale *= 1024n
  }
  const rounded = (value + scale / 2n) / scale
  return tr('units.withUnit', {
    amount: (rounded / 100n) + '.' + String(rounded % 100n).padStart(2, '0'),
    unit: tr(units[unit]!),
  })
}
