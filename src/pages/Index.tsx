import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { getAppointments } from '@/services/appointments'
import { getLeads } from '@/services/leads'
import { getFinancialTransactions } from '@/services/financial'
import { getGoals } from '@/services/goals'
import {
  CalendarPlus,
  UserPlus,
  FilePlus2,
  Sparkles,
  CalendarDays,
  ChevronRight,
  Wallet,
  Receipt,
  Percent,
  PiggyBank,
  Target,
  Users,
  ArrowDownRight,
  ArrowUpRight,
  ListTodo,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import { AppointmentRecord, STATUS_LABELS } from '@/services/appointments'
import { LeadRecord } from '@/services/leads'
import { FinancialTransactionRecord } from '@/services/financial'
import { GoalRecord } from '@/services/goals'
import { cn } from '@/lib/utils'

/* =====================================================================
 * Dashboard — LFG Clinic Premium Design System 1.0
 * Dados reais das coleções existentes (appointments, leads,
 * financial_transactions, goals). Nada simulado; percentuais de
 * comparação só quando há período anterior completo.
 * ===================================================================== */

const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** "R$ 1.075,00" compacto para eixos: R$ 1,1 mil / R$ 12 mil / R$ 1,2 mi */
function fmtBRLAxis(v: number) {
  if (Math.abs(v) >= 1_000_000)
    return `R$ ${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`
  if (Math.abs(v) >= 1_000)
    return `R$ ${(v / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
  return fmtBRL(v)
}

type MonthPoint = { label: string; total: number }

function isoDate(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const MONTHS_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
]

function statusTone(status: string) {
  const s = (status || '').toLowerCase()
  if (s === 'desmarcado_clinica' || s === 'desmarcado_paciente')
    return 'text-alert border-alert/30 bg-alert/5'
  if (s === 'faltou') return 'text-warn border-warn/30 bg-warn/5'
  if (s === 'concluido') return 'text-success border-success/30 bg-success/5'
  return 'text-petro border-petro/25 bg-petro/5'
}

type DashboardData = {
  appointments: AppointmentRecord[]
  leads: LeadRecord[]
  transactions: FinancialTransactionRecord[]
  goals: GoalRecord[]
}

function useDashboardData() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([getAppointments(), getLeads(), getFinancialTransactions(), getGoals()])
      .then(([appointments, leads, transactions, goals]) => {
        if (alive) setData({ appointments, leads, transactions, goals })
      })
      .catch((e) => {
        if (alive) setError(e?.message || 'Erro ao carregar dados do dashboard')
      })
    return () => {
      alive = false
    }
  }, [])

  return { data, error }
}

/* ---------------------------- Indicadores ---------------------------- */

type Indicador = {
  key: string
  label: string
  value: string
  hint: string | null
  icon: typeof Wallet
  tone: 'neutral' | 'success' | 'warn' | 'alert'
}

function buildIndicadores(data: DashboardData): Indicador[] {
  const now = new Date()
  const m = now.getMonth()
  const y = now.getFullYear()
  const inMonth = (iso?: string) => {
    if (!iso) return false
    const d = new Date(iso)
    return d.getFullYear() === y && d.getMonth() === m
  }

  const receitasMes = data.transactions.filter(
    (t) => t.transaction_type === 'receita' && inMonth(t.transaction_date ?? t.created),
  )
  const despesasMes = data.transactions.filter(
    (t) => t.transaction_type === 'despesa' && inMonth(t.transaction_date ?? t.created),
  )
  const faturamento = receitasMes.reduce((s, t) => s + (Number(t.amount) || 0), 0)
  const despesas = despesasMes.reduce((s, t) => s + (Number(t.amount) || 0), 0)
  const resultado = faturamento - despesas

  // Ticket médio: faturamento do mês ÷ atendimentos realizados no mês.
  const realizados = data.appointments.filter(
    (a) =>
      inMonth(a.date) &&
      !['cancelado', 'canceled', 'cancelled', 'faltou', 'no_show'].includes(
        (a.status || '').toLowerCase(),
      ),
  )
  const ticketMedio = realizados.length > 0 ? faturamento / realizados.length : null

  // Taxa de conversão: leads convertidos em pacientes ÷ leads criados no mês.
  const leadsMes = data.leads.filter((l) => inMonth(l.created))
  const leadsGanhos = leadsMes.filter((l) => !!l.converted_patient)
  const conversao = leadsMes.length > 0 ? leadsGanhos.length / leadsMes.length : null

  return [
    {
      key: 'faturamento',
      label: 'Faturamento do mês',
      value: fmtBRL(faturamento),
      hint: 'Receitas registradas no mês',
      icon: Wallet,
      tone: 'neutral',
    },
    {
      key: 'ticket',
      label: 'Ticket médio',
      value: ticketMedio === null ? '—' : fmtBRL(ticketMedio),
      hint:
        ticketMedio === null
          ? 'Sem atendimentos realizados no mês'
          : `Faturamento ÷ ${realizados.length} atendimento(s) realizado(s)`,
      icon: Receipt,
      tone: 'neutral',
    },
    {
      key: 'conversao',
      label: 'Taxa de conversão',
      value:
        conversao === null
          ? '—'
          : `${(conversao * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`,
      hint:
        conversao === null
          ? 'Sem leads no mês'
          : `${leadsGanhos.length} de ${leadsMes.length} lead(s) do mês`,
      icon: Percent,
      tone: 'neutral',
    },
    {
      key: 'resultado',
      label: 'Resultado financeiro',
      value: fmtBRL(resultado),
      hint: 'Receitas − despesas do mês',
      icon: PiggyBank,
      tone: resultado > 0 ? 'success' : resultado < 0 ? 'alert' : 'neutral',
    },
  ]
}

/* ------------------------- Evolução mensal --------------------------- */

function buildEvolucao(data: DashboardData): { serie: MonthPoint[]; anterior: MonthPoint[] } {
  const now = new Date()
  const months: { label: string; y: number; m: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    months.push({ label: MONTHS_SHORT[d.getMonth()], y: d.getFullYear(), m: d.getMonth() })
  }
  const totalOf = (y: number, m: number) =>
    data.transactions
      .filter((t) => {
        if (t.transaction_type !== 'receita') return false
        const d = t.transaction_date ? new Date(t.transaction_date) : null
        return d && d.getFullYear() === y && d.getMonth() === m
      })
      .reduce((s, t) => s + (Number(t.amount) || 0), 0)

  const serie = months.map(({ label, y, m }) => ({ label, total: totalOf(y, m) }))
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const anterior = [
    {
      label: MONTHS_SHORT[prev.getMonth()],
      total: totalOf(prev.getFullYear(), prev.getMonth()),
    },
  ]
  return { serie, anterior }
}

/* --------------------------- Agenda do dia --------------------------- */

function AgendaHoje({ appointments }: { appointments: AppointmentRecord[] }) {
  const hoje = isoDate(new Date())
  const doDia = appointments
    .filter((a) => a.date === hoje)
    .sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''))

  return (
    <Card className="card-warm">
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-base font-semibold text-ink flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-champagne" />
          Agenda de hoje
        </CardTitle>
        <Link
          to="/agenda"
          className="inline-flex items-center gap-1 text-xs font-medium text-petro hover:underline"
        >
          Agenda completa <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </CardHeader>
      <CardContent>
        {doDia.length === 0 ? (
          <div className="rounded-lg border border-dashed border-surface-border bg-surface-page/60 px-4 py-8 text-center">
            <p className="text-sm font-medium text-ink">Nenhum atendimento hoje</p>
            <p className="text-xs text-ink-soft mt-1">
              Os atendimentos agendados para hoje aparecem aqui.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-surface-border">
            {doDia.slice(0, 6).map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2.5">
                <span className="w-14 shrink-0 text-sm font-semibold text-petro tabular-nums">
                  {a.start_time || '—'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink truncate">
                    {a.expand?.patient?.name || a.entry_title || 'Atendimento'}
                  </p>
                  {a.expand?.professional?.name && (
                    <p className="text-xs text-ink-soft truncate">{a.expand.professional.name}</p>
                  )}
                </div>
                <span
                  className={cn(
                    'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                    statusTone(a.status),
                  )}
                >
                  {STATUS_LABELS[a.status as keyof typeof STATUS_LABELS] || a.status || '—'}
                </span>
              </li>
            ))}
            {doDia.length > 6 && (
              <li className="pt-2.5 text-center">
                <Link to="/agenda" className="text-xs font-medium text-petro hover:underline">
                  + {doDia.length - 6} atendimento(s) na agenda completa
                </Link>
              </li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/* --------------------------- Metas do mês ---------------------------- */

function MetasMes({ goals, faturamentoMes }: { goals: GoalRecord[]; faturamentoMes: number }) {
  const navigate = useNavigate()
  const now = new Date()
  const m = now.getMonth()
  const y = now.getFullYear()

  const ativa =
    goals.find((g) => (g.period || '').startsWith(`${y}-${String(m + 1).padStart(2, '0')}`)) || null

  const meta = ativa ? Number(ativa.target_value) || 0 : 0
  const pct = meta > 0 ? Math.min(100, Math.round((faturamentoMes / meta) * 100)) : 0

  return (
    <Card className="card-warm">
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-base font-semibold text-ink flex items-center gap-2">
          <Target className="w-4 h-4 text-champagne" />
          Meta do mês
        </CardTitle>
        <button
          type="button"
          onClick={() => navigate('/metas')}
          className="inline-flex items-center gap-1 text-xs font-medium text-petro hover:underline"
        >
          Ver detalhes <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </CardHeader>
      <CardContent>
        {!ativa ? (
          <div className="rounded-lg border border-dashed border-surface-border bg-surface-page/60 px-4 py-6 text-center">
            <p className="text-sm font-medium text-ink">Nenhuma meta cadastrada para este mês</p>
            <button
              type="button"
              onClick={() => navigate('/metas')}
              className="mt-2 text-xs font-medium text-petro hover:underline"
            >
              Cadastrar meta em Metas
            </button>
          </div>
        ) : (
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-2xl font-bold text-ink tabular-nums">{fmtBRL(faturamentoMes)}</p>
              <p className="text-xs text-ink-soft tabular-nums">de {fmtBRL(meta)}</p>
            </div>
            <div
              className="mt-3 h-2.5 rounded-full bg-surface-page border border-surface-border overflow-hidden"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progresso da meta do mês: ${pct}%`}
            >
              <div
                className={cn(
                  'h-full rounded-full transition-all',
                  pct >= 100 ? 'bg-success' : 'bg-petro',
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-ink-soft tabular-nums">{pct}% da meta realizada</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/* --------------------------- Resumo oper. ---------------------------- */

function ResumoOperacional({ data }: { data: DashboardData }) {
  const hoje = isoDate(new Date())
  const now = new Date()
  const m = now.getMonth()
  const y = now.getFullYear()
  const inMonth = (iso?: string) => {
    if (!iso) return false
    const d = new Date(iso)
    return d.getFullYear() === y && d.getMonth() === m
  }

  const consultasHoje = data.appointments.filter((a) => a.date === hoje).length
  const leadsAtivos = data.leads.filter((l) => !l.converted_patient).length
  const despesasPeriodo = data.transactions
    .filter((t) => t.transaction_type === 'despesa' && inMonth(t.transaction_date ?? t.created))
    .reduce((s, t) => s + (Number(t.amount) || 0), 0)
  const canceladosMes = data.appointments.filter(
    (a) =>
      inMonth(a.date) &&
      ['cancelado', 'canceled', 'cancelled'].includes((a.status || '').toLowerCase()),
  ).length

  const itens = [
    { label: 'Consultas hoje', value: String(consultasHoje), icon: CalendarDays },
    { label: 'Leads ativos', value: String(leadsAtivos), icon: Users },
    { label: 'Despesas do mês', value: fmtBRL(despesasPeriodo), icon: Receipt },
    { label: 'Cancelamentos no mês', value: String(canceladosMes), icon: ArrowDownRight },
  ]

  return (
    <Card className="card-warm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold text-ink flex items-center gap-2">
          <ListTodo className="w-4 h-4 text-champagne" />
          Resumo operacional
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-3">
          {itens.map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="rounded-lg border border-surface-border bg-surface-page/50 px-3 py-2.5"
            >
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-soft">
                <Icon className="w-3.5 h-3.5" /> {label}
              </dt>
              <dd className="mt-0.5 text-lg font-bold text-ink tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}

/* ------------------------------ Página ------------------------------- */

export default function Index() {
  const { user } = useAuth()
  const { data, error } = useDashboardData()

  const saudacao = useMemo(() => {
    const h = new Date().getHours()
    if (h < 12) return 'Bom dia'
    if (h < 18) return 'Boa tarde'
    return 'Boa noite'
  }, [])

  const primeiroNome = (user?.name || '').trim().split(/\s+/)[0] || 'Profissional'

  const faturamentoMes = useMemo(() => {
    if (!data) return 0
    const now = new Date()
    const inMonth = (iso?: string) => {
      if (!iso) return false
      const d = new Date(iso)
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
    }
    return data.transactions
      .filter((t) => t.transaction_type === 'receita' && inMonth(t.transaction_date ?? t.created))
      .reduce((s, t) => s + (Number(t.amount) || 0), 0)
  }, [data])

  const indicadores = data ? buildIndicadores(data) : []
  const serie = data ? buildEvolucao(data).serie : ([] as MonthPoint[])
  const temDadosSerie = serie.some((p) => p.total > 0)

  return (
    <div className="space-y-6 max-w-[1400px]">
      {/* Saudação discreta */}
      <header>
        <h1 className="text-xl font-semibold text-ink">
          {saudacao}, {primeiroNome}
        </h1>
        <p className="text-sm text-ink-soft mt-0.5">Aqui está o resumo da clínica hoje.</p>
      </header>

      {error && (
        <div
          role="status"
          className="rounded-lg border border-alert/30 bg-alert/5 px-4 py-3 text-sm text-alert"
        >
          Não foi possível carregar os indicadores: {error}
        </div>
      )}

      {/* A) Ações rápidas */}
      <section aria-label="Ações rápidas">
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" className="bg-petro hover:bg-petro-hover text-white">
            <Link to="/agenda">
              <CalendarPlus className="w-4 h-4 mr-1.5" /> Novo agendamento
            </Link>
          </Button>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="border-petro/30 text-petro hover:bg-petro-tint"
          >
            <Link to="/pacientes?new=1">
              <UserPlus className="w-4 h-4 mr-1.5" /> Novo paciente
            </Link>
          </Button>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="border-petro/30 text-petro hover:bg-petro-tint"
          >
            <Link to="/pacientes?tab=planejamento">
              <FilePlus2 className="w-4 h-4 mr-1.5" /> Novo planejamento
            </Link>
          </Button>
          <Button asChild size="sm" className="bg-champagne hover:bg-champagne-soft text-petro">
            <Link to="/connect">
              <Sparkles className="w-4 h-4 mr-1.5" /> LFG Connect AI
            </Link>
          </Button>
        </div>
      </section>

      {/* B) Indicadores gerenciais */}
      <section aria-label="Indicadores gerenciais">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {!data && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[110px] rounded-lg" />)}
          {data &&
            indicadores.map((ind) => (
              <Card key={ind.key} className="card-warm">
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-ink-soft">{ind.label}</p>
                    <ind.icon className="w-4 h-4 text-champagne" aria-hidden="true" />
                  </div>
                  <p
                    className={cn(
                      'mt-1.5 text-2xl font-bold tabular-nums',
                      ind.tone === 'success' && 'text-success',
                      ind.tone === 'alert' && 'text-alert',
                      (ind.tone === 'neutral' || !ind.tone) && 'text-ink',
                    )}
                  >
                    {ind.value}
                  </p>
                  {ind.hint && <p className="mt-1 text-[11px] text-ink-soft">{ind.hint}</p>}
                </CardContent>
              </Card>
            ))}
        </div>
      </section>

      {/* C + D) Evolução do faturamento + Metas */}
      <section
        aria-label="Evolução do faturamento e metas"
        className="grid grid-cols-1 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-4"
      >
        <Card className="card-warm">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-ink">
              Evolução do faturamento
            </CardTitle>
            <p className="text-xs text-ink-soft">Receitas dos últimos 6 meses</p>
          </CardHeader>
          <CardContent>
            {!data ? (
              <Skeleton className="h-[240px] rounded-lg" />
            ) : !temDadosSerie ? (
              <div className="h-[240px] rounded-lg border border-dashed border-surface-border bg-surface-page/60 flex items-center justify-center px-4 text-center">
                <p className="text-sm text-ink-soft">
                  Sem receitas registradas nos últimos 6 meses.
                </p>
              </div>
            ) : (
              <div className="h-[240px] motion-reduce:*:transition-none">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={serie} margin={{ top: 8, right: 8, bottom: 0, left: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E7" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={{ stroke: '#E2E8E7' }}
                      tick={{ fontSize: 11, fill: '#5A6B75' }}
                    />
                    <YAxis
                      tickFormatter={fmtBRLAxis}
                      tickLine={false}
                      axisLine={false}
                      width={78}
                      tick={{ fontSize: 11, fill: '#5A6B75' }}
                    />
                    <Tooltip
                      formatter={(v) => [fmtBRL(Number(v)), 'Faturamento']}
                      labelFormatter={(l) => `Mês: ${l}`}
                      contentStyle={{
                        borderRadius: 8,
                        border: '1px solid #E2E8E7',
                        fontSize: 12,
                        boxShadow: '0 4px 14px rgba(23,61,59,0.10)',
                      }}
                    />
                    <Bar dataKey="total" fill="#173D3B" radius={[6, 6, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
        {data && <MetasMes goals={data.goals} faturamentoMes={faturamentoMes} />}
      </section>

      {/* E + F) Agenda do dia + Resumo operacional */}
      <section
        aria-label="Agenda do dia e resumo operacional"
        className="grid grid-cols-1 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-4"
      >
        {data && <AgendaHoje appointments={data.appointments} />}
        {data && <ResumoOperacional data={data} />}
      </section>
    </div>
  )
}
