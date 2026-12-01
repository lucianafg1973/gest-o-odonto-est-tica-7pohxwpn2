import { useEffect, useState } from 'react'

import { HorariosProfissionalDialog } from '@/components/equipe/HorariosProfissionalDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { ProfessionalRecord, getProfessionals } from '@/services/professionals'
import { cn } from '@/lib/utils'

interface EquipeHorariosSectionProps {
  /** Usuário autenticado (users.clinic / users.role) */
  user: any
}

/**
 * Bloco de horários de atendimento dentro da aba Equipe (módulo clínico).
 * Lista os profissionais da clínica e abre a edição de horários de cada um
 * reutilizando o mesmo editor das Configurações do Connect AI
 * (DisponibilidadeSection + connect-disponibilidade.ts), sem duplicar estruturas.
 */
export function EquipeHorariosSection({ user }: EquipeHorariosSectionProps) {
  const { toast } = useToast()
  const [profissionais, setProfissionais] = useState<ProfessionalRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<ProfessionalRecord | null>(null)

  const clinic = (user?.clinic as string) || ''
  const role = (user?.role as string) || ''

  useEffect(() => {
    let cancel = false
    setLoading(true)
    getProfessionals()
      .then((rows) => {
        if (!cancel) setProfissionais(rows)
      })
      .catch((err) => {
        console.error('Erro ao carregar profissionais', err)
        if (!cancel) {
          setProfissionais([])
          toast({
            title: 'Erro ao carregar profissionais',
            description: 'Tente recarregar a página.',
            variant: 'destructive',
          })
        }
      })
      .finally(() => {
        if (!cancel) setLoading(false)
      })
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinic, role])

  if (loading) {
    return (
      <div className="space-y-2" aria-busy="true">
        <p className="text-sm text-muted-foreground">Carregando horários dos profissionais…</p>
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    )
  }

  if (profissionais.length === 0) {
    return (
      <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
        Nenhum profissional cadastrado. Cadastre profissionais no formulário acima para configurar
        os horários de atendimento.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Configure os dias, horários e intervalos de atendimento de cada profissional. Essas
        configurações alimentam a disponibilidade calculada na agenda nativa da clínica.
      </p>
      <ul role="list" className="space-y-2">
        {profissionais.map((prof) => (
          <li
            key={prof.id}
            className={cn(
              'flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3',
              editing?.id === prof.id && 'ring-2 ring-ring',
            )}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium text-foreground">{prof.name}</p>
                {prof.specialty ? (
                  <Badge
                    variant="secondary"
                    className="bg-[#FAF3E3] text-[#7A5C2E] border-[#E5D5B0]"
                  >
                    {prof.specialty}
                  </Badge>
                ) : null}
              </div>
              <p className="text-sm text-muted-foreground">
                {prof.user
                  ? 'Vinculado a um usuário: pode editar os próprios horários no login dele.'
                  : 'Sem usuário vinculado: apenas administradores editam estes horários.'}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-[#B3925B] text-[#7A5C2E] hover:bg-[#FAF3E3] focus-visible:ring-[#B3925B]"
              onClick={() => setEditing(prof)}
            >
              Editar horários
            </Button>
          </li>
        ))}
      </ul>

      <HorariosProfissionalDialog
        prof={editing}
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
      />
    </div>
  )
}
