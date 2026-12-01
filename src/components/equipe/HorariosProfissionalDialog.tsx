/**
 * LFG CONNECT FASE 2C.1 — horários de atendimento do profissional, editados na
 * ABA EQUIPE (pedido da proprietária) sem duplicar estruturas: o editor é o
 * MESMO componente das Configurações do Connect (DisponibilidadeSection), com
 * o profissional pré-selecionado e travado pelo cartão clicado.
 *
 * Permissões (validadas também no hook servidor connect_disponibilidade.js):
 *  - admin (users.role = 'admin') edita todos os profissionais da clínica;
 *  - profissional autorizado (professionals.user = usuário logado) edita
 *    APENAS a própria disponibilidade — os demais cartões abrem o editor em
 *    modo somente leitura.
 *
 * Conflitos com consultas já agendadas são APENAS INFORMADOS — nada é
 * cancelado nem remarcado automaticamente.
 */
import { useEffect, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { useAuth } from '@/hooks/use-auth'
import { DisponibilidadeSection } from '@/components/connect/DisponibilidadeSection'
import type { ProfessionalRecord } from '@/services/professionals'

interface Props {
  prof: ProfessionalRecord | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function HorariosProfissionalDialog({ prof, open, onOpenChange }: Props) {
  const { user } = useAuth()
  const podeEditarAdmin =
    String((user as unknown as Record<string, unknown>)?.role || '') === 'admin'
  const meuProfissional =
    String((prof as unknown as Record<string, unknown>)?.user || '') === String(user?.id || '')
  const podeEditar = !!prof && (podeEditarAdmin || meuProfissional)

  // Remonta a seção a cada abertura/troca de profissional (recarrega do banco).
  const [chave, setChave] = useState(0)
  useEffect(() => {
    if (open) setChave((k) => k + 1)
  }, [open, prof?.id])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto bg-[#FAF7F2] border-[#EDE3D8] sm:max-w-xl"
        onCloseAutoFocus={() => setChave((k) => k + 1)}
      >
        <DialogHeader>
          <DialogTitle className="font-serif-title text-[#2D1B14]">
            <span className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-[#B3925B]" aria-hidden="true" />
              Horários de atendimento — {prof?.name || 'Profissional'}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6B4F42]">
            {podeEditar
              ? 'Configure os dias, horários e intervalos deste profissional. Eles valem para a agenda nativa e para a Geovanna.'
              : 'Somente leitura — apenas o próprio profissional ou um administrador pode editar estes horários.'}
          </DialogDescription>
        </DialogHeader>
        {prof && (
          <div key={chave}>
            <DisponibilidadeSection
              papel={podeEditarAdmin ? 'admin' : 'profissional'}
              initialProfessionalId={prof.id}
              readOnlyOverride={podeEditar ? null : { id: prof.id, name: prof.name }}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
