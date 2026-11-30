/**
 * FASE 2 — LFG Connect AI · service da AGENDA DO SISTEMA (coleção appointments)
 *
 * - ConnectAgenda lê os compromissos REAIS (getAppointments) + horários livres
 *   calculados de connect_schedule_config (bloqueios em block_start/block_end/
 *   block_reason — NÃO existe coleção connect_schedule_blocks);
 * - O Simulador chama as rotas do hook connect_agenda.js com
 *   `simulacao: true` — nada é gravado nos dados reais.
 */
import pb from '@/lib/pocketbase/client'
import { getAppointments, type AppointmentRecord } from '@/services/appointments'
import type { ConnectScheduleConfigRecord } from '@/services/connect'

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
  return (
    a.status !== 'desmarcado_clinica' &&
    a.status !== 'desmarcado_paciente' &&
    !a.is_all_day &&
    !!a.start_time &&
    !!a.end_time
  )
}

/**
 * Calcula os dias com janelas/livres — mesma lógica do hook connect_agenda.js,
 * no cliente, para pintar a grade. Bloqueio de dia inteiro (block_start
 * vazio ou == block_end com block_reason) fecha o dia.
 */
export async function getAgendaLivre(opts: {
  fromIso: string
  dias: number
  professionalId?: string
  appointments?: AppointmentRecord[] // opcional: reusa lista já carregada
}): Promise<LivresResponse> {
  const { fromIso, dias, professionalId } = opts
  const filtro = [`clinic = 'lfg'`]
  if (professionalId) filtro.push(`professional = "${professionalId}"`)
  let configs: ConnectScheduleConfigRecord[] = []
  try {
    configs = (await pb
      .collection('connect_schedule_config')
      .getFullList<ConnectScheduleConfigRecord>({
        filter: filtro.join(' && '),
        sort: 'weekday',
      })) as unknown as ConnectScheduleConfigRecord[]
  } catch {
    configs = []
  }

  const appts =
    opts.appointments ||
    (await getAppointments(
      `date >= "${fromIso} 00:00:00" && date <= "${somarDias(fromIso, dias - 1)} 23:59:59"`,
    ))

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
    let bloqueadoDiaInteiro = false
    for (const c of configs) {
      if (Number(c.weekday) !== wd) continue
      // Bloqueio de dia inteiro: block_start==block_end com data, ou reason sem hora
      const bs = String(c.block_start || '')
      const be = String(c.block_end || '')
      if (bs && be && bs === be) {
        bloqueadoDiaInteiro = true
        continue
      }
      if (!c.start_time || !c.end_time) continue
      const ini = toMin(c.start_time)
      const fim = toMin(c.end_time)
      let partes: SlotLivre[] = [{ start: toHHMM(ini), end: toHHMM(fim) }]
      if (c.lunch_start && c.lunch_end) {
        const li = toMin(c.lunch_start)
        const lf = toMin(c.lunch_end)
        partes = [
          { start: toHHMM(ini), end: toHHMM(Math.max(ini, li)) },
          { start: toHHMM(Math.min(fim, lf)), end: toHHMM(fim) },
        ].filter((p) => toMin(p.start) < toMin(p.end))
      }
      // Bloqueio parcial (block_start/block_end com HH:MM): corta as janelas
      if (bs && be && bs !== be && !bs.includes('-') && be.includes(':')) {
        const bi = toMin(bs)
        const bf = toMin(be)
        const novas: SlotLivre[] = []
        for (const w of partes) {
          if (bf <= toMin(w.start) || bi >= toMin(w.end)) {
            novas.push(w)
            continue
          }
          if (bi > toMin(w.start)) novas.push({ start: w.start, end: toHHMM(bi) })
          if (bf < toMin(w.end)) novas.push({ start: toHHMM(bf), end: w.end })
        }
        partes = novas
      }
      janelas.push(...partes)
    }
    if (bloqueadoDiaInteiro) janelas = []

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
  clinic?: string
  type?: string
  dias?: number
}): Promise<{ type?: string; duration_minutes?: number; dias: OpcoesPorDia[] }> {
  const qs = new URLSearchParams(
    Object.entries(params).reduce<Record<string, string>>((acc, [k, v]) => {
      if (v !== undefined && v !== '') acc[k] = String(v)
      return acc
    }, {}),
  ).toString()
  const res = await pb.send<{ type?: string; duration_minutes?: number; dias: OpcoesPorDia[] }>(
    `/backend/v1/connect/agenda/livres${qs ? '?' + qs : ''}`,
    { method: 'GET' },
  )
  return { type: res?.type, duration_minutes: res?.duration_minutes, dias: res?.dias ?? [] }
}

export interface AgendarResult {
  ok?: boolean
  id?: string
  appointment_id?: string
  date?: string
  start?: string
  end?: string
  status?: string
  pending_payment?: boolean
  origin?: string
  error?: string
  message?: string
  livres?: string[]
}

export async function agendar(params: {
  clinic?: string
  date: string
  hora: string
  type?: string
  patient?: string
  patient_name?: string
  professional?: string
  source_lead?: string
  origin?: string // geovanna | manual
  simulacao?: boolean
}): Promise<AgendarResult> {
  return (await pb.send<AgendarResult>('/backend/v1/connect/agenda/agendar', {
    method: 'POST',
    body: params,
  })) as AgendarResult
}

export async function remarcar(params: {
  appointment: string
  date: string
  hora: string
  reason?: string
  origin?: string
  simulacao?: boolean
}): Promise<AgendarResult> {
  return (await pb.send<AgendarResult>('/backend/v1/connect/agenda/remarcar', {
    method: 'POST',
    body: params,
  })) as AgendarResult
}

export async function cancelar(params: {
  appointment: string
  reason?: string
  origin?: string // manual → desmarcado_clinica | geovanna → desmarcado_paciente
  simulacao?: boolean
}): Promise<AgendarResult> {
  return (await pb.send<AgendarResult>('/backend/v1/connect/agenda/cancelar', {
    method: 'POST',
    body: params,
  })) as AgendarResult
}

/** Profissional padrão da agenda do Connect (Dra. Luciana Granja). */
export const PROFISSIONAL_PADRAO_ID = 'qom9wb9ng97gkfm'

/** Tipo de atendimento do Connect (coleção connect_appointment_types). */
export interface ConnectAppointmentType {
  id: string
  label: string
  duration_minutes?: number
  auto_schedule?: boolean
  requires_authorization?: boolean
  evaluation_policy?: 'gratuita' | 'paga' | 'cortesia'
  evaluation_value?: number
  require_advance?: boolean
  payment_terms?: string
  procedure_discount?: number
  sort?: number
  active?: boolean
  notes?: string
}

/** Lista os tipos de atendimento cadastrados no Connect. */
export async function getTiposAtendimento(somenteAtivos = true): Promise<ConnectAppointmentType[]> {
  const filtro = somenteAtivos ? 'active = true' : ''
  return await pb
    .collection('connect_appointment_types')
    .getFullList<ConnectAppointmentType>({ filter: filtro, sort: 'sort' })
}

/** Bloqueia horários (férias/exceção) criando um compromisso interno na agenda central. */
export async function bloquear(params: {
  date: string
  all_day?: boolean
  hora_inicio?: string
  hora_fim?: string
  reason?: string
  origin?: string
  simulacao?: boolean
}): Promise<AgendarResult> {
  return (await pb.send<AgendarResult>('/backend/v1/connect/agenda/bloquear', {
    method: 'POST',
    body: params,
  })) as AgendarResult
}
