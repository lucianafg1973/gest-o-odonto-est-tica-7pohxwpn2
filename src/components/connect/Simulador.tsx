import { useCallback, useEffect, useRef, useState } from 'react'
import { Bot, Loader2, Send, User, Wrench, RefreshCw, Undo2, FlaskConical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { getProcedures, type ProcedureRecord } from '@/services/procedures'
import {
  createKnowledge,
  getSimulationMessages,
  streamConnectChat,
  type ConnectConversationRecord,
  type ConnectMessageRecord,
} from '@/services/connect'

/* =====================================================================
 * SIMULADOR — conversa com a Geovanna (agente NATIVO geovanna-connect),
 * com memória e contexto durante a conversa. Toda simulação grava em
 * connect_conversations / connect_messages com origem=simulacao — NUNCA
 * em leads/patients/appointments. "Corrigir resposta" cria um
 * conhecimento RASCUNHO pendente.
 * ===================================================================== */

const UNIDADES = ['Tutti Belli']

const PERFIS = ['Cliente nova', 'Cliente antiga', 'Indicação', 'Lead de campanha']

interface ChatMsg {
  id: string
  direction: 'in' | 'out'
  text: string
  pending?: boolean
}

export function Simulador() {
  const { toast } = useToast()
  const [procedimentos, setProcedimentos] = useState<ProcedureRecord[]>([])
  const [procedimento, setProcedimento] = useState<string>('')
  const [unidade, setUnidade] = useState<string>(UNIDADES[0])
  const [perfil, setPerfil] = useState<string>(PERFIS[0])
  const [msgs, setMsgs] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [conversa, setConversa] = useState<ConnectConversationRecord | null>(null)
  const [corrigirDe, setCorrigirDe] = useState<string | null>(null)
  const [corrigirTexto, setCorrigirTexto] = useState('')
  const agentConvIdRef = useRef<string>('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    getProcedures()
      .then((list) => setProcedimentos(list.filter((p) => p.active !== false)))
      .catch(() => setProcedimentos([]))
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs])

  const novaConversa = () => {
    setConversa(null)
    setMsgs([])
    setCorrigirDe(null)
    agentConvIdRef.current = ''
  }

  const loadMessages = useCallback(async (convId: string) => {
    try {
      const list = await getSimulationMessages(convId)
      setMsgs(
        list.map((m: ConnectMessageRecord) => ({
          id: m.id,
          direction: (m.direction as 'in' | 'out') || 'in',
          text: m.text || '',
        })),
      )
    } catch (_) {
      /* conversa nova — sem mensagens */
    }
  }, [])

  const send = async () => {
    const text = input.trim()
    if (!text || sending) return
    setInput('')
    setSending(true)
    const tempId = 'temp-' + Date.now()
    setMsgs((m) => [...m, { id: tempId, direction: 'in', text }])
    let acc = ''
    const outId = 'out-' + Date.now()
    setMsgs((m) => [...m, { id: outId, direction: 'out', text: '', pending: true }])

    await streamConnectChat(
      text,
      {
        onChunk: (chunk) => {
          acc += chunk
          setMsgs((m) => m.map((x) => (x.id === outId ? { ...x, text: acc } : x)))
        },
        onDone: async (full) => {
          setMsgs((m) => m.map((x) => (x.id === outId ? { ...x, pending: false } : x)))
          if (!conversa) {
            // busca a conversa espelho mais recente criada pelo hook
            try {
              const { getSimulationConversations } = await import('@/services/connect')
              const list = await getSimulationConversations()
              if (list.length) {
                setConversa(list[0])
                await loadMessages(list[0].id)
                setMsgs((m) => m.filter((x) => x.id !== tempId && x.id !== outId))
                return
              }
            } catch {
              /* intentionally ignored */
            }
          }
          setSending(false)
        },
        onError: (err) => {
          setMsgs((m) => m.filter((x) => x.id !== outId))
          setSending(false)
          toast({ title: 'Erro', description: err, variant: 'destructive' })
        },
      },
      {
        conversaId: conversa?.id,
        agentConversationId: agentConvIdRef.current || conversa?.agent_conversation_id || undefined,
        context: { procedimento, unidade, perfil },
      },
    ).then((meta) => {
      // id da conversa NATIVA do agente (memória da Geovanna) — persiste na sessão
      if (meta?.agentConversationId) agentConvIdRef.current = meta.agentConversationId
    })
    // sending é liberado em onDone/onError; caso onDone tenha recarregado, já liberou lá
    setSending(false)
  }

  /** Painel lateral: estado derivado da conversa (sem raciocínio interno). */
  const painel = {
    intencao: procedimento ? `Interesse em ${procedimento}` : 'Ainda não identificado',
    status: conversa?.funnel_status || 'novo_lead',
    proxima: conversa?.next_action || 'Aguardando mensagens',
    humano: conversa?.human_takeover ? 'Sim — equipe assumiu' : 'Não',
  }

  const criarCorrecao = async () => {
    if (!corrigirTexto.trim()) return
    try {
      await createKnowledge({
        category: 'exemplos de conversas',
        title: 'Correção de simulador — ' + new Date().toLocaleString('pt-BR'),
        content:
          'Resposta correta esperada para situações como: "' +
          (corrigirDe || '—') +
          '"\n\nResposta correta:\n' +
          corrigirTexto.trim(),
        scope: 'geral',
        status: 'rascunho',
      })
      toast({ title: 'Correção salva como rascunho pendente' })
      setCorrigirDe(null)
      setCorrigirTexto('')
    } catch (err: any) {
      toast({
        title: 'Erro ao criar correção',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      {/* Aviso de SIMULAÇÃO — nenhuma consulta real é registrada (até a Fase 2D o
          simulador não escreve na agenda; grava só conversas is_simulation=true). */}
      <div
        role="status"
        className="lg:col-span-2 flex items-start gap-2.5 rounded-lg border border-champagne/50 bg-champagne-soft px-3.5 py-2.5"
      >
        <FlaskConical className="w-4 h-4 mt-0.5 shrink-0 text-champagne-dark" aria-hidden />
        <p className="text-xs leading-relaxed text-ink">
          <span className="font-semibold">Ambiente de simulação.</span> As respostas da Geovanna
          aqui são de teste: nenhuma consulta real é registrada na agenda, nenhum lead ou paciente é
          criado — apenas a conversa de treino fica registrada para consulta posterior.
        </p>
      </div>
      {/* Coluna de conversa */}
      <Card className="bg-white border-surface-border shadow-subtle flex flex-col h-[70dvh]">
        <CardContent className="flex-1 overflow-y-auto p-4 space-y-3">
          {msgs.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center gap-2 py-10">
              <Bot className="w-10 h-10 text-champagne" />
              <p className="text-sm text-ink-soft max-w-xs">
                Converse com a Geovanna como se fosse uma cliente. A simulação é isolada — nada é
                gravado em leads, pacientes ou agenda.
              </p>
            </div>
          )}
          {msgs.map((m) => (
            <div
              key={m.id}
              className={cn('flex gap-2', m.direction === 'in' ? 'justify-end' : 'justify-start')}
            >
              {m.direction === 'out' && (
                <div className="w-7 h-7 rounded-full bg-champagne flex items-center justify-center shrink-0 mt-1">
                  <Bot className="w-4 h-4 text-white" />
                </div>
              )}
              <div
                className={cn(
                  'max-w-[80%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-line',
                  m.direction === 'in'
                    ? 'bg-petro text-white rounded-br-sm'
                    : 'bg-surface-page text-ink rounded-bl-sm border border-surface-border',
                )}
              >
                {m.text || <Loader2 className="w-3 h-3 animate-spin inline-block" />}
                {m.direction === 'out' && !m.pending && (
                  <button
                    className="block mt-1 text-[10px] text-champagne-dark hover:underline"
                    onClick={() => {
                      setCorrigirDe(m.text)
                      setCorrigirTexto('')
                    }}
                  >
                    <Undo2 className="w-3 h-3 inline mr-1" />
                    Corrigir resposta
                  </button>
                )}
              </div>
              {m.direction === 'in' && (
                <div className="w-7 h-7 rounded-full bg-petro flex items-center justify-center shrink-0 mt-1">
                  <User className="w-4 h-4 text-white" />
                </div>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </CardContent>
        <div className="border-t border-surface-border p-3 flex gap-2 items-end">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            rows={2}
            placeholder="Escreva como uma cliente escreveria…"
            aria-label="Mensagem para a Geovanna"
            className="bg-surface-page border-surface-border resize-none"
          />
          <Button
            onClick={send}
            disabled={sending || !input.trim()}
            className="bg-champagne hover:bg-champagne-dark text-white shrink-0"
            aria-label="Enviar mensagem"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
      </Card>

      {/* Coluna de configuração + painel */}
      <div className="space-y-4">
        <Card className="bg-white border-surface-border shadow-subtle">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-ink">Cenário da simulação</p>
              <Button
                size="sm"
                variant="ghost"
                onClick={novaConversa}
                className="text-champagne-dark h-7"
              >
                <RefreshCw className="w-3 h-3 mr-1" /> Nova
              </Button>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sim-proc">Procedimento de interesse</Label>
              <Select value={procedimento} onValueChange={setProcedimento}>
                <SelectTrigger id="sim-proc" className="bg-surface-page border-surface-border">
                  <SelectValue placeholder="Selecione (opcional)" />
                </SelectTrigger>
                <SelectContent>
                  {procedimentos.map((p) => (
                    <SelectItem key={p.id} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sim-unidade">Unidade</Label>
              <Select value={unidade} onValueChange={setUnidade}>
                <SelectTrigger id="sim-unidade" className="bg-surface-page border-surface-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNIDADES.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sim-perfil">Perfil da cliente</Label>
              <Select value={perfil} onValueChange={setPerfil}>
                <SelectTrigger id="sim-perfil" className="bg-surface-page border-surface-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PERFIS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-surface-border shadow-subtle">
          <CardContent className="p-4 space-y-2.5">
            <p className="text-sm font-semibold text-ink flex items-center gap-1.5">
              <Wrench className="w-4 h-4 text-champagne-dark" /> Estado da conversa
            </p>
            <dl className="text-xs space-y-1.5">
              <div className="flex justify-between gap-2">
                <dt className="text-ink-soft">Intenção</dt>
                <dd className="text-right text-ink font-medium">{painel.intencao}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-soft">Procedimento</dt>
                <dd className="text-right text-ink font-medium">{procedimento || '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-soft">Status sugerido</dt>
                <dd className="text-right text-ink font-medium">
                  {painel.status.replace(/_/g, ' ')}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-soft">Próxima ação</dt>
                <dd className="text-right text-ink font-medium">{painel.proxima}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-soft">Precisa humano</dt>
                <dd className="text-right font-medium text-alert">{painel.humano}</dd>
              </div>
            </dl>
            <p className="text-[10px] text-ink-soft/80 pt-1">
              Conhecimentos utilizados aparecem na auditoria (connect_ai_audit) — sem exposição do
              raciocínio interno da IA.
            </p>
          </CardContent>
        </Card>

        {/* Correção → rascunho */}
        {corrigirDe !== null && (
          <Card className="bg-champagne-soft border-champagne/40">
            <CardContent className="p-4 space-y-2">
              <p className="text-sm font-semibold text-ink">Corrigir resposta</p>
              <p className="text-[11px] text-ink-soft line-clamp-3">{corrigirDe}</p>
              <Input
                value={corrigirTexto}
                onChange={(e) => setCorrigirTexto(e.target.value)}
                placeholder="Como a Geovanna deveria ter respondido?"
                aria-label="Resposta correta"
                className="bg-white border-surface-border"
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={criarCorrecao}
                  className="bg-champagne hover:bg-champagne-dark text-white"
                >
                  Salvar rascunho
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCorrigirDe(null)}>
                  Cancelar
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
