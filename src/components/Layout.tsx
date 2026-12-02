import { useEffect, useMemo, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import {
  LayoutDashboard,
  Calendar,
  Users,
  FileText,
  UserPlus,
  MessageCircle,
  Wallet,
  Receipt,
  Target,
  Package,
  UserCog,
  BarChart3,
  Boxes,
  Brain,
  Settings,
  LogOut,
  Menu,
  ClipboardList,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from '@/components/ui/sheet'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

/* =====================================================================
 * LFG Clinic — Premium Design System 1.0
 * Menu lateral agrupado, recolhível (só ícones), perfil no rodapé.
 * LFG Connect AI segue fixado sticky-bottom + atalho no menu do avatar.
 * ===================================================================== */

type NavLeaf = { label: string; path: string; icon: typeof Calendar }
type NavGroup = { label: string; items: NavLeaf[] }

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Visão geral',
    items: [{ label: 'Dashboard', path: '/', icon: LayoutDashboard }],
  },
  {
    label: 'Atendimento',
    items: [
      { label: 'Agenda', path: '/agenda', icon: Calendar },
      { label: 'Pacientes', path: '/pacientes', icon: Users },
      { label: 'Planejamento', path: '/vendas', icon: ClipboardList },
      { label: 'Documentos', path: '/lfg-intelligence', icon: FileText },
    ],
  },
  {
    label: 'Relacionamento',
    items: [
      { label: 'Leads/CRM', path: '/leads', icon: UserPlus },
      { label: 'Conversas', path: '/conversas', icon: MessageCircle },
    ],
  },
  {
    label: 'Gestão',
    items: [
      { label: 'Financeiro', path: '/financeiro', icon: Wallet },
      { label: 'Precificação', path: '/tabela-precos', icon: Receipt },
      { label: 'Metas', path: '/metas', icon: Target },
      { label: 'Estoque', path: '/estoque', icon: Package },
      { label: 'Equipe', path: '/equipe', icon: UserCog },
      { label: 'Relatórios', path: '/indicadores', icon: BarChart3 },
    ],
  },
  {
    label: 'Administração',
    items: [{ label: 'Configurações', path: '/configuracoes', icon: Settings }],
  },
]

/** Itens existentes que ficaram fora dos grupos temáticos — módulos de apoio. */
const NAV_EXTRA: NavLeaf[] = [
  { label: 'Vendas', path: '/vendas', icon: BarChart3 },
  { label: 'Banco de Implantes', path: '/banco-implantes', icon: Boxes },
]

const connectNavItem = { label: 'LFG Connect AI', path: '/connect', icon: Sparkles }

const pageTitles: Record<string, string> = {
  '/': 'Dashboard',
  '/leads': 'Leads & Captação',
  '/conversas': 'Conversas & Relacionamento',
  '/agenda': 'Agenda',
  '/vendas': 'Vendas & Propostas',
  '/pacientes': 'Pacientes',
  '/equipe': 'Equipe & Profissionais',
  '/metas': 'Metas & Objetivos',
  '/indicadores': 'Indicadores',
  '/lfg-intelligence': 'LFG Intelligence',
  '/banco-implantes': 'Banco de Implantes',
  '/financeiro': 'Financeiro',
  '/estoque': 'Estoque',
  '/tabela-precos': 'Tabela de Preços',
  '/configuracoes': 'Configurações',
}

const ACTIVE = 'bg-white/12 text-white font-semibold'
const ACTIVE_BAR = 'absolute left-0 top-1.5 bottom-1.5 w-1 bg-champagne rounded-r-full'
const IDLE = 'text-white/75 hover:bg-white/8 hover:text-white'

function initials(name?: string) {
  const n = (name || '').trim()
  if (!n) return 'U'
  const parts = n.split(/\s+/)
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase()
}

function firstName(name?: string) {
  return (name || '').trim().split(/\s+/)[0] || 'Profissional'
}

function Monogram({ size = 'md' }: { size?: 'md' | 'sm' }) {
  return (
    <div
      className={cn(
        'shrink-0 rounded-lg bg-white/10 border border-champagne/45 flex items-center justify-center',
        size === 'md' ? 'w-9 h-9' : 'w-7 h-7',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'font-monogram text-champagne leading-none',
          size === 'md' ? 'text-base' : 'text-xs',
        )}
      >
        LFG
      </span>
    </div>
  )
}

export function Layout() {
  const { user, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  // Colapsado por padrão em telas menores que 1024px (nunca ficou colapsado lá).
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    setCollapsed(!mq.matches)
  }, [])

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }),
    [],
  )

  const getTitle = () => {
    if (location.pathname.startsWith('/pacientes/')) return 'Prontuário do Paciente'
    return pageTitles[location.pathname] || 'LFG Clinic'
  }

  const isLeafActive = (leaf: NavLeaf) =>
    leaf.path === '/'
      ? location.pathname === '/'
      : location.pathname === leaf.path || location.pathname.startsWith(leaf.path + '/')

  const groupHasActive = (g: NavGroup) => g.items.some(isLeafActive)

  const renderGroupLabel = (label: string) =>
    collapsed ? (
      <div className="mx-auto my-1.5 h-px w-6 bg-white/15" aria-hidden="true" />
    ) : (
      <p
        className="px-2.5 mb-0.5 mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/55"
        aria-hidden="true"
      >
        {label}
      </p>
    )

  const renderLeaf = (leaf: NavLeaf) => {
    const active = isLeafActive(leaf)
    const Icon = leaf.icon
    return (
      <Link
        key={leaf.path}
        to={leaf.path}
        title={collapsed ? leaf.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/70 relative',
          collapsed && 'justify-center px-0',
          active ? ACTIVE : IDLE,
        )}
      >
        {active && <span className={ACTIVE_BAR} aria-hidden="true" />}
        <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-champagne' : 'opacity-80')} />
        <span className={cn('truncate', collapsed && 'sr-only')}>{leaf.label}</span>
      </Link>
    )
  }

  const renderNav = () => (
    <div className="flex flex-col h-full min-h-0 bg-petro text-white">
      {/* Marca */}
      <div
        className={cn(
          'shrink-0 flex items-center gap-3 px-4 py-3 border-b border-white/10',
          collapsed && 'justify-center px-2',
        )}
      >
        <Monogram />
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight text-white">LFG Clinic</p>
            <p className="text-[10px] text-white/55 truncate leading-tight mt-0.5">
              Inteligência em gestão clínica
            </p>
          </div>
        )}
      </div>

      {/* Grupos + itens extras */}
      <nav
        className={cn(
          'flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 pb-2 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.12)_transparent] [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/10',
          collapsed && 'px-1.5',
        )}
        aria-label="Menu principal"
      >
        {NAV_GROUPS.map((g) => (
          <div key={g.label}>
            {renderGroupLabel(g.label)}
            <div className="space-y-0.5">
              {g.items.map((leaf) => renderLeaf({ ...leaf, icon: leaf.icon }))}
            </div>
          </div>
        ))}
        {/* Módulos existentes fora dos grupos temáticos — sem grupo próprio */}
        {NAV_EXTRA.map((leaf) => (
          <div key={leaf.path} className="mt-1">
            {renderLeaf(leaf)}
          </div>
        ))}
        {/* LFG Connect AI — fixado no fim, sempre visível (comportamento preservado) */}
        <div className="sticky bottom-0 mt-1 pt-1.5 pb-0.5 bg-gradient-to-t from-petro via-petro to-transparent">
          {(() => {
            const item = connectNavItem
            const active = location.pathname.startsWith(item.path)
            const Icon = item.icon
            return (
              <Link
                to={item.path}
                title={collapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ring-1 ring-champagne/40 bg-champagne/15 text-champagne hover:bg-champagne/25',
                  collapsed && 'justify-center px-0',
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className={cn('flex-1 truncate', collapsed && 'sr-only')}>{item.label}</span>
              </Link>
            )
          })()}
        </div>
      </nav>

      {/* Perfil no rodapé */}
      <div className="shrink-0 border-t border-white/10 p-2.5">
        <div
          className={cn(
            'flex items-center gap-2.5 rounded-lg px-2 py-2',
            collapsed && 'justify-center px-0',
          )}
        >
          <Avatar className="w-8 h-8 border border-champagne/50">
            <AvatarFallback className="bg-champagne/90 text-petro text-xs font-bold">
              {initials(user?.name)}
            </AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{user?.name || 'Usuário'}</p>
              <p className="text-[10px] text-white/55 truncate">{user?.email}</p>
            </div>
          )}
        </div>
        {!collapsed && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              signOut()
              navigate('/login')
            }}
            className="w-full justify-start text-white/70 hover:text-white hover:bg-white/10 h-8 mt-1"
          >
            <LogOut className="w-3.5 h-3.5" /> Sair
          </Button>
        )}
      </div>
    </div>
  )

  return (
    <div className="min-h-dvh flex bg-surface-page">
      {/* Sidebar desktop (recolhível) */}
      <aside
        className={cn(
          'hidden md:flex flex-col fixed inset-y-0 left-0 z-30 transition-[width] duration-200',
          collapsed ? 'w-[64px]' : 'w-60',
        )}
      >
        {renderNav()}
      </aside>

      <div
        className={cn(
          'flex-1 flex flex-col min-w-0 transition-[padding] duration-200',
          collapsed ? 'md:pl-[64px]' : 'md:pl-60',
        )}
      >
        {/* Cabeçalho compacto */}
        <header className="sticky top-0 z-20 bg-surface-page/90 backdrop-blur-md border-b border-surface-border px-4 md:px-6 py-2.5 flex items-center gap-3">
          {/* Menu mobile */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden text-ink"
                aria-label="Abrir menu"
              >
                <Menu className="w-5 h-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="p-0 w-64 border-r-0 [&>button]:hidden">
              <SheetTitle className="sr-only">Menu de navegação</SheetTitle>
              <div className="relative h-full">
                {renderNav()}
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute right-2 top-3 text-white/70 hover:text-white hover:bg-white/10"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Fechar menu"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </SheetContent>
          </Sheet>

          {/* Botão recolher/expandir (desktop) */}
          <Button
            variant="ghost"
            size="icon"
            className="hidden md:inline-flex text-ink-soft hover:text-ink"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4.5 h-4.5" />
            ) : (
              <PanelLeftClose className="w-4.5 h-4.5" />
            )}
          </Button>

          <h1 className="text-base md:text-lg font-semibold text-ink truncate">{getTitle()}</h1>

          <div className="hidden lg:flex items-center gap-2 text-xs text-ink-soft min-w-0">
            <span className="text-surface-border" aria-hidden="true">
              ·
            </span>
            <span className="truncate capitalize-first">{todayLabel}</span>
            <span className="text-surface-border" aria-hidden="true">
              ·
            </span>
            <span className="truncate font-medium text-ink-soft">LFG Clinic</span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            {/* Clínica ativa (single-clínica hoje; label simples, sem seletor) */}
            <span className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white px-3 py-1 text-xs font-medium text-ink-soft">
              <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
              Clínica ativa: LFG Clinic
            </span>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="rounded-full p-0.5 h-auto focus-visible:ring-champagne"
                  aria-label="Menu do usuário"
                >
                  <Avatar className="w-8 h-8 border border-champagne/50">
                    <AvatarFallback className="bg-champagne/90 text-petro text-xs font-bold">
                      {initials(user?.name)}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <div className="px-3 py-2 border-b border-surface-border">
                  <p className="text-xs font-semibold text-ink">{user?.name || 'Profissional'}</p>
                  <p className="text-[10px] text-ink-soft">{user?.email}</p>
                </div>
                <DropdownMenuItem onClick={() => navigate('/connect')}>
                  <Sparkles className="w-4 h-4 mr-2 text-champagne" /> LFG Connect AI
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate('/lfg-intelligence')}>
                  <Brain className="w-4 h-4 mr-2 text-petro" /> LFG Intelligence
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    signOut()
                    navigate('/login')
                  }}
                  className="text-alert"
                >
                  <LogOut className="w-4 h-4 mr-2" /> Sair do sistema
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
