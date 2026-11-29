import { useCallback, useEffect, useState } from 'react'
import { Bot, Pause, Play, ShieldAlert, UserCheck, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import {
  createControlEvent,
  getConnectSettings,
  getConversations,
  listControlNumbers,
  updateConnectSettings,
  updateConversationControl,
  type ConnectConversationRecord,
  type ConnectControlRecord,
} from '@/services/connect'

/* =====================================================================
 * CONTROLE DE ATENDIMENTO — pausa geral, por número e por conversa;
 * transferência humana e retomada manual. Tudo auditado em
 * connect_ai_audit. Mostra o estado atual (sem dados fictícios).
 * ===================================================================== */

const BR_PHONE = (n: string) => {
  const d = n.replace(/\D/g, '')
  if (d.length === 13) return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`
  if (d.length === 12) return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 8)}-${d.slice(8)}`
  return n
}

export function Controle() {
  const { toast } = useToast()
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof getConnectSettings>>>(null)
  const [conversas, setConversas] = useState<ConnectConversationRecord[]>([])
  const [numeros, setNumeros] = useState<ConnectControlRecord[]>([])
  const [novoNumero, setNovoNumero] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [s, c, n] = await Promise.all([
        getConnectSettings(),
        getConversations(),
        listControlNumbers(),
      ])
      setSettings(s)
      setConversas(c)
      setNumeros(n)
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

  const setPausaGeral = async (paused: boolean) => {
    if (!settings) return
    try {
      const s = await updateConnectSettings({ ai_paused: paused })
      setSettings(s)
      await createControlEvent(
        paused ? 'pause_global_on' : 'pause_global_off',
        paused ? 'Pausa geral ativada pela equipe' : 'Pausa geral desativada — IA retomou',
      )
      toast({ title: paused ? 'IA em pausa geral' : 'IA retomada' })
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar pausa geral',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    }
  }

  const addNumero = async () => {
    const digits = novoNumero.replace(/\D/g, '')
    if (digits.length < 10) {
      toast({ title: 'Número inválido', variant: 'destructive' })
      return
    }
    try {
      await updateConversationControl('number', digits, {
        ai_paused: true,
        human_takeover: false,
      })
      setNovoNumero('')
      await load()
      toast({ title: 'Número pausado' })
    } catch (err: any) {
      toast({
        title: 'Erro ao pausar número',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    }
  }

  const toggleNumber = async (n: ConnectControlRecord, field: 'ai_paused' | 'human_takeover') => {
    try {
      await updateConversationControl('number', n.number, { [field]: !n[field] })
      await load()
      toast({
        title: field === 'ai_paused' ? 'Pausa do número alterada' : 'Transferência alterada',
      })
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    }
  }

  const toggleConversa = async (
    c: ConnectConversationRecord,
    field: 'ai_paused' | 'human_takeover',
  ) => {
    try {
      await updateConversationControl('conversation', c.id, { [field]: !c[field] })
      await load()
      toast({
        title: field === 'ai_paused' ? 'Pausa da conversa alterada' : 'Transferência alterada',
      })
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    }
  }

  const numberControl = (phone: string | undefined) =>
    numeros.find((n) => n.number === (phone || '').replace(/\D/g, ''))

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-xl font-serif-title font-bold text-[#49392F]">
          Controle de atendimento
        </h2>
        <p className="text-sm text-[#49392F]/70">
          Pausa geral, por número e por conversa, transferência humana e retomada — tudo auditado.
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
              <div className="flex items-center gap-2">
                <Label htmlFor="pause-all" className="sr-only">
                  Pausa geral
                </Label>
                <Switch
                  id="pause-all"
                  checked={!!settings?.ai_paused}
                  onCheckedChange={setPausaGeral}
                />
              </div>
            </CardContent>
          </Card>

          {/* Pausa por número */}
          <Card className="bg-white border-[#D8C4AA]">
            <CardContent className="p-4 space-y-3">
              <p className="font-semibold text-[#49392F]">Pausa / transferência por número</p>
              <div className="flex gap-2">
                <Input
                  value={novoNumero}
                  onChange={(e) => setNovoNumero(e.target.value)}
                  placeholder="Ex.: 5511987654321"
                  inputMode="numeric"
                  aria-label="Número para pausar"
                  className="bg-[#F5F0E7] border-[#D8C4AA]"
                />
                <Button onClick={addNumero} className="bg-[#B3925B] hover:bg-[#9C7E4D] text-white">
                  <Pause className="w-4 h-4 mr-1" /> Pausar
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
                          {n.human_takeover ? ' · humana assumiu' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-xs text-[#49392F]">
                          <Switch
                            checked={!!n.ai_paused}
                            onCheckedChange={() => toggleNumber(n, 'ai_paused')}
                            aria-label={`Pausar IA para ${BR_PHONE(n.number)}`}
                          />
                          Pausa
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-[#49392F]">
                          <Switch
                            checked={!!n.human_takeover}
                            onCheckedChange={() => toggleNumber(n, 'human_takeover')}
                            aria-label={`Transferir para humano ${BR_PHONE(n.number)}`}
                          />
                          Humano
                        </label>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Conversas */}
          <Card className="bg-white border-[#D8C4AA]">
            <CardContent className="p-4 space-y-3">
              <p className="font-semibold text-[#49392F]">Conversas</p>
              {conversas.length === 0 ? (
                <p className="text-xs text-[#49392F]/50">
                  Nenhuma conversa registrada ainda (nem simulação).
                </p>
              ) : (
                <ul className="divide-y divide-[#D8C4AA]/50">
                  {conversas.slice(0, 30).map((c) => (
                    <li key={c.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#49392F] truncate">
                          {c.origin === 'simulacao' ? '🧪 Simulação' : BR_PHONE(c.phone || '')}
                          {c.procedure_interest ? ` · ${c.procedure_interest}` : ''}
                        </p>
                        <p className="text-[11px] text-[#49392F]/50">
                          {c.funnel_status?.replace(/_/g, ' ')} · atualizada{' '}
                          {new Date(c.updated || c.created).toLocaleString('pt-BR')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => toggleConversa(c, 'ai_paused')}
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
            Toda ação de pausa/transferência gera registro em connect_ai_audit.
          </p>
        </>
      )}
    </div>
  )
}
