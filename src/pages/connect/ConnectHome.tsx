import { Link } from 'react-router-dom'
import {
  Settings as SettingsIcon,
  GraduationCap,
  MessagesSquare,
  ClipboardList,
  ArrowRight,
  Sparkles,
  Bot,
  ShieldCheck,
} from 'lucide-react'
import { CONNECT_FUTURE_MODULES, FUTURE_MODULE_LABELS } from '@/components/connect/ConnectShell'

/* Home do LFG Connect AI — cartões para os 4 módulos da Fase 1 e os
 * módulos futuros marcados como "Em breve" (sem dados fictícios).
 * Cabeçalho compacto: o shell já exibe o título "LFG Connect AI". */

const cards = [
  {
    label: 'Configurações',
    desc: 'Apresentação padrão, pausa geral e logomarca.',
    path: '/connect/configuracoes',
    icon: SettingsIcon,
  },
  {
    label: 'Treinar minha IA',
    desc: 'Conhecimentos, políticas de valores, campanhas e regras de agenda.',
    path: '/connect/treinar',
    icon: GraduationCap,
  },
  {
    label: 'Simulador',
    desc: 'Converse com a Geovanna e corrija respostas virando rascunho.',
    path: '/connect/simulador',
    icon: MessagesSquare,
  },
  {
    label: 'Controle de atendimento',
    desc: 'Pausa geral, por número e por conversa; transferência humana.',
    path: '/connect/controle',
    icon: ClipboardList,
  },
]

export default function ConnectHome() {
  return (
    <div className="space-y-6">
      <header className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-champagne flex items-center justify-center shrink-0 shadow-subtle">
          <Sparkles className="w-4.5 h-4.5 text-petro" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">Assistente Geovanna</p>
          <p className="text-xs text-ink-soft truncate">
            Atende no WhatsApp com a personalidade e as regras da clínica — Fase 1: treinamento,
            simulação e controle.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <Link
            key={c.path}
            to={c.path}
            className="group rounded-xl border border-surface-border bg-white p-4 shadow-subtle hover:border-champagne hover:shadow-elevation transition-all"
          >
            <c.icon className="w-5 h-5 text-champagne-dark mb-2.5" aria-hidden="true" />
            <p className="font-semibold text-sm text-petro group-hover:text-petro-hover">
              {c.label}
            </p>
            <p className="text-xs text-ink-soft mt-1">{c.desc}</p>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-champagne-dark mt-3">
              Abrir <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </span>
          </Link>
        ))}
      </div>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft mb-2.5">
          Em breve
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {CONNECT_FUTURE_MODULES.map((m) => (
            <div
              key={m.label}
              className="rounded-xl border border-dashed border-surface-border bg-white/50 p-3.5 opacity-70"
              title={FUTURE_MODULE_LABELS[m.label]}
            >
              <div className="flex items-center gap-2">
                <m.icon className="w-4 h-4 text-ink-soft/60" aria-hidden="true" />
                <p className="text-sm font-medium text-ink-soft">{m.label}</p>
                <span className="ml-auto text-[10px] font-semibold uppercase rounded-full bg-petro-tint text-petro px-2 py-0.5">
                  Em breve
                </span>
              </div>
              <p className="text-[11px] text-ink-soft/80 mt-1.5">{FUTURE_MODULE_LABELS[m.label]}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-surface-border bg-white p-4 flex gap-3 shadow-subtle">
          <Bot className="w-5 h-5 text-champagne-dark shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-petro">Quem é a Geovanna</p>
            <p className="text-xs text-ink-soft mt-1">
              Educada, elegante, acolhedora e objetiva. Nunca diz "assistente virtual"; não inventa
              valores, disponibilidade nem promete resultados. Urgências viram orientação aprovada +
              humano.
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-surface-border bg-white p-4 flex gap-3 shadow-subtle">
          <ShieldCheck className="w-5 h-5 text-champagne-dark shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-petro">Segurança de informação</p>
            <p className="text-xs text-ink-soft mt-1">
              A Geovanna nunca vê preços do catálogo, custos, margens ou comissões. Valores seguem
              somente as políticas de preço aprovadas por você.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
