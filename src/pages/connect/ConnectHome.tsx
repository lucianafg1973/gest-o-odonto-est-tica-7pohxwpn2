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
 * módulos futuros marcados como "Em breve" (sem dados fictícios). */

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
    <div className="space-y-8">
      <header className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-2xl bg-[#B3925B] flex items-center justify-center shrink-0">
          <Sparkles className="w-6 h-6 text-white" />
        </div>
        <div>
          <h2 className="text-2xl font-serif-title font-bold text-[#49392F]">LFG Connect AI</h2>
          <p className="text-sm text-[#49392F]/70 max-w-xl">
            A Geovanna atende suas clientes no WhatsApp com a personalidade e as regras da clínica.
            Na Fase 1: treinamento, simulação e controle. WhatsApp real e Google Agenda chegam na
            Fase 2.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <Link
            key={c.path}
            to={c.path}
            className="group rounded-2xl border border-[#D8C4AA] bg-white p-5 hover:border-[#B3925B] hover:shadow-md transition-all"
          >
            <c.icon className="w-6 h-6 text-[#B3925B] mb-3" />
            <p className="font-semibold text-[#49392F] group-hover:text-[#AB7056]">{c.label}</p>
            <p className="text-xs text-[#49392F]/60 mt-1">{c.desc}</p>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#AB7056] mt-3">
              Abrir <ArrowRight className="w-3 h-3" />
            </span>
          </Link>
        ))}
      </div>

      <section>
        <h3 className="text-sm font-semibold uppercase tracking-wider text-[#49392F]/50 mb-3">
          Em breve
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {CONNECT_FUTURE_MODULES.map((m) => (
            <div
              key={m.label}
              className="rounded-xl border border-dashed border-[#D8C4AA] bg-white/40 p-4 opacity-70"
              title={FUTURE_MODULE_LABELS[m.label]}
            >
              <div className="flex items-center gap-2">
                <m.icon className="w-4 h-4 text-[#49392F]/40" />
                <p className="text-sm font-medium text-[#49392F]/60">{m.label}</p>
                <span className="ml-auto text-[10px] font-semibold uppercase rounded-full bg-[#D8C4AA]/30 text-[#49392F]/50 px-2 py-0.5">
                  Em breve
                </span>
              </div>
              <p className="text-[11px] text-[#49392F]/40 mt-1.5">
                {FUTURE_MODULE_LABELS[m.label]}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#D8C4AA] bg-white p-4 flex gap-3">
          <Bot className="w-5 h-5 text-[#B3925B] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-[#49392F]">Quem é a Geovanna</p>
            <p className="text-xs text-[#49392F]/60 mt-1">
              Educada, elegante, acolhedora e objetiva. Nunca diz "assistente virtual"; não inventa
              valores, disponibilidade nem promete resultados. Urgências viram orientação aprovada +
              humano.
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-[#D8C4AA] bg-white p-4 flex gap-3">
          <ShieldCheck className="w-5 h-5 text-[#B3925B] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-[#49392F]">Segurança de informação</p>
            <p className="text-xs text-[#49392F]/60 mt-1">
              A Geovanna nunca vê preços do catálogo, custos, margens ou comissões. Valores seguem
              somente as políticas de preço aprovadas por você.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
