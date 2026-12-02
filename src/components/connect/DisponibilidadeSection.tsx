/**
 * LFG CONNECT FASE 2C.1 — seção "Disponibilidade profissional" (admin) /
 * "Meus horários" (perfil profissional) nas Configurações do Connect.
 *
 * - Admin: seletor de profissional (nenhum nome fixo no código) e gerência de
 *   TODOS os profissionais da clínica;
 * - Profissional autorizado (professionals.user = usuário logado): edita
 *   APENAS a própria — o seletor não aparece;
 * - Dias de segunda a domingo, MÚLTIPLOS períodos por dia, intervalo
 *   (almoço/descanso) opcional por período, dia sem atendimento (sem linhas),
 *   data de início da vigência e "copiar dia";
 * - Ao salvar, conflitos com consultas já agendadas são APENAS INFORMADOS —
 *   nada é cancelado nem remarcado automaticamente.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, Copy, Loader2, Plus, Save, Trash2, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/hooks/use-auth'
import { getProfessionals, type ProfessionalRecord } from '@/services/professionals'
import type { AppointmentRecord } from '@/services/appointments'
import {
  CLINICA_PADRAO,
  getDisponibilidadeProfissional,
  salvarDisponibilidadeProfissional,
  detectarConflitos,
  type ConsultaConflitante,
  type DisponibilidadeSemana,
  type JanelaDia,
} from '@/services/connect-disponibilidade'
import { fmtDataBR, hojeISO, somarDias } from '@/services/connect-agenda'

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] // seg → dom
const WEEKDAY_LABEL: Record<number, string> = {
  1: 'Segunda',
  2: 'Terça',
  3: 'Quarta',
  4: 'Quinta',
  5: 'Sexta',
  6: 'Sábado',
  0: 'Domingo',
}

function novaJanela(weekday: number): JanelaDia {
  return { weekday, start_time: '09:00', end_time: '18:00', lunch_start: '', lunch_end: '' }
}

function janelasVazias(): Record<number, JanelaDia[]> {
  return {}
}

interface Props {
  /** Perfil do usuário logado: 'admin' gerencia todos; 'profissional' só o próprio. */
  papel: 'admin' | 'profissional'
  /** Pré-seleciona (e trava) o profissional — usado pelo diálogo da aba Equipe. */
  initialProfessionalId?: string
  /** Somente leitura forçada (cartão de profissional sem permissão de edição). */
  readOnlyOverride?: { id: string; name: string } | null
}

export function DisponibilidadeSection({
  papel,
  initialProfessionalId,
  readOnlyOverride = null,
}: Props) {
  const { toast } = useToast()
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [profissionais, setProfissionais] = useState<ProfessionalRecord[]>([])
  const [selecionado, setSelecionado] = useState<string>(initialProfessionalId || '')
  const [dias, setDias] = useState<Record<number, JanelaDia[]>>(janelasVazias())
  const [effectiveFrom, setEffectiveFrom] = useState<string>(hojeISO())
  const [conflitos, setConflitos] = useState<ConsultaConflitante[] | null>(null)
  const [carregados, setCarregados] = useState(false)

  /* ---------------- carga ---------------- */
  const carregarProfissionais = useCallback(async () => {
    let lista: ProfessionalRecord[] = []
    try {
      lista = await getProfessionals()
    } catch {
      lista = []
    }
    if (papel === 'profissional' && !readOnlyOverride && user?.id) {
      lista = lista.filter(
        (p) => String((p as unknown as Record<string, unknown>).user || '') === String(user.id),
      )
    }
    setProfissionais(lista)
    if (papel === 'profissional' && !initialProfessionalId && !readOnlyOverride)
      setSelecionado(lista[0]?.id || '')
    return lista
  }, [papel, user?.id, initialProfessionalId, readOnlyOverride])

  const carregarSemana = useCallback(
    async (professionalId: string) => {
      setConflitos(null)
      if (!professionalId) {
        setDias(janelasVazias())
        return
      }
      try {
        const linhas = await getDisponibilidadeProfissional(professionalId, CLINICA_PADRAO)
        const semana = linhasParaSemanaLocal(linhas)
        setDias(semana.dias)
        setEffectiveFrom(semana.effective_from)
      } catch (err: unknown) {
        toast({
          title: 'Erro ao carregar disponibilidade',
          description: String((err as Error)?.message || err),
          variant: 'destructive',
        })
      }
    },
    [toast],
  )

  useEffect(() => {
    let vivo = true
    ;(async () => {
      setLoading(true)
      const lista = await carregarProfissionais()
      if (!vivo) return
      const alvo = initialProfessionalId || (lista.length ? lista[0].id : '')
      if (alvo) await carregarSemana(alvo)
      setCarregados(true)
      setLoading(false)
    })()
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [papel, initialProfessionalId])

  /* ---------------- edição ---------------- */
  const setJanelas = (wd: number, proximas: JanelaDia[]) =>
    setDias((d) => ({ ...d, [wd]: proximas }))

  const adicionarPeriodo = (wd: number) => setJanelas(wd, [...(dias[wd] || []), novaJanela(wd)])

  const removerPeriodo = (wd: number, idx: number) =>
    setJanelas(
      wd,
      (dias[wd] || []).filter((_, i) => i !== idx),
    )

  const atualizarJanela = (wd: number, idx: number, patch: Partial<JanelaDia>) =>
    setJanelas(
      wd,
      (dias[wd] || []).map((j, i) => (i === idx ? { ...j, ...patch } : j)),
    )

  const copiarDia = (origem: number) => {
    const janelas = readOnlyOverride ? [] : dias[origem] || []
    if (!janelas.length) {
      toast({ title: 'O dia de origem não tem períodos para copiar' })
      return
    }
    const copia = janelas.map((j) => ({ ...j }))
    setDias((d) => {
      const proximo = { ...d }
      for (const wd of WEEKDAYS)
        if (wd !== origem) proximo[wd] = copia.map((j) => ({ ...j, weekday: wd }))
      return proximo
    })
  }

  /* ---------------- salvar ---------------- */
  const salvar = async () => {
    if (!selecionado || soLeitura) return
    setSalvando(true)
    try {
      const semana: DisponibilidadeSemana = {
        professional: selecionado,
        effective_from: effectiveFrom || hojeISO(),
        dias,
      }
      const appts = await listarAgendamentosProfissional(selecionado)
      const cs = detectarConflitos(semana, appts)
      const r = await salvarDisponibilidadeProfissional(selecionado, semana, CLINICA_PADRAO)
      setConflitos(cs.length ? cs : (r.conflitos ?? []))
      toast({ title: 'Disponibilidade salva' })
      await carregarSemana(selecionado)
    } catch (err: unknown) {
      toast({
        title: 'Erro ao salvar',
        description: String((err as Error)?.message || err),
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  /* ---------------- render ---------------- */
  if (loading && !carregados) {
    return (
      <div className="flex items-center gap-2 justify-center py-8 text-ink-soft">
        <Loader2 className="h-5 w-5 animate-spin" /> Carregando…
      </div>
    )
  }

  if (papel === 'profissional' && !profissionais.length && !readOnlyOverride) {
    return (
      <Card className="border-surface-border bg-white">
        <CardContent className="p-4 text-sm text-ink-soft">
          Seu usuário ainda não está vinculado a um cadastro de profissional — solicite ao
          administrador da clínica para usar “Meus horários”.
        </CardContent>
      </Card>
    )
  }

  if (papel === 'admin' && !profissionais.length && !readOnlyOverride) {
    return (
      <Card className="border-surface-border bg-white">
        <CardContent className="p-4 text-sm text-ink-soft">
          Nenhum profissional cadastrado na clínica.
        </CardContent>
      </Card>
    )
  }

  const nomeSelecionado =
    (readOnlyOverride && readOnlyOverride.id === selecionado && readOnlyOverride.name) ||
    profissionais.find((p) => p.id === selecionado)?.name ||
    'Profissional'
  const soLeitura = !!readOnlyOverride && readOnlyOverride.id === selecionado

  return (
    <Card className="border-surface-border bg-white shadow-subtle">
      <CardContent className="space-y-4 p-4">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-champagne-dark" />
          <div>
            <p className="font-semibold text-ink">
              {soLeitura
                ? `Horários — ${nomeSelecionado}`
                : papel === 'admin'
                  ? 'Disponibilidade profissional'
                  : 'Meus horários'}
            </p>
            <p className="text-xs text-ink-soft">
              {soLeitura
                ? 'Somente leitura — apenas o próprio profissional ou um administrador pode editar.'
                : papel === 'admin'
                  ? 'Horários habituais de atendimento de cada profissional da clínica.'
                  : 'Configure os seus horários habituais de atendimento.'}
            </p>
          </div>
        </div>

        {papel === 'admin' && !soLeitura && (
          <div className="grid gap-1.5">
            <Label htmlFor="disp-prof">Profissional</Label>
            <select
              id="disp-prof"
              value={selecionado}
              onChange={async (e) => {
                setSelecionado(e.target.value)
                setConflitos(null)
                await carregarSemana(e.target.value)
              }}
              className="h-9 rounded-md border border-surface-border bg-surface-page px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
            >
              {profissionais.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid gap-1.5 max-w-xs">
          <Label htmlFor="disp-vigencia">Início da vigência</Label>
          <Input
            id="disp-vigencia"
            type="date"
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            className="border-surface-border bg-surface-page"
          />
          <p className="text-[11px] text-ink-soft/80">
            A disponibilidade passa a valer a partir desta data (dias anteriores não recebem
            horários novos).
          </p>
        </div>

        {WEEKDAYS.map((wd) => {
          const janelas = dias[wd] || []
          return (
            <div
              key={wd}
              className="rounded-lg border border-surface-border bg-surface-page/60 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">{WEEKDAY_LABEL[wd]}</p>
                <div className="flex items-center gap-1">
                  {(dias[wd] || []).length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-[11px] text-ink-soft hover:text-ink"
                      onClick={() => copiarDia(wd)}
                      aria-label={`Copiar horários de ${WEEKDAY_LABEL[wd]} para os outros dias`}
                    >
                      <Copy className="mr-1 h-3 w-3" /> Copiar para todos
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-[11px] text-champagne-dark hover:text-champagne"
                    onClick={() => adicionarPeriodo(wd)}
                    aria-label={`Adicionar período em ${WEEKDAY_LABEL[wd]}`}
                  >
                    <Plus className="mr-1 h-3 w-3" /> Período
                  </Button>
                </div>
              </div>

              {janelas.length === 0 ? (
                <p className="text-xs text-ink-soft/80 mt-1">Sem atendimento neste dia.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {janelas.map((j, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-end gap-2 rounded-md bg-white p-2 border border-surface-border"
                    >
                      <div className="grid gap-1">
                        <Label htmlFor={`disp-${wd}-${idx}-ini`} className="text-[11px]">
                          Início
                        </Label>
                        <Input
                          id={`disp-${wd}-${idx}-ini`}
                          type="time"
                          value={j.start_time}
                          disabled={soLeitura}
                          onChange={(e) => atualizarJanela(wd, idx, { start_time: e.target.value })}
                          className="h-8 w-[104px] border-surface-border bg-surface-page"
                        />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor={`disp-${wd}-${idx}-fim`} className="text-[11px]">
                          Fim
                        </Label>
                        <Input
                          id={`disp-${wd}-${idx}-fim`}
                          type="time"
                          value={j.end_time}
                          disabled={soLeitura}
                          onChange={(e) => atualizarJanela(wd, idx, { end_time: e.target.value })}
                          className="h-8 w-[104px] border-surface-border bg-surface-page"
                        />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor={`disp-${wd}-${idx}-lsi`} className="text-[11px]">
                          Intervalo início
                        </Label>
                        <Input
                          id={`disp-${wd}-${idx}-lsi`}
                          type="time"
                          value={j.lunch_start || ''}
                          disabled={soLeitura}
                          onChange={(e) =>
                            atualizarJanela(wd, idx, { lunch_start: e.target.value })
                          }
                          className="h-8 w-[104px] border-surface-border bg-surface-page"
                        />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor={`disp-${wd}-${idx}-lse`} className="text-[11px]">
                          Intervalo fim
                        </Label>
                        <Input
                          id={`disp-${wd}-${idx}-lse`}
                          type="time"
                          value={j.lunch_end || ''}
                          disabled={soLeitura}
                          onChange={(e) => atualizarJanela(wd, idx, { lunch_end: e.target.value })}
                          className="h-8 w-[104px] border-surface-border bg-surface-page"
                        />
                      </div>
                      {!soLeitura && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-600"
                          aria-label={`Remover período de ${WEEKDAY_LABEL[wd]}`}
                          onClick={() => removerPeriodo(wd, idx)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}

        {conflitos && conflitos.length > 0 && (
          <div className="rounded-lg border border-warn/40 bg-warn/10 p-3" role="alert">
            <p className="flex items-center gap-2 text-sm font-semibold text-warn">
              <AlertTriangle className="h-4 w-4" />
              Consultas afetadas pela nova disponibilidade (nenhuma foi cancelada ou movida)
            </p>
            <ul className="mt-2 space-y-1 text-xs text-warn/90">
              {conflitos.map((c) => (
                <li key={c.id}>
                  {fmtDataBR(c.date)} às {c.start}–{c.end} — {c.patient_name}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-warn/80">
              As consultas continuam agendadas — reorganize-as conforme necessário.
            </p>
          </div>
        )}

        {!soLeitura && (
          <Button
            onClick={salvar}
            disabled={salvando || !selecionado}
            className="bg-champagne hover:bg-champagne-dark text-white"
          >
            {salvando ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            {salvando ? 'Salvando…' : 'Salvar disponibilidade'}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------ */
/* Locais                                                              */
/* ------------------------------------------------------------------ */

/** Versão local de linhasParaSemana (evita ciclo de import no service). */
function linhasParaSemanaLocal(
  linhas: Array<{
    effective_from?: string
    active?: boolean
    weekday: number
    start_time?: string
    end_time?: string
    lunch_start?: string
    lunch_end?: string
  }>,
): { effective_from: string; dias: Record<number, JanelaDia[]> } {
  const hoje = hojeISO()
  const vigencias = Array.from(
    new Set(linhas.map((l) => String(l.effective_from || '').slice(0, 10)).filter(Boolean)),
  ).sort()
  const efetiva = vigencias.find((v) => v <= hoje) || vigencias[0] || hoje
  const dias: Record<number, JanelaDia[]> = {}
  for (const l of linhas) {
    const ef = String(l.effective_from || '').slice(0, 10) || efetiva
    if (ef !== efetiva) continue
    if (l.active === false) continue
    if (!l.start_time || !l.end_time) continue
    const wd = Number(l.weekday)
    if (Number.isNaN(wd)) continue
    if (!dias[wd]) dias[wd] = []
    dias[wd].push({
      weekday: wd,
      start_time: l.start_time.slice(0, 5),
      end_time: l.end_time.slice(0, 5),
      lunch_start: l.lunch_start ? l.lunch_start.slice(0, 5) : undefined,
      lunch_end: l.lunch_end ? l.lunch_end.slice(0, 5) : undefined,
    })
  }
  return { effective_from: efetiva, dias }
}

async function listarAgendamentosProfissional(
  professionalId: string,
): Promise<AppointmentRecord[]> {
  if (!professionalId) return []
  const pb = (await import('@/lib/pocketbase/client')).default
  const desde = hojeISO()
  return (await pb.collection('appointments').getFullList<AppointmentRecord>({
    filter: `professional = "${professionalId}" && date >= "${desde} 00:00:00"`,
    sort: 'date,start_time',
  })) as unknown as AppointmentRecord[]
}

/** Data limite de navegação (útil para testes manuais). */
export const DATA_LIMITE_EXEMPLO = somarDias(hojeISO(), 30)
