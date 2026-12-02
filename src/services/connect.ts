import pb from '@/lib/pocketbase/client'

/* =====================================================================
 * LFG CONNECT AI — serviço das coleções connect_* (Fase 1)
 * Fase 1 SEM WhatsApp real: o contato é 'simulado'; agenda oficial é a interna.
 * NUNCA grava em leads/patients/appointments.
 * ===================================================================== */

export const CONNECT_CLINIC = 'lfg'

/* ---------------- 15 categorias de conhecimento ---------------- */
export const KNOWLEDGE_CATEGORIES = [
  'identidade/personalidade',
  'profissional',
  'clínicas/unidades',
  'procedimentos',
  'perguntas frequentes',
  'objeções',
  'estratégias de vendas',
  'valores/condições',
  'avaliações/agendamentos',
  'campanhas',
  'follow-up',
  'orientações aprovadas',
  'segurança/intercorrências',
  'transferência humana',
  'exemplos de conversas',
] as const

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number]

/* ---------------- 14 status do funil ---------------- */
export const FUNNEL_STATUSES = [
  { code: 'novo_lead', label: 'Novo lead' },
  { code: 'em_atendimento', label: 'Em atendimento' },
  { code: 'qualificado', label: 'Qualificado' },
  { code: 'aguardando_resposta', label: 'Aguardando resposta' },
  { code: 'em_negociacao', label: 'Em negociação' },
  { code: 'avaliacao_solicitada', label: 'Avaliação solicitada' },
  { code: 'avaliacao_agendada', label: 'Avaliação agendada' },
  { code: 'avaliacao_confirmada', label: 'Avaliação confirmada' },
  { code: 'compareceu', label: 'Compareceu' },
  { code: 'nao_compareceu', label: 'Não compareceu' },
  { code: 'tratamento_fechado', label: 'Tratamento fechado' },
  { code: 'tratamento_nao_fechado', label: 'Tratamento não fechado' },
  { code: 'follow_up', label: 'Follow-up' },
  { code: 'humano_necessario', label: 'Atendimento humano necessário' },
] as const

export type FunnelStatusCode = (typeof FUNNEL_STATUSES)[number]['code']
export const funnelStatusLabel = (code: string) =>
  FUNNEL_STATUSES.find((s) => s.code === code)?.label || code

/* ---------------- 5 políticas de preço ---------------- */
export const PRICE_POLICIES = [
  {
    code: 'nunca_informar',
    label: 'Nunca informar',
    hint: 'A Geovanna nunca informa o valor — diz que o valor é definido na avaliação.',
  },
  {
    code: 'somente_insistencia',
    label: 'Somente com insistência',
    hint: 'Primeiro não informa; se a pessoa insistir, informa o valor autorizado.',
  },
  {
    code: 'faixa',
    label: 'Faixa de valor',
    hint: 'Informa apenas a faixa mínima–máxima configurada.',
  },
  {
    code: 'valor_fixo',
    label: 'Valor fixo autorizado',
    hint: 'Informa exatamente o valor autorizado para divulgação.',
  },
  {
    code: 'encaminhar_avaliacao',
    label: 'Encaminhar para avaliação',
    hint: 'Não informa valor; conduz a conversa para a avaliação.',
  },
] as const

export type PricePolicyCode = (typeof PRICE_POLICIES)[number]['code']
export const pricePolicyLabel = (code: string) =>
  PRICE_POLICIES.find((p) => p.code === code)?.label || code

/* ---------------- Escopos ---------------- */
export const KNOWLEDGE_SCOPES = ['geral', 'procedimento', 'unidade', 'número'] as const
export type KnowledgeScope = (typeof KNOWLEDGE_SCOPES)[number]

/* ---------------- Fluxo rascunho → publicado ---------------- */
export const KNOWLEDGE_STATUSES = ['rascunho', 'publicado', 'desativado'] as const
export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number]

/* =====================================================================
 * Registros
 * ===================================================================== */

export interface ConnectSettingsRecord {
  id: string
  clinic: string
  assistant_name?: string
  default_greeting?: string
  ai_paused?: boolean
  logo_url?: string
  timezone?: string
  /** Tier do agente nativo geovanna-connect: "reasoning" (mais capaz, padrão) | "fast" (econômico). */
  ai_model?: AiModelTier
  created: string
  updated: string
}

/** Tiers aceitos pela plataforma Skip Cloud para agentes nativos. */
export const AI_MODEL_TIERS = [
  {
    value: 'reasoning' as const,
    label: 'Mais capaz (reasoning)',
    hint: 'Máxima naturalidade e interpretação de contexto — recomendado para conversão comercial. Consumo maior por mensagem.',
  },
  {
    value: 'fast' as const,
    label: 'Econômico (fast)',
    hint: 'Respostas mais rápidas e baratas, com menos profundidade de raciocínio.',
  },
] as const

export type AiModelTier = (typeof AI_MODEL_TIERS)[number]['value']
export const isAiModelTier = (v: string | undefined | null): v is AiModelTier =>
  v === 'reasoning' || v === 'fast'
export const aiModelTierLabel = (v: string | undefined | null) =>
  AI_MODEL_TIERS.find((t) => t.value === v)?.label || v || '—'

export interface ConnectConversationRecord {
  id: string
  clinic: string
  contact?: string
  contact_name?: string
  receiving_number?: string
  channel?: string
  ai_paused?: boolean
  human_takeover?: boolean
  funnel_status?: string
  last_message?: string
  next_action?: string
  interest_procedure?: string
  unit?: string
  source?: string
  is_simulation?: boolean
  agent_conversation_id?: string
  first_contact_at?: string
  created: string
  updated: string
}

export interface ConnectMessageRecord {
  id: string
  clinic: string
  conversation: string
  direction?: 'in' | 'out'
  text?: string
  msg_type?: string
  transcription?: string
  origin?: string
  created: string
}

export interface ConnectKnowledgeRecord {
  id: string
  clinic: string
  category: string
  title: string
  content?: string
  trigger_questions?: string
  ideal_response_example?: string
  forbidden_response_example?: string
  scope?: KnowledgeScope | string
  scope_ref?: string
  status?: KnowledgeStatus
  approved?: boolean
  version?: number
  published_at?: string | null
  created: string
  updated: string
}

export interface ConnectKnowledgeVersionRecord {
  id: string
  clinic: string
  knowledge: string
  version: number
  previous_content: string
  author?: string
  reason?: string
  created: string
}

export interface ConnectPricePolicyRecord {
  id: string
  clinic: string
  procedure: string
  policy: PricePolicyCode | string
  min_value?: number
  max_value?: number
  fixed_value?: number
  evaluation_value?: number
  evaluation_free?: boolean
  evaluation_discount_on_treatment?: boolean
  advance_payment?: boolean
  payment_terms?: string
  active?: boolean
  approved?: boolean
  created: string
  updated: string
  expand?: { procedure?: { name?: string; category?: string } }
}

export interface ConnectCampaignRecord {
  id: string
  clinic: string
  name: string
  text?: string
  start_date?: string | null
  end_date?: string | null
  active?: boolean
  approved?: boolean
  created: string
  updated: string
}

export interface ConnectScheduleConfigRecord {
  id: string
  clinic: string
  unit: string
  professional?: string
  active?: boolean
  weekday: number
  start_time?: string
  end_time?: string
  lunch_start?: string
  lunch_end?: string
  evaluation_minutes?: number
  timezone?: string
  block_start?: string | null
  block_end?: string | null
  block_reason?: string
  /** Início da vigência das janelas semanais (Fase 2C.1, 'YYYY-MM-DD'). */
  effective_from?: string
  created: string
  updated: string
}

export interface ConnectAuditRecord {
  id: string
  clinic: string
  action: string
  conversation?: string
  message_ref?: string
  detail?: string
  created: string
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  conhecimento_criado: 'Conhecimento criado',
  conhecimento_editado: 'Conhecimento editado',
  conhecimento_publicado: 'Conhecimento publicado',
  conhecimento_rascunho: 'Conhecimento voltou a rascunho',
  conhecimento_desativado: 'Conhecimento desativado',
  politica_criada: 'Política de preço criada',
  politica_editada: 'Política de preço editada',
  campanha_criada: 'Campanha criada',
  campanha_editada: 'Campanha editada',
  agenda_regra_criada: 'Regra de agenda criada',
  agenda_regra_editada: 'Regra de agenda editada',
  pausa_geral_ativada: 'Pausa geral ativada',
  pausa_geral_desativada: 'Pausa geral desativada',
  pausa_numero_ativada: 'Pausa por número ativada',
  pausa_numero_desativada: 'Pausa por número desativada',
  pausa_conversa_ativada: 'Pausa de conversa ativada',
  pausa_conversa_desativada: 'Pausa de conversa desativada',
  transferencia_humano: 'Transferência para humano',
  retomada_ia: 'Retomada pela IA',
  chat_message: 'Mensagem do simulador',
}

/* =====================================================================
 * Controle de atendimento — conversas + números pausados + eventos
 * ===================================================================== */

export interface ConnectControlEventRecord {
  id: string
  clinic: string
  action: string
  conversation?: string
  message_ref?: string
  detail?: string
  created: string
}

export interface ConnectControlNumberRecord {
  id: string
  clinic: string
  number: string
  label?: string
  active?: boolean
  ai_paused?: boolean
  unit?: string
  created: string
  updated: string
}

/** Números com controle individual (pausa/retomada da IA) — connect_numbers. */
export const listControlNumbers = () =>
  pb.collection('connect_numbers').getFullList<ConnectControlNumberRecord>({
    filter: `clinic="${CONNECT_CLINIC}"`,
    sort: '-updated',
  })

/**
 * Atualiza (ou cria) o controle de um número em connect_numbers.
 * `idOrNumber` aceita o id do registro OU o número digitado no Controle:
 * existindo registro para o número, atualiza; não existindo, cria já pausado.
 */
export const updateNumberControl = async (
  idOrNumber: string,
  data: Partial<ConnectControlNumberRecord>,
): Promise<ConnectControlNumberRecord> => {
  const col = pb.collection('connect_numbers')
  try {
    const rec = await col.getOne<ConnectControlNumberRecord>(idOrNumber)
    return await col.update<ConnectControlNumberRecord>(rec.id, data)
  } catch (err: any) {
    if (err?.status !== 404) throw err
  }
  const porNumero = await col
    .getFirstListItem<ConnectControlNumberRecord>(
      `clinic="${CONNECT_CLINIC}" && number="${idOrNumber}"`,
    )
    .catch((err: any) => {
      if (err?.status === 404) return null
      throw err
    })
  if (porNumero) {
    return col.update<ConnectControlNumberRecord>(porNumero.id, data)
  }
  return col.create<ConnectControlNumberRecord>({
    clinic: CONNECT_CLINIC,
    number: idOrNumber,
    label: idOrNumber,
    active: true,
    ai_paused: false,
    ...data,
  })
}

/** Conversas (simulação) para o Controle de atendimento. */
export const getConversations = () =>
  pb.collection('connect_conversations').getFullList<ConnectConversationRecord>({
    filter: `clinic="${CONNECT_CLINIC}" && is_simulation=true`,
    sort: '-updated',
  })

/** Pausa/retoma por conversa + transferência humana (tudo auditado no hook). */
export const updateConversationControl = (id: string, data: Partial<ConnectConversationRecord>) =>
  pb.collection('connect_conversations').update<ConnectConversationRecord>(id, data)

/** Eventos de controle registrados na auditoria (connect_ai_audit). */
export const createControlEvent = (data: {
  action: string
  conversation?: string
  message_ref?: string
  detail?: string
}) =>
  pb.collection('connect_ai_audit').create<ConnectControlEventRecord>({
    clinic: CONNECT_CLINIC,
    ...data,
  })

/* =====================================================================
 * CRUD — settings
 * ===================================================================== */

export const getConnectSettings = async (): Promise<ConnectSettingsRecord | null> => {
  try {
    return await pb
      .collection('connect_settings')
      .getFirstListItem<ConnectSettingsRecord>(`clinic="${CONNECT_CLINIC}"`)
  } catch (err: any) {
    if (err?.status === 404) return null
    throw err
  }
}

export const updateConnectSettings = (id: string, data: Partial<ConnectSettingsRecord>) =>
  pb.collection('connect_settings').update<ConnectSettingsRecord>(id, data)

/* =====================================================================
 * CRUD — conhecimentos
 * ===================================================================== */

export const getKnowledgeList = (opts?: { status?: KnowledgeStatus; category?: string }) => {
  const parts: string[] = [`clinic="${CONNECT_CLINIC}"`]
  if (opts?.status) parts.push(`status="${opts.status}"`)
  if (opts?.category) parts.push(`category="${opts.category}"`)
  return pb.collection('connect_knowledge').getFullList<ConnectKnowledgeRecord>({
    filter: parts.join(' && '),
    sort: '-updated',
  })
}

export const createKnowledge = (
  data: Partial<ConnectKnowledgeRecord> & { category: string; title: string },
) =>
  pb.collection('connect_knowledge').create<ConnectKnowledgeRecord>({
    clinic: CONNECT_CLINIC,
    status: 'rascunho',
    version: 1,
    ...data,
  })

export const updateKnowledge = (id: string, data: Partial<ConnectKnowledgeRecord>) =>
  pb.collection('connect_knowledge').update<ConnectKnowledgeRecord>(id, data)

export const deleteKnowledge = (id: string) => pb.collection('connect_knowledge').delete(id)

/** Versões anteriores de um conhecimento publicado (versionamento). */
export const getKnowledgeVersions = (knowledgeId: string) =>
  pb.collection('connect_knowledge_versions').getFullList<ConnectKnowledgeVersionRecord>({
    filter: `knowledge="${knowledgeId}"`,
    sort: '-version',
  })

export const createKnowledgeVersion = (data: {
  knowledge: string
  version: number
  previous_content: string
  author?: string
  reason?: string
}) =>
  pb.collection('connect_knowledge_versions').create<ConnectKnowledgeVersionRecord>({
    clinic: CONNECT_CLINIC,
    ...data,
  })

/**
 * Publica um conhecimento (rascunho → publicado):
 * se já estava publicado, arquiva o conteúdo antigo em
 * connect_knowledge_versions ANTES de aplicar a nova edição.
 */
export const publishKnowledge = async (
  rec: ConnectKnowledgeRecord,
  edits: Partial<ConnectKnowledgeRecord> = {},
  author?: string,
): Promise<ConnectKnowledgeRecord> => {
  if (rec.status === 'publicado' && Object.keys(edits).length > 0) {
    await createKnowledgeVersion({
      knowledge: rec.id,
      version: rec.version || 1,
      previous_content: rec.content || '',
      author,
      reason: 'edição de conhecimento publicado',
    })
  }
  const novaVersao = rec.status === 'publicado' ? (rec.version || 1) + 1 : rec.version || 1
  return updateKnowledge(rec.id, {
    ...edits,
    status: 'publicado',
    approved: true,
    version: novaVersao,
    published_at: new Date().toISOString(),
  })
}

/* =====================================================================
 * CRUD — políticas de preço
 * ===================================================================== */

export const getPricePolicies = () =>
  pb.collection('connect_price_policies').getFullList<ConnectPricePolicyRecord>({
    filter: `clinic="${CONNECT_CLINIC}"`,
    sort: '-updated',
    expand: 'procedure',
  })

export const createPricePolicy = (
  data: Partial<ConnectPricePolicyRecord> & { procedure: string; policy: string },
) =>
  pb.collection('connect_price_policies').create<ConnectPricePolicyRecord>({
    clinic: CONNECT_CLINIC,
    active: true,
    approved: true,
    ...data,
  })

export const updatePricePolicy = (id: string, data: Partial<ConnectPricePolicyRecord>) =>
  pb.collection('connect_price_policies').update<ConnectPricePolicyRecord>(id, data)

export const deletePricePolicy = (id: string) => pb.collection('connect_price_policies').delete(id)

/* =====================================================================
 * CRUD — campanhas
 * ===================================================================== */

export const getCampaigns = () =>
  pb.collection('connect_campaigns').getFullList<ConnectCampaignRecord>({
    filter: `clinic="${CONNECT_CLINIC}"`,
    sort: '-updated',
  })

export const createCampaign = (data: Partial<ConnectCampaignRecord> & { name: string }) =>
  pb.collection('connect_campaigns').create<ConnectCampaignRecord>({
    clinic: CONNECT_CLINIC,
    active: true,
    approved: true,
    ...data,
  })

export const updateCampaign = (id: string, data: Partial<ConnectCampaignRecord>) =>
  pb.collection('connect_campaigns').update<ConnectCampaignRecord>(id, data)

export const deleteCampaign = (id: string) => pb.collection('connect_campaigns').delete(id)

/* =====================================================================
 * CRUD — regras de agenda
 * ===================================================================== */

export const getScheduleRules = () =>
  pb.collection('connect_schedule_config').getFullList<ConnectScheduleConfigRecord>({
    filter: `clinic="${CONNECT_CLINIC}"`,
    sort: 'weekday',
  })

export const createScheduleRule = (
  data: Partial<ConnectScheduleConfigRecord> & { unit: string; weekday: number },
) =>
  pb.collection('connect_schedule_config').create<ConnectScheduleConfigRecord>({
    clinic: CONNECT_CLINIC,
    evaluation_minutes: 60,
    timezone: 'America/Sao_Paulo',
    ...data,
  })

export const updateScheduleRule = (id: string, data: Partial<ConnectScheduleConfigRecord>) =>
  pb.collection('connect_schedule_config').update<ConnectScheduleConfigRecord>(id, data)

export const deleteScheduleRule = (id: string) =>
  pb.collection('connect_schedule_config').delete(id)

/* =====================================================================
 * Controle de atendimento
 * ===================================================================== */

/** Conversas de SIMULAÇÃO (Fase 1) — nunca toca no CRM. */
export const getSimulationConversations = () =>
  pb.collection('connect_conversations').getFullList<ConnectConversationRecord>({
    filter: `clinic="${CONNECT_CLINIC}" && is_simulation=true`,
    sort: '-updated',
  })

export const updateConversation = (id: string, data: Partial<ConnectConversationRecord>) =>
  pb.collection('connect_conversations').update<ConnectConversationRecord>(id, data)

export const getAuditList = (limit = 100) =>
  pb.collection('connect_ai_audit').getList<ConnectAuditRecord>(1, limit, {
    filter: `clinic="${CONNECT_CLINIC}"`,
    sort: '-created',
  })

/* =====================================================================
 * Mensagens de uma conversa (simulação)
 * ===================================================================== */

/** Mensagens de uma conversa em ordem cronológica (connect_messages). */
export const getSimulationMessages = (conversationId: string) =>
  pb.collection('connect_messages').getFullList<ConnectMessageRecord>({
    filter: `conversation="${conversationId}"`,
    sort: 'created',
  })

/* =====================================================================
 * Chat com a Geovanna (rota do hook connect_chat.js — streaming SSE)
 * ===================================================================== */

export interface ConnectChatContext {
  procedimento?: string
  unidade?: string
  perfil?: string
}

export interface ConnectChatStreamHandlers {
  onChunk: (text: string) => void
  onDone: (full: string) => void
  onError: (err: string) => void
}

/** Ids devolvidos pelo hook: conversa nativa do agente (memória) + espelho local. */
export interface ConnectChatMeta {
  agentConversationId?: string
  conversaId?: string
}

const BACKEND_URL = (import.meta.env.VITE_POCKETBASE_URL || pb.baseUrl || '').replace(/\/$/, '')

export const streamConnectChat = async (
  message: string,
  handlers: ConnectChatStreamHandlers,
  opts?: {
    context?: ConnectChatContext
    conversaId?: string
    agentConversationId?: string
  },
): Promise<ConnectChatMeta | undefined> => {
  try {
    const token = pb.authStore.token
    const res = await fetch(`${BACKEND_URL}/backend/v1/connect/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token,
      },
      body: JSON.stringify({
        message,
        clinic: CONNECT_CLINIC,
        origem: 'simulacao',
        conversa_id: opts?.conversaId,
        agent_conversation_id: opts?.agentConversationId,
        context: opts?.context || {},
      }),
    })

    if (!res.ok || !res.body) {
      let detail = 'Falha na conversa com a Geovanna'
      try {
        const j = await res.json()
        if (j?.message || j?.error) detail = j.message || j.error
      } catch {
        /* intentionally ignored */
      }
      handlers.onError(detail)
      return
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let full = ''

    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        const dataLine = line.split('\n').find((l) => l.startsWith('data:'))
        if (!dataLine) continue
        const payload = dataLine.slice(5).trim()
        if (!payload || payload === '[DONE]') continue
        try {
          const evt = JSON.parse(payload)
          if (evt.content) {
            full += evt.content
            handlers.onChunk(evt.content)
          }
        } catch {
          /* intentionally ignored */
        }
      }
    }
    handlers.onDone(full)
    return {
      agentConversationId: res.headers.get('X-Agent-Conversation-Id') || undefined,
      conversaId: res.headers.get('X-Conversa-Id') || undefined,
    }
  } catch (err: any) {
    handlers.onError(String(err?.message || err))
    return undefined
  }
}

export interface ConnectChatHistoryItem {
  id: string
  direction: string
  text: string
  origin: string
  created: string
}

export const getConnectChatHistory = async (
  conversaId: string,
): Promise<ConnectChatHistoryItem[]> => {
  const res = await fetch(`${BACKEND_URL}/backend/v1/connect/chat/history/${conversaId}`, {
    headers: { Authorization: pb.authStore.token },
  })
  if (!res.ok) return []
  const json = await res.json()
  return Array.isArray(json?.messages) ? json.messages : []
}
