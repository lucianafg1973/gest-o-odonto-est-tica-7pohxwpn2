import { useEffect } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { useIsMobile } from '@/hooks/use-mobile'
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Menu, Sparkles, Home } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import { CONNECT_FUTURE_MODULES, FUTURE_MODULE_LABELS } from '@/components/connect/ConnectShell'

/* =====================================================================
 * MOBILE NAV do Connect — drawer iPhone-first, disparado pelo header do
 * shell via evento 'connect:toggle-nav'.
 * ===================================================================== */

const items = [
  { label: 'Configurações', path: '/connect/configuracoes' },
  { label: 'Treinar minha IA', path: '/connect/treinar' },
  { label: 'Simulador', path: '/connect/simulador' },
  { label: 'Controle de atendimento', path: '/connect/controle' },
]

export function ConnectMobileNav() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const location = { pathname: window.location.pathname }

  useEffect(() => {
    const handler = () => setOpen(true)
    window.addEventListener('connect:toggle-nav', handler)
    return () => window.removeEventListener('connect:toggle-nav', handler)
  }, [])

  if (!isMobile) return null

  const isActive = (path: string) => location.pathname.startsWith(path)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <span className="hidden" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="left" className="p-0 w-72 bg-[#49392F] border-r-0">
        <SheetTitle className="sr-only">Menu do Connect</SheetTitle>
        <div className="flex flex-col h-full py-6 px-4">
          <div className="flex items-center gap-3 px-2 mb-6">
            <div className="w-10 h-10 rounded-xl bg-[#B3925B] flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-serif-title font-bold text-lg text-[#F5F0E7] leading-none">
                LFG Connect
              </p>
              <p className="text-[10px] text-[#D8C4AA] tracking-wider uppercase mt-1">Connect AI</p>
            </div>
          </div>
          <nav className="space-y-1 flex-1">
            {items.map((it) => (
              <button
                key={it.path}
                onClick={() => {
                  setOpen(false)
                  navigate(it.path)
                }}
                className={cn(
                  'w-full text-left flex items-center px-3.5 py-2.5 rounded-xl text-sm font-medium',
                  isActive(it.path)
                    ? 'bg-[#B3925B]/25 text-[#F5F0E7] font-semibold'
                    : 'text-[#D8C4AA]/80 hover:bg-white/5',
                )}
              >
                {it.label}
              </button>
            ))}
            <div className="pt-4 mt-4 border-t border-white/10">
              <p className="px-3.5 pb-2 text-[10px] font-semibold uppercase tracking-wider text-[#D8C4AA]/60">
                Em breve
              </p>
              {CONNECT_FUTURE_MODULES.map((m) => (
                <div
                  key={m.label}
                  className="flex items-center gap-3 px-3.5 py-2 text-sm text-[#D8C4AA]/40 cursor-not-allowed"
                  title={FUTURE_MODULE_LABELS[m.label] || 'Disponível na próxima fase'}
                >
                  <m.icon className="w-4 h-4 shrink-0" />
                  <span className="flex-1 truncate">{m.label}</span>
                </div>
              ))}
            </div>
          </nav>
          <Button
            variant="ghost"
            className="justify-start text-[#D8C4AA] hover:text-white hover:bg-white/5"
            onClick={() => {
              setOpen(false)
              navigate('/')
            }}
          >
            <Home className="w-4 h-4 mr-2" /> Voltar ao LFG Clinic
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
