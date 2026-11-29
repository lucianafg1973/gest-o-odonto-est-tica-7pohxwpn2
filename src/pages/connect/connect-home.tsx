import { Link } from 'react-router-dom'
import { GraduationCap, MessagesSquare, ClipboardList, Settings, Sparkles } from 'lucide-react'

/* Página inicial do LFG Connect AI — cartões dos 4 módulos da Fase 1.
 * O guard de login + o shell (sidebar/header) vêm de ConnectRoute em App.tsx. */

const cards = [
  {
    path: '/connect/configuracoes',
    title: 'Configurações',
    desc: 'Apresentação padrão, pausa geral e logomarca',
    icon: Settings,
  },
  {
    path: '/connect/treinar',
    title: 'Treinar minha IA',
    desc: 'Conhecimentos, políticas de valores, campanhas e agenda',
    icon: GraduationCap,
  },
  {
    path: '/connect/simulador',
    title: 'Simulador',
    desc: 'Converse com a Geovanna e corrija respostas',
    icon: MessagesSquare,
  },
  {
    path: '/connect/controle',
    title: 'Controle de atendimento',
    desc: 'Pausas, transferência humana e auditoria',
    icon: ClipboardList,
  },
]

export default function ConnectHome() {
  return (
    <div className="space-y-8">
      <header className="flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-[#B3925B] flex items-center justify-center shadow-md">
          <Sparkles className="w-7 h-7 text-white" />
        </div>
        <div>
          <h2 className="font-serif-title text-2xl font-bold text-[#49392F]">LFG Connect AI</h2>
          <p className="text-sm text-[#49392F]/70">
            Fase 1 — assistente Geovanna treinável, simulador e controle de atendimento.
          </p>
        </div>
      </header>
      <div className="grid gap-4 sm:grid-cols-2">
        {cards.map((c) => (
          <Link
            key={c.path}
            to={c.path}
            className="rounded-2xl border border-[#D8C4AA] bg-white p-5 hover:border-[#B3925B] transition-colors"
          >
            <c.icon className="w-6 h-6 text-[#B3925B] mb-3" aria-hidden="true" />
            <p className="font-semibold text-[#49392F]">{c.title}</p>
            <p className="text-sm text-[#49392F]/60">{c.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
