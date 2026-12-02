import { useCallback, useEffect, useState } from 'react'
import {
  Check,
  ChevronDown,
  GraduationCap,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_SCOPES,
  type ConnectKnowledgeRecord,
  type KnowledgeStatus,
  createKnowledge,
  deleteKnowledge,
  getKnowledgeList,
  publishKnowledge,
  updateKnowledge,
} from '@/services/connect'

/* =====================================================================
 * TREINAR MINHA IA — CRUD de conhecimentos nas 15 categorias + políticas
 * de valores, campanhas e regras de agenda. Fluxo: rascunho → publicado
 * (só publicado é usado pela Geovanna). Edição de publicado arquiva a
 * versão anterior em connect_knowledge_versions.
 * ===================================================================== */

const STATUS_BADGE: Record<string, string> = {
  rascunho: 'bg-surface-page text-ink-soft border border-surface-border',
  publicado: 'bg-champagne-light text-champagne-dark',
  desativado: 'bg-alert/10 text-alert',
}

interface Draft {
  id: string | null
  category: string
  title: string
  content: string
  trigger_questions: string
  ideal_response_example: string
  forbidden_response_example: string
  scope: string
  scope_ref: string
  status: KnowledgeStatus
  version: number
}

const emptyDraft = (): Draft => ({
  id: null,
  category: KNOWLEDGE_CATEGORIES[0],
  title: '',
  content: '',
  trigger_questions: '',
  ideal_response_example: '',
  forbidden_response_example: '',
  scope: 'geral',
  scope_ref: '',
  status: 'rascunho',
  version: 1,
})

export function TreinarIA() {
  const { toast } = useToast()
  const [items, setItems] = useState<ConnectKnowledgeRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState('')
  const [filtroCat, setFiltroCat] = useState<string>('todas')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [pubTarget, setPubTarget] = useState<ConnectKnowledgeRecord | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await getKnowledgeList()
      setItems(list)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar conhecimentos',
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

  const filtrados = items.filter((k) => {
    const okCat = filtroCat === 'todas' || k.category === filtroCat
    const q = busca.trim().toLowerCase()
    const okBusca =
      !q ||
      k.title.toLowerCase().includes(q) ||
      (k.content || '').toLowerCase().includes(q) ||
      (k.trigger_questions || '').toLowerCase().includes(q)
    return okCat && okBusca
  })

  const openNew = () => setDraft(emptyDraft())
  const openEdit = (k: ConnectKnowledgeRecord) =>
    setDraft({
      id: k.id,
      category: k.category,
      title: k.title,
      content: k.content || '',
      trigger_questions: k.trigger_questions || '',
      ideal_response_example: k.ideal_response_example || '',
      forbidden_response_example: k.forbidden_response_example || '',
      scope: k.scope || 'geral',
      scope_ref: k.scope_ref || '',
      status: (k.status as KnowledgeStatus) || 'rascunho',
      version: k.version || 1,
    })

  const save = async () => {
    if (!draft) return
    if (!draft.title.trim()) {
      toast({ title: 'Informe um título', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      const payload = {
        category: draft.category,
        title: draft.title.trim(),
        content: draft.content,
        trigger_questions: draft.trigger_questions,
        ideal_response_example: draft.ideal_response_example,
        forbidden_response_example: draft.forbidden_response_example,
        scope: draft.scope,
        scope_ref: draft.scope_ref,
      }
      if (draft.id) {
        const atual = items.find((i) => i.id === draft.id)
        if (draft.status === 'publicado' && atual?.status === 'publicado') {
          // edição de publicado → arquiva versão anterior e incrementa
          await publishKnowledge(atual, payload)
        } else {
          await updateKnowledge(draft.id, payload)
        }
      } else {
        await createKnowledge({ ...payload, status: draft.status })
      }
      toast({ title: draft.status === 'publicado' ? 'Conhecimento publicado' : 'Rascunho salvo' })
      setDraft(null)
      await load()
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

  const publish = async (k: ConnectKnowledgeRecord) => {
    try {
      await publishKnowledge(k)
      toast({ title: 'Publicado — a Geovanna já usa este conhecimento' })
      await load()
    } catch (err: any) {
      toast({
        title: 'Erro ao publicar',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    }
  }

  const unpublish = async (k: ConnectKnowledgeRecord) => {
    try {
      await updateKnowledge(k.id, { status: 'desativado' })
      toast({ title: 'Conhecimento desativado' })
      await load()
    } catch (err: any) {
      toast({
        title: 'Erro ao desativar',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    }
  }

  const remove = async (k: ConnectKnowledgeRecord) => {
    if (!window.confirm(`Excluir o conhecimento "${k.title}"?`)) return
    try {
      await deleteKnowledge(k.id)
      toast({ title: 'Conhecimento excluído' })
      await load()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir',
        description: String(err?.message || err),
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-serif-title font-bold text-petro">Treinar minha IA</h2>
          <p className="text-sm text-ink-soft">
            Conhecimentos organizados em 15 categorias — só o <strong>publicado</strong> é usado
            pela Geovanna.
          </p>
        </div>
        <Button onClick={openNew} className="bg-champagne hover:bg-champagne-dark text-white">
          <Plus className="w-4 h-4 mr-2" /> Novo conhecimento
        </Button>
      </header>

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-soft" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por título, conteúdo ou pergunta-gatilho"
            className="pl-9 bg-white border-surface-border"
            aria-label="Buscar conhecimentos"
          />
        </div>
        <Select value={filtroCat} onValueChange={setFiltroCat}>
          <SelectTrigger
            className="w-full sm:w-72 bg-white border-surface-border"
            aria-label="Categoria"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as categorias</SelectItem>
            {KNOWLEDGE_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Lista */}
      {loading ? (
        <div className="flex items-center gap-2 text-ink-soft py-8 justify-center">
          <Loader2 className="w-5 h-5 animate-spin" /> Carregando conhecimentos…
        </div>
      ) : filtrados.length === 0 ? (
        <Card className="border-dashed border-surface-border bg-white/60">
          <CardContent className="py-10 text-center text-sm text-ink-soft">
            Nenhum conhecimento aqui ainda. Use <strong>Novo conhecimento</strong> para criar o
            primeiro rascunho.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtrados.map((k) => (
            <Card key={k.id} className="bg-white border-surface-border shadow-subtle">
              <CardContent className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink truncate">{k.title}</p>
                    <p className="text-[11px] text-champagne-dark">
                      {k.category} · v{k.version || 1} · {k.scope || 'geral'}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'text-[10px] font-semibold uppercase rounded-full px-2 py-0.5 whitespace-nowrap',
                      STATUS_BADGE[k.status || 'rascunho'],
                    )}
                  >
                    {k.status || 'rascunho'}
                  </span>
                </div>
                {k.content && (
                  <p className="text-xs text-ink-soft line-clamp-2 whitespace-pre-line">
                    {k.content}
                  </p>
                )}
                {k.trigger_questions && (
                  <p className="text-[11px] text-ink-soft/80 truncate">
                    <span className="font-semibold">Gatilhos:</span> {k.trigger_questions}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {k.status !== 'publicado' && (
                    <Button
                      size="sm"
                      onClick={() => publish(k)}
                      className="h-7 bg-champagne hover:bg-champagne-dark text-white"
                    >
                      <Check className="w-3 h-3 mr-1" /> Publicar
                    </Button>
                  )}
                  {k.status === 'publicado' && (
                    <Button size="sm" variant="outline" onClick={() => openEdit(k)} className="h-7">
                      <GraduationCap className="w-3 h-3 mr-1" /> Editar (nova versão)
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => openEdit(k)} className="h-7">
                    Abrir
                  </Button>
                  {k.status === 'publicado' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => unpublish(k)}
                      className="h-7 text-alert"
                    >
                      <RotateCcw className="w-3 h-3 mr-1" /> Desativar
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => remove(k)}
                    className="h-7 text-red-600"
                    aria-label={`Excluir ${k.title}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Dialog de edição/criação */}
      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto bg-white border-surface-border">
          <DialogHeader>
            <DialogTitle className="text-petro">
              {draft?.id ? 'Editar conhecimento' : 'Novo conhecimento'}
            </DialogTitle>
            <DialogDescription>
              Perguntas-gatilho são separadas por | (barra vertical). Só o conhecimento publicado é
              usado pela Geovanna.
            </DialogDescription>
          </DialogHeader>

          {draft && (
            <div className="grid gap-4 py-1">
              <div className="grid gap-1.5">
                <Label htmlFor="k-cat">Categoria</Label>
                <Select
                  value={draft.category}
                  onValueChange={(v) => setDraft({ ...draft, category: v })}
                >
                  <SelectTrigger id="k-cat" className="bg-white border-surface-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KNOWLEDGE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="k-title">Título</Label>
                <Input
                  id="k-title"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="bg-white border-surface-border"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="k-content">Conteúdo (o que a Geovanna deve saber/falar)</Label>
                <Textarea
                  id="k-content"
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                  rows={5}
                  className="bg-white border-surface-border"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="k-trigger">Perguntas-gatilho (separe com |)</Label>
                <Input
                  id="k-trigger"
                  value={draft.trigger_questions}
                  onChange={(e) => setDraft({ ...draft, trigger_questions: e.target.value })}
                  placeholder="quanto custa|tem desconto|fica em quanto"
                  className="bg-white border-surface-border"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="k-ideal">Exemplo de resposta ideal</Label>
                <Textarea
                  id="k-ideal"
                  value={draft.ideal_response_example}
                  onChange={(e) => setDraft({ ...draft, ideal_response_example: e.target.value })}
                  rows={2}
                  className="bg-white border-surface-border"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="k-proibida">Exemplo de resposta proibida</Label>
                <Textarea
                  id="k-proibida"
                  value={draft.forbidden_response_example}
                  onChange={(e) =>
                    setDraft({ ...draft, forbidden_response_example: e.target.value })
                  }
                  rows={2}
                  className="bg-white border-surface-border"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="k-scope">Escopo</Label>
                  <Select
                    value={draft.scope}
                    onValueChange={(v) => setDraft({ ...draft, scope: v })}
                  >
                    <SelectTrigger id="k-scope" className="bg-white border-surface-border">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KNOWLEDGE_SCOPES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="k-scope-ref">Ref. do escopo (procedimento/unidade/número)</Label>
                  <Input
                    id="k-scope-ref"
                    value={draft.scope_ref}
                    onChange={(e) => setDraft({ ...draft, scope_ref: e.target.value })}
                    className="bg-white border-surface-border"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-surface-border bg-white p-3">
                <div>
                  <Label htmlFor="k-status">Publicar agora</Label>
                  <p className="text-[11px] text-ink-soft">
                    Desligado = salva como rascunho pendente.
                  </p>
                </div>
                <Switch
                  id="k-status"
                  checked={draft.status === 'publicado'}
                  onCheckedChange={(c) =>
                    setDraft({ ...draft, status: c ? 'publicado' : 'rascunho' })
                  }
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
            <Button
              onClick={save}
              disabled={saving}
              className="bg-champagne hover:bg-champagne-dark text-white"
            >
              {saving ? 'Salvando…' : 'Salvar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog de confirmação de nova versão */}
      <Dialog open={!!pubTarget} onOpenChange={(o) => !o && setPubTarget(null)}>
        <DialogContent className="bg-white border-surface-border">
          <DialogHeader>
            <DialogTitle className="text-petro">Publicar conhecimento</DialogTitle>
            <DialogDescription>
              Confirmar publicação de "{pubTarget?.title}"? A versão anterior ficará arquivada em
              connect_knowledge_versions.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPubTarget(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                if (pubTarget) publish(pubTarget)
                setPubTarget(null)
              }}
              className="bg-champagne hover:bg-champagne-dark text-white"
            >
              Publicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <p className="text-[11px] text-ink-soft/70 flex items-center gap-1">
        <ChevronDown className="w-3 h-3" />
        {items.length} conhecimento(s) no total · v = versão · escopo = alcance do conhecimento
      </p>
    </div>
  )
}
