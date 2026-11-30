import { useCallback, useEffect, useState } from 'react'
import { Bot, Pause, Play, ShieldAlert, UserCheck, Loader2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import {
  CONNECT_CLINIC,
  createControlEvent,
  getConnectSettings,
  listControlNumbers,
  updateConnectSettings,
  updateConversationControl,
  updateNumberControl,
  type ConnectControlNumberRecord,
  type ConnectConversationRecord,
} from '@/services/connect'

/* =====================================================================
 * CONTROLE DE ATENDIMENTO — pausa geral, por número e por conversa;
 * transferência humana e retomada manual. Tudo gravado nas coleções
 * connect_* reais: connect_settings (pausa geral), connect_numbers
 * (pausa por número) e connect_conversations (pausa por conversa).
 * ===================================================================== */

const BR_PHONE = (n: string) => {
  const d = n.replace(/\D/g, '')
  if (d.length === 13) return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`
  if (d.length === 12) return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 8)}-${d.slice(8)}`
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return n
}

export function Controle() {
  const { toast } = useToast()
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof getConnectSettings>>>(null)
  const [conversas, setConversas] = useState<ConnectConversationRecord[]>([])
  const [numeros, setNumeros] = useState<ConnectControlNumberRecord[]>([])
  const [novoNumero, setNovoNumero] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [s, c, n] = await Promise.all([
        getConnectSettings(),
        listControlNumbers(),
        // conversas de simulação da clínica (origem=simulacao)
        (await import('@/services/connect')).getSimulationConversations(),
      ])
      setSettings(s)
      setNumeros(c)
      setConversas(n)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar controle',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  /* ---------------- Pausa geral (connect_settings.ai_paused) ---------------- */
  const setPausaGeral = async (paused: boolean) => {
    if (!settings) return
    setBusy(true)
    try {
      const s = await updateConnectSettings(settings.id, { ai_paused: paused })
      setSettings(s)
      await createControlEvent({
        action: paused ? 'pausa_geral_ativada' : 'pausa_geral_desativada',
        detail: paused ? 'Pausa geral ativada pela equipe' : 'Pausa geral desativada — IA retomou',
      })
      toast({ title: paused ? 'IA em pausa geral' : 'IA retomada' })
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar pausa geral',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
    }
  }

  /* ---------------- Pausa por número (connect_numbers) ---------------- */
  const addNumero = async () => {
    const digits = novoNumero.replace(/\D/g, '')
    if (digits.length < 10) {
      toast({
        title: 'Número inválido',
        description: 'Informe DDD + número.',
        variant: 'destructive',
      })
      return
    }
    setBusy(true)
    try {
      await updateNumberControl(digits, { clinic: CONNECT_CLINIC, ai_paused: true, active: true })
      await createControlEvent({
        action: 'pausa_numero_ativada',
        message_ref: digits,
        detail: 'Pausa por número ativada pela equipe',
      })
      setNovoNumero('')
      await load()
      toast({ title: 'Número pausado', description: BR_PHONE(digits) })
    } catch (err: any) {
      toast({
        title: 'Erro ao pausar número',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
    }
  }

  const toggleNumber = async (n: ConnectControlNumberRecord, field: 'ai_paused' | 'active') => {
    setBusy(true)
    try {
      await updateNumberControl(n.id, { [field]: !n[field] })
      await createControlEvent({
        action:
          field === 'ai_paused'
            ? !n[field]
              ? 'pausa_numero_ativada'
              : 'pausa_numero_desativada'
            : 'numero_reativado',
        message_ref: n.number,
        detail: field === 'ai_paused' ? 'Pausa por número alterada' : 'Número reativado',
      })
      await load()
      toast({ title: field === 'ai_paused' ? 'Pausa do número alterada' : 'Número reativado' })
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
    }
  }

  /* ---------------- Pausa / transferência por conversa ---------------- */
  const toggleConversa = async (
    c: ConnectConversationRecord,
    field: 'ai_paused' | 'human_takeover',
  ) => {
    setBusy(true)
    try {
      await updateConversationControl(c.id, { [field]: !c[field] })
      await createControlEvent({
        action:
          field === 'ai_paused'
            ? !c[field]
              ? 'pausa_conversa_ativada'
              : 'pausa_conversa_desativada'
            : !c[field]
              ? 'transferencia_humano'
              : 'retomada_ia',
        conversation: c.id,
        detail:
          field === 'ai_paused'
            ? 'Pausa de conversa alterada no Controle'
            : !c[field]
              ? 'Atendimento transferido para humano'
              : 'IA retomou a conversa',
      })
      await load()
      toast({
        title:
          field === 'ai_paused'
            ? !c[field]
              ? 'Conversa pausada'
              : 'Conversa retomada'
            : !c[field]
              ? 'Transferida para humano'
              : 'IA retomou a conversa',
      })
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-xl font-serif-title font-bold text-[#49392F]">
          Controle de atendimento
        </h2>
        <p className="text-sm text-[#49392F]/70">
          Pausa geral, por número e por conversa, transferência humana e retomada — tudo gravado nas
          coleções connect_* e auditado.
        </p>
      </header>

      {loading ? (
        <div className="flex items-center gap-2 text-[#49392F]/60 py-8 justify-center">
          <Loader2 className="w-5 h-5 animate-spin" /> Carregando estado atual…
        </div>
      ) : (
        <>
          {/* Pausa geral */}
          <Card className="bg-white border-[#D8C4AA]">
            <CardContent className="p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {settings?.ai_paused ? (
                  <Pause className="w-6 h-6 text-[#AB7056]" />
                ) : (
                  <Bot className="w-6 h-6 text-[#B3925B]" />
                )}
                <div>
                  <p className="font-semibold text-[#49392F]">Pausa geral da IA</p>
                  <p className="text-xs text-[#49392F]/60">
                    {settings?.ai_paused
                      ? 'A Geovanna está pausada para TODOS os contatos.'
                      : 'A Geovanna está ativa.'}
                  </p>
                </div>
              </div>
              <Switch
                checked={!!settings?.ai_paused}
                onCheckedChange={setPausaGeral}
                disabled={busy}
                aria-label="Pausa geral da IA"
              />
            </CardContent>
          </Card>

          {/* Pausa por número */}
          <Card className="bg-white border-[#D8C4AA]">
            <CardContent className="p-4 space-y-3">
              <p className="font-semibold text-[#49392F]">Pausa por número</p>
              <div className="flex gap-2">
                <Input
                  value={novoNumero}
                  onChange={(e) => setNovoNumero(e.target.value)}
                  placeholder="Ex.: 5511987654321"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label="Número para pausar"
                  className="bg-[#F5F0E7] border-[#D8C4AA]"
                />
                <Button
                  onClick={addNumero}
                  disabled={busy || !novoNumero.trim()}
                  className="bg-[#B3925B] hover:bg-[#9C7E4D] text-white"
                >
                  <Plus className="w-4 h-4 mr-1" /> Pausar
                </Button>
              </div>
              {numeros.length === 0 ? (
                <p className="text-xs text-[#49392F]/50">
                  Nenhum número com controle individual ainda.
                </p>
              ) : (
                <ul className="divide-y divide-[#D8C4AA]/50">
                  {numeros.map((n) => (
                    <li key={n.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#49392F]">{BR_PHONE(n.number)}</p>
                        <p className="text-[11px] text-[#49392F]/50">
                          {n.ai_paused ? 'IA pausada' : 'IA ativa'}
                          {n.active === false ? ' · número desativado' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-xs text-[#49392F]">
                          <Switch
                            checked={!!n.ai_paused}
                            onCheckedChange={() => toggleNumber(n, 'ai_paused')}
                            disabled={busy}
                            aria-label={`Pausar IA para ${BR_PHONE(n.number)}`}
                          />
                          Pausa
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-[#49392F]">
                          <Switch
                            checked={n.active !== false}
                            onCheckedChange={() => toggleNumber(n, 'active')}
                            disabled={busy}
                            aria-label={`Ativar número ${BR_PHONE(n.number)}`}
                          />
                          Ativo
                        </label>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Conversas (simulação, Fase 1) */}
          <Card className="bg-white border-[#D8C4AA]">
            <CardContent className="p-4 space-y-3">
              <p className="font-semibold text-[#49392F]">
                Conversas de simulação{' '}
                <span className="text-xs font-normal text-[#49392F]/50">
                  (Fase 1 — sem WhatsApp real)
                </span>
              </p>
              {conversas.length === 0 ? (
                <p className="text-xs text-[#49392F]/50">
                  Nenhuma conversa de simulação ainda. Abra o Simulador e converse com a Geovanna.
                </p>
              ) : (
                <ul className="divide-y divide-[#D8C4AA]/50">
                  {conversas.slice(0, 30).map((c) => (
                    <li key={c.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#49392F] truncate">
                          {c.source === 'simulacao' ? '🧪 Simulação' : BR_PHONE(c.contact || '')}
                          {c.interest_procedure ? ` · ${c.interest_procedure}` : ''}
                          {c.contact_name ? ` · ${c.contact_name}` : ''}
                        </p>
                        <p className="text-[11px] text-[#49392F]/50">
                          {c.funnel_status?.replace(/_/g, ' ') || 'novo'} · atualizada{' '}
                          {new Date(c.updated || c.created).toLocaleString('pt-BR')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => toggleConversa(c, 'ai_paused')}
                          disabled={busy}
                          className="h-7 text-xs"
                        >
                          {c.ai_paused ? (
                            <Play className="w-3 h-3 mr-1" />
                          ) : (
                            <Pause className="w-3 h-3 mr-1" />
                          )}
                          {c.ai_paused ? 'Retomar' : 'Pausar'}
                        </Button>
                        <Button
                          size="sm"
                          variant={c.human_takeover ? 'default' : 'outline'}
                          onClick={() => toggleConversa(c, 'human_takeover')}
                          disabled={busy}
                          className={cn(
                            'h-7 text-xs',
                            c.human_takeover ? 'bg-[#AB7056] hover:bg-[#94604a] text-white' : '',
                          )}
                        >
                          <UserCheck className="w-3 h-3 mr-1" />
                          {c.human_takeover ? 'Retomar IA' : 'Humano'}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <p className="text-[11px] text-[#49392F]/40 flex items-center gap-1">
            <ShieldAlert className="w-3 h-3" />
            Toda ação gera registro em connect_ai_audit (pausa geral, por número, por conversa,
            transferência e retomada).
          </p>
        </>
      )}
    </div>
  )
}
