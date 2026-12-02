import { useEffect, useState } from 'react'
import { useLocation, Link } from 'react-router-dom'
import {
  X,
  Sparkles,
  ArrowLeft,
  Settings as SettingsIcon,
  GraduationCap,
  MessagesSquare,
  ClipboardList,
  LayoutDashboard,
  MessageCircle,
  Users,
  Megaphone,
  FileBarChart,
  Plug,
  Home,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { CONNECT_FUTURE_MODULES, FUTURE_MODULE_LABELS } from '@/components/connect/ConnectShell'

/* Menu lateral do LFG Connect AI em telas pequenas (drawer via evento).
 * Mesma identidade petróleo/champagne da sidebar desktop. */

const items = [
  { label: 'Configurações', path: '/connect/configuracoes', icon: SettingsIcon },
  { label: 'Treinar minha IA', path: '/connect/treinar', icon: GraduationCap },
  { label: 'Simulador', path: '/connect/simulador', icon: MessagesSquare },
  { label: 'Controle de atendimento', path: '/connect/controle', icon: ClipboardList },
]

export function ConnectMobileNav() {
  const [open, setOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    const toggle = () => setOpen((o) => !o)
    const close = () => setOpen(false)
    window.addEventListener('connect:toggle-nav', toggle)
    return () => window.removeEventListener('connect:toggle-nav', toggle)
  }, [])

  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + '/')

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-petro-deep/50 md:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-72 md:hidden transition-transform duration-300 motion-reduce:transition-none',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-hidden={!open}
      >
        <div className="flex flex-col h-full bg-petro border-r border-petro-deep">
          <div className="flex items-center gap-3 px-5 py-5">
            <div className="w-10 h-10 rounded-xl bg-champagne flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-petro" />
            </div>
            <div>
              <p className="font-serif-title font-bold text-lg text-white leading-none">
                LFG Connect
              </p>
              <p className="text-[10px] text-champagne tracking-wider uppercase mt-1">Connect AI</p>
            </div>
            <button
              className="ml-auto p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/5"
              onClick={() => setOpen(false)}
              aria-label="Fechar menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <nav className="px-3 space-y-1 flex-1 min-h-0 overflow-y-auto">
            {items.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors',
                  isActive(item.path)
                    ? 'bg-champagne/25 text-white font-semibold'
                    : 'text-white/75 hover:bg-white/5 hover:text-white',
                )}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            ))}
            <div className="pt-4 mt-4 border-t border-white/10">
              <p className="px-3.5 pb-2 text-[10px] font-semibold uppercase tracking-wider text-white/40">
                Em breve
              </p>
              {CONNECT_FUTURE_MODULES.map((m) => (
                <div
                  key={m.label}
                  className="flex items-center gap-3 px-3.5 py-2 text-sm text-white/35 cursor-not-allowed"
                  title={FUTURE_MODULE_LABELS[m.label] || 'Disponível na próxima fase'}
                >
                  <m.icon className="w-4 h-4" />
                  <span className="flex-1 truncate">{m.label}</span>
                  <span className="text-[9px] bg-white/5 rounded-full px-1.5 py-0.5">breve</span>
                </div>
              ))}
            </div>
          </nav>
          <div className="p-4 border-t border-white/10">
            <Link
              to="/"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-white/75 hover:text-white hover:bg-white/5"
            >
              <ArrowLeft className="w-4 h-4" /> Voltar ao LFG Clinic
            </Link>
          </div>
        </div>
      </aside>
    </>
  )
}
