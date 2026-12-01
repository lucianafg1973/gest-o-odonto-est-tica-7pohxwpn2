/**
 * LFG CONNECT FASE 2C.1 — DISPONIBILIDADE INDIVIDUAL dos profissionais.
 *
 * Janelas semanais POR PROFISSIONAL em connect_schedule_config (uma linha por
 * weekday/período, com effective_from = início da vigência). O cálculo de
 * horários livres aqui é REUTILIZÁVEL pela Geovanna (Fase 2D): recebe
 * janelas + agendamentos e devolve os intervalos atendíveis.
 *
 * Regras:
 *  - profissional sem nenhuma janela ativa NÃO oferece horários;
 *  - múltiplos períodos por dia (linhas distintas do mesmo weekday);
 *  - intervalos (lunch_start/lunch_end, opcionais) são REMOVIDOS da janela;
 *  - cancelados/desmarcados LIBERAM horário (isCompromissoOcupante);
 *  - a alteração de disponibilidade NUNCA cancela nem move consulta —
 *    conflitos são apenas REPORTADOS (detectarConflitos).
 */
import pb from '@/lib/pocketbase/client'
import { isCompromissoOcupante, hojeISO, diaSemanaDe } from '@/services/connect-agenda'
import type { AppointmentRecord } from '@/services/appointments'
import type { ConnectScheduleConfigRecord } from '@/services/connect'

export const CLINICA_PADRAO = 'lfg'

export interface JanelaDia {
  weekday: number // 0=dom … 6=sáb
  start_time: string // 'HH:MM'
  end_time: string // 'HH:MM'
  lunch_start?: string // intervalo dentro do período (opcional)
  lunch_end?: string
}

export interface DisponibilidadeSemana {
  professional: string
  effective_from: string // 'YYYY-MM-DD' — início da vigência
  /** janelas por weekday (0=dom … 6=sáb); ausente/vazio = dia sem atendimento */
  dias: Record<number, JanelaDia[]>
}

export interface ConsultaConflitante {
  id: string
  date: string
  start: string
  end: string
  patient_name: string
  status: string
}

/* ------------------------------------------------------------------ */
/* Leitura                                                             */
/* ------------------------------------------------------------------ */

/** Linhas de disponibilidade de um profissional (janelas + vigência). */
export async function getDisponibilidadeProfissional(
  professionalId: string,
  clinic = CLINICA_PADRAO,
): Promise<ConnectScheduleConfigRecord[]> {
  if (!professionalId) return []
  const filtro = `clinic = "${clinic}" && professional = "${professionalId}"`
  return (await pb.collection('connect_schedule_config').getFullList<ConnectScheduleConfigRecord>({
    filter: filtro,
    sort: 'weekday,start_time',
  })) as unknown as ConnectScheduleConfigRecord[]
}

/** Converte as linhas brutas em janelas semanais (menor effective_from vigente). */
export function linhasParaSemana(linhas: ConnectScheduleConfigRecord[]): DisponibilidadeSemana {
  const hoje = hojeISO()
  // vigências distintas; usa a MAIS RECENTE já iniciada, ou a mais antiga se nenhuma iniciou
  const vigencias = Array.from(
    new Set(linhas.map((l) => String(l.effective_from || '').slice(0, 10)).filter(Boolean)),
  ).sort()
  const efetiva = vigencias.find((v) => v <= hoje) || vigencias[0] || hoje
  const dias: Record<number, JanelaDia[]> = {}
  for (const l of linhas) {
    const ef = String(l.effective_from || '').slice(0, 10) || efetiva
    if (ef !== efetiva) continue
    if (l.active === false) continue
    const wd = Number(l.weekday)
    if (Number.isNaN(wd)) continue
    if (!l.start_time || !l.end_time) continue
    if (!dias[wd]) dias[wd] = []
    dias[wd].push({
      weekday: wd,
      start_time: l.start_time.slice(0, 5),
      end_time: l.end_time.slice(0, 5),
      lunch_start: l.lunch_start ? l.lunch_start.slice(0, 5) : undefined,
      lunch_end: l.lunch_end ? l.lunch_end.slice(0, 5) : undefined,
    })
  }
  return { professional: String(linhas[0]?.professional || ''), effective_from: efetiva, dias }
}

/* ------------------------------------------------------------------ */
/* Escrita                                                             */
/* ------------------------------------------------------------------ */

export interface SaveDisponibilidadeResult {
  ok: boolean
  conflitos: ConsultaConflitante[]
  erro?: string
}

/**
 * Salva a semana inteira de UM profissional: grava as novas janelas e APÓS
 * sucesso apaga as antigas (uma linha por período/dia). Antes de gravar,
 * REPORTA os conflitos com consultas já agendadas — sem cancelar nem
 * remarcar nada.
 *
 * A ordem GRAVA → APAGA é intencional: se alguma gravação falhar (ex. campo
 * obrigatório faltando), a configuração antiga continua intacta. O campo
 * `unit` é OBRIGATÓRIO na coleção — preserva o valor já usado pelo
 * profissional e cai para 'Matriz' quando não há linha anterior.
 */
export async function salvarDisponibilidadeProfissional(
  professionalId: string,
  semana: DisponibilidadeSemana,
  clinic = CLINICA_PADRAO,
): Promise<SaveDisponibilidadeResult> {
  const atuais = await getDisponibilidadeProfissional(professionalId, clinic)
  const appts = await listarAgendamentos(professionalId, clinic)
  const conflitos = detectarConflitos(semana, appts)

  const col = pb.collection('connect_schedule_config')
  const unit =
    atuais
      .map((l) => String((l as unknown as Record<string, unknown>).unit || '').trim())
      .find(Boolean) || 'Matriz'

  // 1) grava as novas janelas; se algo falhar, nada antigo foi perdido
  const criadas: string[] = []
  try {
    for (const wd of Object.keys(semana.dias).map(Number)) {
      for (const j of semana.dias[wd] || []) {
        const rec = await col.create({
          clinic,
          professional: professionalId,
          weekday: wd,
          start_time: j.start_time,
          end_time: j.end_time,
          lunch_start: j.lunch_start || '',
          lunch_end: j.lunch_end || '',
          active: true,
          effective_from: semana.effective_from,
          timezone: 'America/Sao_Paulo',
          unit,
        } as unknown as Record<string, unknown>)
        criadas.push(String((rec as unknown as { id?: string }).id || ''))
      }
    }
  } catch (err) {
    // não deixa linhas parcialmente criadas acumularem
    for (const id of criadas) {
      try {
        await col.delete(id)
      } catch (_) {
        /* ignora — melhor esforço */
      }
    }
    throw err
  }

  // 2) remove as linhas antigas (apenas as da mesma vigência — preserva histórico)
  for (const l of atuais) {
    const ef = String(l.effective_from || '').slice(0, 10)
    if (ef && ef !== semana.effective_from) continue
    if (String(l.block_start || '') && String(l.block_end || '')) continue // bloqueio, não mexe
    try {
      await col.delete(l.id)
    } catch (_) {
      /* linha antiga já removida em tentativa anterior — segue */
    }
  }
  return { ok: true, conflitos }
}

/* ------------------------------------------------------------------ */
/* Conflitos — reportados, nunca resolvidos automaticamente            */
/* ------------------------------------------------------------------ */

function toMin(hhmm: string): number {
  const [h, m] = String(hhmm || '0:0')
    .split(':')
    .map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** Lista agendamentos futuros/atuais do profissional (qualquer status). */
export async function listarAgendamentos(
  professionalId: string,
  _clinic = CLINICA_PADRAO,
): Promise<AppointmentRecord[]> {
  if (!professionalId) return []
  const desde = hojeISO()
  return (await pb.collection('appointments').getFullList<AppointmentRecord>({
    filter: `professional = "${professionalId}" && date >= "${desde} 00:00:00"`,
    sort: 'date,start_time',
  })) as unknown as AppointmentRecord[]
}

/**
 * Consultas já agendadas que CAIRIAM FORA da nova disponibilidade
 * (fora de toda janela do dia, dentro de intervalo ou dia sem atendimento).
 * Cancelados/desmarcados não contam — eles já liberaram o horário.
 */
export function detectarConflitos(
  semana: DisponibilidadeSemana,
  appts: AppointmentRecord[],
): ConsultaConflitante[] {
  const out: ConsultaConflitante[] = []
  for (const a of appts) {
    if (!isCompromissoOcupante(a)) continue
    const iso = String(a.date || '').slice(0, 10)
    if (!iso || iso < semana.effective_from) continue
    const wd = diaSemanaDe(iso)
    const janelas = semana.dias[wd] || []
    const ini = toMin(String(a.start_time || '').slice(0, 5))
    const fim = toMin(String(a.end_time || '').slice(0, 5))
    if (fim <= ini) continue
    const atendido = janelas.some((j) => {
      const js = toMin(j.start_time)
      const je = toMin(j.end_time)
      if (ini < js || fim > je) return false
      if (j.lunch_start && j.lunch_end) {
        const ls = toMin(j.lunch_start)
        const le = toMin(j.lunch_end)
        if (ini < le && ls < fim) return false // cai dentro do intervalo
      }
      return true
    })
    if (!atendido) {
      out.push({
        id: a.id,
        date: iso,
        start: String(a.start_time || '').slice(0, 5),
        end: String(a.end_time || '').slice(0, 5),
        patient_name:
          String(a.expand?.patient?.name || '') ||
          String((a as unknown as Record<string, unknown>).patient_name || '') ||
          'Paciente',
        status: String(a.status || ''),
      })
    }
  }
  return out.sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start))
}

/* ------------------------------------------------------------------ */
/* Cálculo de horários livres — reutilizável pela Geovanna (2D)        */
/* ------------------------------------------------------------------ */

export interface SlotLivreCalc {
  start: string
  end: string
}

/**
 * Horários livres do profissional num dia ISO, considerando janelas
 * configuradas + vigência + intervalos + agendamentos existentes
 * (cancelados/desmarcados liberam). Profissional sem janela ativa no dia
 * (ou com vigência futura) não oferece horários.
 */
export function calcularLivresNoDia(
  semana: DisponibilidadeSemana,
  iso: string,
  appts: AppointmentRecord[],
): SlotLivreCalc[] {
  if (iso < semana.effective_from) return []
  const wd = diaSemanaDe(iso)
  const janelas = semana.dias[wd] || []
  if (!janelas.length) return []

  // intervalos e agendamentos como "ocupações"
  const ocup: Array<[number, number]> = []
  for (const j of janelas) {
    if (j.lunch_start && j.lunch_end) {
      ocup.push([toMin(j.lunch_start), toMin(j.lunch_end)])
    }
  }
  for (const a of appts) {
    const isoA = String(a.date || '').slice(0, 10)
    if (isoA !== iso || !isCompromissoOcupante(a)) continue
    const s = toMin(String(a.start_time || '').slice(0, 5))
    const e = toMin(String(a.end_time || '').slice(0, 5))
    if (e > s) ocup.push([s, e])
  }
  ocup.sort((x, y) => x[0] - y[0])

  const livres: SlotLivreCalc[] = []
  for (const j of janelas) {
    let cursor = toMin(j.start_time)
    const fimJ = toMin(j.end_time)
    for (const [os, oe] of ocup) {
      if (oe <= cursor || os >= fimJ) continue
      if (os > cursor) livres.push({ start: fmt(cursor), end: fmt(os) })
      cursor = Math.max(cursor, oe)
    }
    if (cursor < fimJ) livres.push({ start: fmt(cursor), end: fmt(fimJ) })
  }
  return livres.filter((s) => toMin(s.start) < toMin(s.end))
}

function fmt(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}
