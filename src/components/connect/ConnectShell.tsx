import { useEffect, useState, useCallback, createContext, useContext } from 'react'
import { Navigate, Outlet, useLocation, useNavigate, Link } from 'react-router-dom'
import {
  Sparkles,
  Settings as SettingsIcon,
  GraduationCap,
  MessagesSquare,
  ClipboardList,
  BarChart3,
  Users,
  CalendarDays,
  Megaphone,
  FileBarChart,
  Plug,
  LayoutDashboard,
  MessageCircle,
  ArrowLeft,
  Bot,
  Home,
} from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ConnectMobileNav } from '@/components/connect/ConnectMobileNav'

/* =====================================================================
 * LFG CONNECT AI — shell próprio (Fase 1), visual marfim/areia/dourado
 * Módulos futuros visíveis como "Em breve" SEM dados fictícios.
 * NÃO altera a identidade visual nem a navegação do LFG Clinic.
 * ===================================================================== */

export const CONNECT_COLORS = {
  marfim: '#F5F0E7',
  areia: '#D8C4AA',
  dourado: '#B3925B',
  terracota: '#AB7056',
  marrom: '#49392F',
}

/** Módulos Fase 2/3 — apenas marcados como "Em breve" (sem dados fictícios). */
export const CONNECT_FUTURE_MODULES = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Conversas', icon: MessageCircle },
  { label: 'Leads', icon: Users },
  { label: 'Agenda', icon: CalendarDays },
  { label: 'Campanhas', icon: Megaphone },
  { label: 'Relatórios', icon: FileBarChart },
  { label: 'Integrações (WhatsApp e Google Agenda)', icon: Plug },
] as const

export const FUTURE_MODULE_LABELS: Record<string, string> = {
  Dashboard: 'Acompanhe os resultados do atendimento automático.',
  Conversas: 'Central das conversas de WhatsApp (Fase 2 — quando o WhatsApp real for conectado).',
  Leads: 'Funil completo de leads com os 14 status (Fase 2).',
  Agenda: 'Google Agenda integrado (Fase 2).',
  Campanhas: 'Envio real de campanhas por WhatsApp (Fase 2).',
  Relatórios: 'Relatórios periódicos de atendimento (Fase 3).',
  'Integrações (WhatsApp e Google Agenda)':
    'Conexão oficial do WhatsApp Business e do Google Agenda (Fase 2).',
}

interface ConnectNavUser {
  name?: string
  email?: string
}

export function ConnectShell({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const base = '/connect'
  const items = [
    { label: 'Configurações', path: `${base}/configuracoes`, icon: SettingsIcon },
    { label: 'Treinar minha IA', path: `${base}/treinar`, icon: GraduationCap },
    { label: 'Simulador', path: `${base}/simulador`, icon: MessagesSquare },
    { label: 'Controle de atendimento', path: `${base}/controle`, icon: ClipboardList },
  ]

  const title =
    location.pathname === base ||
    location.pathname === `${base}/` ||
    location.pathname === `${base}/configuracoes`
      ? 'Configurações'
      : location.pathname.startsWith(`${base}/treinar`)
        ? 'Treinar minha IA'
        : location.pathname.startsWith(`${base}/simulador`)
          ? 'Simulador'
          : location.pathname.startsWith(`${base}/controle`)
            ? 'Controle de atendimento'
            : 'LFG Connect AI'

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + '/')

  return (
    <div className="min-h-dvh flex bg-[#F5F0E7]">
      {/* Sidebar desktop */}
      <aside className="hidden md:flex flex-col w-64 bg-[#49392F] fixed inset-y-0 left-0 z-30">
        <div className="flex items-center gap-3 px-5 py-6">
          <div className="w-10 h-10 rounded-xl bg-[#B3925B] flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-serif-title font-bold text-lg text-[#F5F0E7] leading-none">
              LFG Connect
            </h1>
            <p className="text-[10px] text-[#D8C4AA] tracking-wider uppercase mt-1">Connect AI</p>
          </div>
        </div>
        <nav className="px-3 space-y-1 flex-1 min-h-0 overflow-y-auto">
          {items.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={cn(
                'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors',
                isActive(item.path)
                  ? 'bg-[#B3925B]/25 text-[#F5F0E7] font-semibold'
                  : 'text-[#D8C4AA]/80 hover:bg-white/5 hover:text-[#F5F0E7]',
              )}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </Link>
          ))}
          <div className="pt-4 mt-4 border-t border-white/10">
            <p className="px-3.5 pb-2 text-[10px] font-semibold uppercase tracking-wider text-[#D8C4AA]/60">
              Em breve
            </p>
            {CONNECT_FUTURE_MODULES.map((m) => (
              <div
                key={m.label}
                className="flex items-center gap-3 px-3.5 py-2 text-sm text-[#D8C4AA]/40 cursor-not-allowed"
                title="Disponível na próxima fase"
              >
                <m.icon className="w-4 h-4" />
                <span className="flex-1 truncate">{m.label}</span>
                <span className="text-[9px] bg-white/5 rounded-full px-1.5 py-0.5">breve</span>
              </div>
            ))}
          </div>
        </nav>
        <div className="p-4 border-t border-white/10">
          <Button
            variant="ghost"
            className="w-full justify-start text-[#D8C4AA] hover:text-white hover:bg-white/5"
            onClick={() => navigate('/')}
          >
            <Home className="w-4 h-4 mr-2" /> Voltar ao LFG Clinic
          </Button>
          <p className="px-1 mt-2 text-[10px] text-[#D8C4AA]/50 truncate">
            {user?.name || user?.email || ''}
          </p>
        </div>
      </aside>

      {/* Drawer mobile */}
      <ConnectMobileNav />

      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-[#F5F0E7]/90 backdrop-blur-md border-b border-[#D8C4AA] px-4 md:px-8 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden text-[#49392F] shrink-0"
              onClick={() => {
                const ev = new CustomEvent('connect:toggle-nav')
                window.dispatchEvent(ev)
              }}
              aria-label="Abrir menu do Connect"
            >
              <ArrowLeft className="w-5 h-5 rotate-180" />
            </Button>
            <h1 className="font-serif-title text-lg md:text-xl font-bold text-[#49392F] truncate">
              {title}
            </h1>
            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#AB7056] bg-[#AB7056]/10 rounded-full px-2 py-0.5">
              <Bot className="w-3 h-3" /> Fase 1
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ConnectPauseBadge />
            <Button
              asChild
              variant="outline"
              size="sm"
              className="border-[#B3925B] text-[#49392F] bg-white/60 hover:bg-[#B3925B]/15 hover:text-[#49392F] focus-visible:ring-[#B3925B]"
            >
              <Link to="/" aria-label="Voltar ao LFG Clinic">
                <ArrowLeft className="w-4 h-4 mr-1" aria-hidden="true" />
                <span className="hidden sm:inline">Voltar ao LFG Clinic</span>
                <span className="sm:hidden">LFG Clinic</span>
              </Link>
            </Button>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  )
}

/** Badge no topo: mostra quando a Geovanna está em pausa geral. */
export function ConnectPauseBadge() {
  const { paused } = useConnectSettingsContext()
  if (!paused) return null
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#AB7056] rounded-full px-3 py-1">
      <Bot className="w-3.5 h-3.5" /> IA em pausa
    </span>
  )
}

/* =====================================================================
 * Contexto compartilhado (settings) — evita re-fetch em cada página
 * ===================================================================== */

interface ConnectSettingsState {
  settings: ConnectSettingsRecordLike | null
  paused: boolean
  logoUrl: string
  assistantName: string
  refresh: () => void
}

interface ConnectSettingsRecordLike {
  id: string
  assistant_name?: string
  default_greeting?: string
  ai_paused?: boolean
  logo_url?: string
  timezone?: string
}

const ConnectSettingsContext = createContext<ConnectSettingsState>({
  settings: null,
  paused: false,
  logoUrl: '',
  assistantName: 'Geovanna',
  refresh: () => {},
})

export const useConnectSettingsContext = () => useContext(ConnectSettingsContext)

export function ConnectSettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<ConnectSettingsRecordLike | null>(null)
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    let alive = true
    import('@/services/connect').then(({ getConnectSettings }) =>
      getConnectSettings().then((s) => {
        if (alive) setSettings(s)
      }),
    )
    return () => {
      alive = false
    }
  }, [version])

  return (
    <ConnectSettingsContext.Provider
      value={{
        settings,
        paused: !!settings?.ai_paused,
        logoUrl: settings?.logo_url || '',
        assistantName: settings?.assistant_name || 'Geovanna',
        refresh,
      }}
    >
      {children}
    </ConnectSettingsContext.Provider>
  )
}

/* =====================================================================
 * Shell de rota: exige login e aplica o provider
 * ===================================================================== */

export function ConnectRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#F5F0E7]">
        <div className="animate-spin w-8 h-8 border-2 border-[#B3925B] border-t-transparent rounded-full" />
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  return (
    <ConnectSettingsProvider>
      <ConnectShell>
        <Outlet />
      </ConnectShell>
    </ConnectSettingsProvider>
  )
}

/** Link discreto de volta ao LFG Clinic (usado dentro das páginas). */
export function ConnectBackToClinic() {
  return (
    <Link to="/" className="text-xs text-[#AB7056] hover:underline inline-flex items-center gap-1">
      <ArrowLeft className="w-3 h-3" /> LFG Clinic
    </Link>
  )
}

export { Sparkles, SettingsIcon }
