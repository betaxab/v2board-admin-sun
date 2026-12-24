import { tr } from '@/i18n'
import { http } from './client'
import { ADMIN_ENDPOINTS } from './endpoints'
import { adminUrl } from './request'

export type TrafficView = 'overview' | 'user_rank' | 'node_rank' | 'detail'

export interface TrafficNode {
  server_type: string | null
  server_id: number | null
  name: string | null
  node_name: string | null
}

interface Totals {
  u: string
  d: string
  actual_total: string
  billed_total: string | null
}

export interface TrafficRow extends Totals, Partial<TrafficNode> {
  id?: string
  record_at?: number
  server_rate?: string
  user_id?: number
  email?: string | null
  rank?: number
  share_percent?: string
}

export interface TrafficResult {
  view: TrafficView
  data: TrafficRow[]
  total: number
  nodes: TrafficNode[]
  summary: Totals
  meta: {
    user: { user_id: number; email: string | null } | null
    timezone: string
    range: '7d' | '30d' | 'custom'
    start_at: number
    end_at: number
    min_at: number
    today_at: number
    current: number
    pageSize: number
    sort: string
    direction: 'asc' | 'desc'
  }
}

export async function getNodeTraffic(filters: URLSearchParams, signal?: AbortSignal) {
  // 地址栏参数只允许进入这个接口支持的筛选字段，身份始终由请求头提供。
  const params: Record<string, string | number> = { include_nodes: 1 }
  for (const key of [
    'range', 'start_at', 'end_at', 'user_id', 'email', 'server_id', 'server_type',
    'server_rate', 'actual_min_gib', 'actual_max_gib', 'billed_min_gib', 'billed_max_gib',
    'view', 'current', 'pageSize', 'sort', 'direction',
  ]) {
    if (filters.has(key)) params[key] = filters.get(key)!
  }
  const { data } = await http.get<TrafficResult>(adminUrl(ADMIN_ENDPOINTS.stat.getNodeTraffic), {
    params,
    signal,
  })
  if (!data.meta || !data.summary || !Array.isArray(data.data) || !Array.isArray(data.nodes)) {
    throw new Error(tr('errors.invalidTrafficResponse'))
  }
  return data
}
