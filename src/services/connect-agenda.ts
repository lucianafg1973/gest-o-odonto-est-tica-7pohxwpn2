/**
 * FASE 2 — LFG Connect AI · service da AGENDA DO SISTEMA (coleção appointments)
 *
 * - AgendaTab lê os compromissos REAIS (getAppointments) + horários livres
 *   calculados de connect_schedule_config / connect_schedule_blocks;
 * - O Simulador chama as rotas do hook connect_agenda.js com
 *   `simulacao: true` — nada é gravado nos dados reais.
 */
import { pb } from '@/lib/pocketbase/client'
import { getAppointments, type AppointmentRecord } from '@/services/appointments'
import type { ConnectScheduleConfig, ConnectScheduleBlock } from '@/services/connect'

export interface SlotLivre {
  start: string // 'HH:MM'
  end: string // 'HH:MM'
}

export interface DiaAgenda {
  iso: string // 'YYYY-MM-DD'
  weekday: number // 0=dom … 6=sáb
  janelas: SlotLivre[] // expediente (após almoço/bloqueios)
  livres: SlotLivre[] // expediente menos compromissos
}

export interface LivresResponse {
  ok: boolean
  dias: DiaAgenda[]
}

export interface OpcoesPorDia {
  date: string
  weekday: number
  horarios: string[]
}

const DIAS_LABEL = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export function diaSemanaLabel(wd: number): string {
  return DIAS_LABEL[wd] || ''
}

function toMin(hhmm: string): number {
  const [h, m] = String(hhmm || '0:0')
    .split(':')
    .map(Number)
  return (h || 0) * 60 + (m || 0)
}

function toHHMM(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function fmtDataBR(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

export function somarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function hojeISO(): string {
  return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10)
}

export function diaSemanaDe(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay()
}

/** Compromissos que ocupam horário (não cancelados, não all-day, com hora). */
export function isCompromissoOcupante(a: AppointmentRecord): boolean {
  return a.status !== 'cancelado' && !a.is_all_day && !!a.start_time && !!a.end_time
}

/**
 * Calcula os dias com janelas/livres — mesma lógica do hook connect_agenda.js,
 * no cliente, para pintar a grade. Horário excepcional substitui o expediente;
 * bloqueio sem horário (férias/feriado/viagem) fecha o dia inteiro.
 */
export async function getAgendaLivre(opts: {
  fromIso: string
  dias: number
  unit?: string
  appointments?: AppointmentRecord[] // opcional: reusa lista já carregada
}): Promise<LivresResponse> {
  const { fromIso, dias, unit } = opts
  const filtro = [`clinic = 'lfg'`]
  if (unit) filtro.push(`unit = "${unit}"`)
  let configs: ConnectScheduleConfig[] = []
  try {
    configs = (await pb.collection('connect_schedule_config').getFullList({
      filter: filtro.join(' && '),
      sort: 'weekday',
    })) as unknown as ConnectScheduleConfig[]
  } catch {
    configs = []
  }
  let blocos: ConnectScheduleBlock[] = []
  try {
    blocos = (await pb.collection('connect_schedule_blocks').getFullList({
      filter: 'active = true',
    })) as unknown as ConnectScheduleBlock[]
  } catch {
    blocos = []
  }

  const appts =
    opts.appointments ||
    (await getAppointments({
      filter: `date >= "${fromIso} 00:00:00" && date <= "${somarDias(fromIso, dias - 1)} 23:59:59"`,
      sort: 'date,start_time',
    }))

  const porDia: Record<string, AppointmentRecord[]> = {}
  for (const a of appts) {
    const iso = String(a.date || '').slice(0, 10)
    if (!porDia[iso]) porDia[iso] = []
    porDia[iso].push(a)
  }

  const out: DiaAgenda[] = []
  for (let i = 0; i < dias; i++) {
    const iso = somarDias(fromIso, i)
    const wd = diaSemanaDe(iso)
    let janelas: SlotLivre[] = []
    for (const c of configs) {
      if (Number(c.weekday) !== wd) continue
      const ini = toMin(c.start_time)
      const fim = toMin(c.end_time)
      if (c.lunch_start && c.lunch_end) {
        const li = toMin(c.lunch_start)
        const lf = toMin(c.lunch_end)
        if (li > ini) janelas.push({ start: toHHMM(ini), end: toHHMM(li) })
        if (lf < fim) janelas.push({ start: toHHMM(lf), end: toHHMM(fim) })
      } else {
        janelas.push({ start: toHHMM(ini), end: toHHMM(fim) })
      }
    }
    // Bloqueios e horários excepcionais
    let bloqueadoDiaInteiro = false
    let excepcional: SlotLivre | null = null
    for (const bl of blocos) {
      const bIni = String(bl.date_start).slice(0, 10)
      const bFim = String(bl.date_end || bl.date_start).slice(0, 10)
      if (iso < bIni || iso > bFim) continue
      if (bl.kind === 'horario_excepcional') {
        excepcional = { start: toHHMM(toMin(bl.start_time)), end: toHHMM(toMin(bl.end_time)) }
        continue
      }
      if (!bl.start_time || !bl.end_time) bloqueadoDiaInteiro = true
      else {
        const bs = toMin(bl.start_time)
        const be = toMin(bl.end_time)
        const novas: SlotLivre[] = []
        for (const w of janelas) {
          if (be <= toMin(w.start) || bs >= toMin(w.end)) {
            novas.push(w)
            continue
          }
          if (bs > toMin(w.start)) novas.push({ start: w.start, end: toHHMM(bs) })
          if (be < toMin(w.end)) novas.push({ start: toHHMM(be), end: w.end })
        }
        janelas = novas
      }
    }
    if (bloqueadoDiaInteiro) janelas = []
    else if (excepcional) janelas = [excepcional]

    // Compromissos → livres
    let livres: SlotLivre[] = janelas.map((w) => ({ ...w }))
    const ocup = (porDia[iso] || [])
      .filter(isCompromissoOcupante)
      .map((a) => [toMin(a.start_time), toMin(a.end_time)] as const)
      .sort((x, y) => x[0] - y[0])
    const resultado: SlotLivre[] = []
    for (const w of livres) {
      let cursor = toMin(w.start)
      for (const [os, oe] of ocup) {
        if (oe <= cursor || os >= toMin(w.end)) continue
        if (os > cursor) resultado.push({ start: toHHMM(cursor), end: toHHMM(os) })
        cursor = Math.max(cursor, oe)
      }
      if (cursor < toMin(w.end)) resultado.push({ start: toHHMM(cursor), end: w.end })
    }
    livres = resultado

    out.push({ iso, weekday: wd, janelas, livres })
  }

  return { ok: true, dias: out }
}

/** Rotas do hook connect_agenda.js (PocketBase pb_hooks, autenticadas). */
export async function getDisponibilidade(params: {
  unidade?: string
  duration_minutes?: number
  dias?: number
  limite?: number
}): Promise<OpcoesPorDia[]> {
  const res = await pb.send<{ ok: boolean; opcoes: OpcoesPorDia[] }>(
    '/backend/v1/connect/agenda/disponibilidade',
    { method: 'POST', body: params },
  )
  return res?.opcoes ?? []
}

export interface AgendarResult {
  ok: boolean
  appointment_id?: string
  status?: string
  pending_payment?: boolean
  code?: string
  message?: string
  livres?: [string, string][]
}

export async function agendar(params: {
  date: string
  start_time: string
  duration_minutes: number
  nome: string
  telefone?: string
  tipo_id?: string
  unidade?: string
  lead_id?: string
  origem?: string
  simulacao?: boolean
}): Promise<AgendarResult> {
  return (await pb.send<AgendarResult>('/backend/v1/connect/agenda/agendar', {
    method: 'POST',
    body: params,
  })) as AgendarResult
}

export async function remarcar(params: {
  appointment_id: string
  date: string
  start_time: string
  simulacao?: boolean
}): Promise<AgendarResult> {
  return (await pb.send<AgendarResult>('/backend/v1/connect/agenda/remarcar', {
    method: 'POST',
    body: params,
  })) as AgendarResult
}

export async function cancelar(params: {
  appointment_id: string
  motivo?: string
  simulacao?: boolean
}): Promise<AgendarResult> {
  return (await pb.send<AgendarResult>('/backend/v1/connect/agenda/cancelar', {
    method: 'POST',
    body: params,
  })) as AgendarResult
}
