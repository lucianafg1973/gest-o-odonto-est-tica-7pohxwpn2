import { useCallback, useEffect, useState } from 'react'
import { Loader2, Save, Image as ImageIcon, Trash2 } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { DisponibilidadeSection } from '@/components/connect/DisponibilidadeSection'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import {
  getConnectSettings,
  updateConnectSettings,
  AI_MODEL_TIERS,
  isAiModelTier,
  type AiModelTier,
  type ConnectSettingsRecord,
} from '@/services/connect'

/** updateConnectSettings do serviço aceita (id, data) — helper local que
 * resolve o registro singleton e aplica a mudança. */
async function patchSettings(data: Partial<ConnectSettingsRecord>) {
  const rec = await getConnectSettings()
  if (!rec) throw new Error('Configurações do Connect não encontradas')
  return updateConnectSettings(rec.id, data)
}

/* =====================================================================
 * CONFIGURAÇÕES do Connect — apresentação padrão editável, pausa geral
 * e logo_url editável (troca de logomarca sem código).
 * ===================================================================== */

export function Configuracoes() {
  const { toast } = useToast()
  const { user } = useAuth()

  /** Papel do usuário logado: admin gerencia todos; vinculado a professionals
   * edita apenas a própria disponibilidade ("Meus horários"). */
  const papel: 'admin' | 'profissional' =
    String(user?.role || '') === 'admin' ? 'admin' : 'profissional'
  const vinculado = !!(user?.id && String(user?.role || '') !== 'admin')
  const [s, setS] = useState<ConnectSettingsRecord | null>(null)
  const [assistantName, setAssistantName] = useState('')
  const [greeting, setGreeting] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [aiModel, setAiModel] = useState<AiModelTier>('reasoning')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const rec = await getConnectSettings()
      setS(rec)
      setAssistantName(rec?.assistant_name || 'Geovanna')
      setGreeting(
        rec?.default_greeting ||
          'Olá, sou a Geovanna, assistente da Dra. Luciana Granja e para que eu possa conduzir o seu atendimento de forma personalizada, por gentileza, me informe seu nome que já respondo a sua pergunta.',
      )
      setLogoUrl(rec?.logo_url || '')
      setAiModel(isAiModelTier(rec?.ai_model) ? rec!.ai_model! : 'reasoning')
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar configurações',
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

  const save = async () => {
    if (!s) return
    setSaving(true)
    try {
      const rec = await patchSettings({
        assistant_name: assistantName.trim() || 'Geovanna',
        default_greeting: greeting.trim(),
        logo_url: logoUrl.trim(),
        ai_model: aiModel,
      })
      setS(rec)
      toast({ title: 'Configurações salvas' })
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-[#49392F]/60 py-8 justify-center">
        <Loader2 className="w-5 h-5 animate-spin" /> Carregando…
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <header>
        <h2 className="text-xl font-serif-title font-bold text-[#49392F]">Configurações</h2>
        <p className="text-sm text-[#49392F]/70">
          Apresentação da Geovanna, pausa geral, logomarca do Connect
          {vinculado ? ' e seus horários de atendimento' : ' e disponibilidade da equipe'}.
        </p>
      </header>

      {/* FASE 2C.1 — Disponibilidade individual dos profissionais */}
      <DisponibilidadeSection papel={papel} />

      {/* Pausa geral */}
      <Card className="bg-white border-[#D8C4AA]">
        <CardContent className="p-4 flex items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-[#49392F]">Pausa geral da IA</p>
            <p className="text-xs text-[#49392F]/60">
              Quando ativa, a Geovanna não responde a nenhum contato (o cliente recebe a orientação
              de transferência humana).
            </p>
          </div>
          <Switch
            checked={!!s?.ai_paused}
            onCheckedChange={async (v) => {
              try {
                const rec = await patchSettings({ ai_paused: v })
                setS(rec)
                toast({ title: v ? 'IA em pausa geral' : 'IA retomada' })
              } catch (err: any) {
                toast({
                  title: 'Erro',
                  description: String(err?.message || err),
                  variant: 'destructive',
                })
              }
            }}
            aria-label="Pausa geral da IA"
          />
        </CardContent>
      </Card>

      {/* Apresentação */}
      <Card className="bg-white border-[#D8C4AA]">
        <CardContent className="p-4 space-y-4">
          <p className="font-semibold text-[#49392F]">Apresentação padrão</p>
          <div className="grid gap-1.5">
            <Label htmlFor="cfg-nome">Nome da assistente</Label>
            <Input
              id="cfg-nome"
              value={assistantName}
              onChange={(e) => setAssistantName(e.target.value)}
              className="bg-[#F5F0E7] border-[#D8C4AA]"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cfg-greeting">Mensagem de apresentação</Label>
            <Textarea
              id="cfg-greeting"
              value={greeting}
              onChange={(e) => setGreeting(e.target.value)}
              rows={3}
              className="bg-[#F5F0E7] border-[#D8C4AA]"
            />
            <p className="text-[11px] text-[#49392F]/50">
              Sugestão: "Olá, sou a Geovanna, assistente da Dra. Luciana Granja e para que eu possa
              conduzir o seu atendimento de forma personalizada, por gentileza, me informe seu nome
              que já respondo a sua pergunta."
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Modelo de IA do agente (tier) */}
      <Card className="bg-white border-[#D8C4AA]">
        <CardContent className="p-4 space-y-3">
          <p className="font-semibold text-[#49392F]">Modelo de IA da Geovanna</p>
          <p className="text-xs text-[#49392F]/60">
            Vale para o Simulador e para o atendimento real (é o mesmo agente). Após salvar, o novo
            modelo passa a valer nas próximas mensagens.
          </p>
          <div className="grid gap-1.5">
            <Label htmlFor="cfg-ai-model">Tier do modelo</Label>
            <select
              id="cfg-ai-model"
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value === 'fast' ? 'fast' : 'reasoning')}
              className="h-9 rounded-md border border-[#D8C4AA] bg-[#F5F0E7] px-3 text-sm text-[#49392F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B3925B]"
            >
              {AI_MODEL_TIERS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[11px] text-[#49392F]/50">
            {AI_MODEL_TIERS.find((t) => t.value === aiModel)?.hint}
          </p>
        </CardContent>
      </Card>

      {/* Logomarca */}
      <Card className="bg-white border-[#D8C4AA]">
        <CardContent className="p-4 space-y-4">
          <p className="font-semibold text-[#49392F]">Logomarca do Connect</p>
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl border border-[#D8C4AA] bg-[#F5F0E7] flex items-center justify-center overflow-hidden shrink-0">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Logomarca do Connect"
                  width={64}
                  height={64}
                  className="object-contain"
                />
              ) : (
                <ImageIcon className="w-6 h-6 text-[#D8C4AA]" />
              )}
            </div>
            <div className="flex-1 grid gap-1.5">
              <Label htmlFor="cfg-logo">URL da logomarca</Label>
              <Input
                id="cfg-logo"
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://…"
                className="bg-[#F5F0E7] border-[#D8C4AA]"
              />
            </div>
            {logoUrl && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remover logomarca"
                onClick={() => setLogoUrl('')}
                className="text-red-600"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
          <p className="text-[11px] text-[#49392F]/50">
            Cole a URL de uma imagem hospedada (por exemplo, um link público). A troca é imediata,
            sem código.
          </p>
        </CardContent>
      </Card>

      <Button
        onClick={save}
        disabled={saving}
        className="bg-[#B3925B] hover:bg-[#9C7E4D] text-white"
      >
        {saving ? (
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
        ) : (
          <Save className="w-4 h-4 mr-2" />
        )}
        {saving ? 'Salvando…' : 'Salvar configurações'}
      </Button>
    </div>
  )
}
