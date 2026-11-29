/**
 * FASE 1 — LFG CONNECT AI · Migração 1/2
 * Coleções novas com prefixo connect_* (10 coleções), ADITIVAS — não altera
 * nenhuma coleção existente. Todas idempotentes (cria só se não existir) e
 * reversíveis (down remove apenas as coleções criadas aqui).
 *
 * Preparação multi-clínica: TODAS têm campo `clinic` (texto, default 'lfg')
 * e as regras de API já filtram/validam esse campo.
 *
 * Funil de 14 status: NÃO mexe no enum de `leads` (5 valores) — o funil
 * completo vai em connect_lead_status / connect_funnel_events (estrutura
 * complementar, pendência de ponte fica para Fase 2/3).
 */
migrate(
  (app) => {
    const AUTODATE = [
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ]

    /** Regra base de acesso (autenticado) — a validação fina de clinic é no hook. */
    const authed = "@request.auth.id != ''"

    const connectCollections = [
      {
        name: 'connect_settings',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: authed,
        deleteRule: null,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'assistant_name', type: 'text', required: false },
          { name: 'default_greeting', type: 'text', required: false },
          { name: 'ai_paused', type: 'bool', required: false },
          { name: 'logo_url', type: 'text', required: false },
          { name: 'timezone', type: 'text', required: false },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_numbers',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: authed,
        deleteRule: authed,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'number', type: 'text', required: true },
          { name: 'label', type: 'text', required: false },
          { name: 'active', type: 'bool', required: false },
          { name: 'ai_paused', type: 'bool', required: false },
          { name: 'unit', type: 'text', required: false },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_conversations',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: authed,
        deleteRule: null,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'contact', type: 'text', required: false },
          { name: 'contact_name', type: 'text', required: false },
          { name: 'receiving_number', type: 'text', required: false },
          { name: 'channel', type: 'text', required: false },
          { name: 'ai_paused', type: 'bool', required: false },
          { name: 'human_takeover', type: 'bool', required: false },
          { name: 'funnel_status', type: 'text', required: false },
          { name: 'last_message', type: 'text', required: false },
          { name: 'next_action', type: 'text', required: false },
          { name: 'interest_procedure', type: 'text', required: false },
          { name: 'unit', type: 'text', required: false },
          { name: 'source', type: 'text', required: false },
          { name: 'is_simulation', type: 'bool', required: false },
          { name: 'first_contact_at', type: 'autodate', onCreate: true, onUpdate: false },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_messages',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'conversation', type: 'text', required: true },
          { name: 'direction', type: 'text', required: false },
          { name: 'text', type: 'text', required: false },
          { name: 'msg_type', type: 'text', required: false },
          { name: 'transcription', type: 'text', required: false },
          { name: 'origin', type: 'text', required: false },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_knowledge',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: authed,
        deleteRule: authed,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'category', type: 'text', required: true },
          { name: 'title', type: 'text', required: true },
          { name: 'content', type: 'text', required: false },
          { name: 'trigger_questions', type: 'text', required: false },
          { name: 'ideal_response_example', type: 'text', required: false },
          { name: 'forbidden_response_example', type: 'text', required: false },
          { name: 'scope', type: 'text', required: false },
          { name: 'scope_ref', type: 'text', required: false },
          { name: 'status', type: 'text', required: false },
          { name: 'approved', type: 'bool', required: false },
          { name: 'version', type: 'number', min: 0, onlyInt: true },
          { name: 'published_at', type: 'date' },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_knowledge_versions',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: null,
        deleteRule: authed,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'knowledge', type: 'text', required: true },
          { name: 'version', type: 'number', min: 0, onlyInt: true },
          { name: 'previous_content', type: 'text', required: false },
          { name: 'author', type: 'text', required: false },
          { name: 'reason', type: 'text', required: false },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_price_policies',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: authed,
        deleteRule: authed,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'procedure', type: 'text', required: true },
          { name: 'policy', type: 'text', required: true },
          { name: 'min_value', type: 'number', min: 0 },
          { name: 'max_value', type: 'number', min: 0 },
          { name: 'fixed_value', type: 'number', min: 0 },
          { name: 'evaluation_value', type: 'number', min: 0 },
          { name: 'evaluation_free', type: 'bool', required: false },
          { name: 'evaluation_discount_on_treatment', type: 'bool', required: false },
          { name: 'advance_payment', type: 'bool', required: false },
          { name: 'payment_terms', type: 'text', required: false },
          { name: 'active', type: 'bool', required: false },
          { name: 'approved', type: 'bool', required: false },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_campaigns',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: authed,
        deleteRule: authed,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'name', type: 'text', required: true },
          { name: 'text', type: 'text', required: false },
          { name: 'start_date', type: 'date' },
          { name: 'end_date', type: 'date' },
          { name: 'active', type: 'bool', required: false },
          { name: 'approved', type: 'bool', required: false },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_schedule_config',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: authed,
        deleteRule: null,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'unit', type: 'text', required: true },
          { name: 'professional', type: 'text', required: false },
          { name: 'weekday', type: 'number', min: 0, max: 6, onlyInt: true },
          { name: 'start_time', type: 'text', required: false },
          { name: 'end_time', type: 'text', required: false },
          { name: 'lunch_start', type: 'text', required: false },
          { name: 'lunch_end', type: 'text', required: false },
          { name: 'evaluation_minutes', type: 'number', min: 0, onlyInt: true },
          { name: 'timezone', type: 'text', required: false },
          { name: 'block_start', type: 'date' },
          { name: 'block_end', type: 'date' },
          { name: 'block_reason', type: 'text', required: false },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_ai_audit',
        listRule: authed,
        viewRule: authed,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'action', type: 'text', required: true },
          { name: 'conversation', type: 'text', required: false },
          { name: 'message_ref', type: 'text', required: false },
          { name: 'detail', type: 'text', required: false },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_lead_status',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: authed,
        deleteRule: null,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'code', type: 'text', required: true },
          { name: 'label', type: 'text', required: true },
          { name: 'sort', type: 'number', min: 0, onlyInt: true },
          ...AUTODATE,
        ],
      },
      {
        name: 'connect_funnel_events',
        listRule: authed,
        viewRule: authed,
        createRule: authed,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'clinic', type: 'text', required: false },
          { name: 'conversation', type: 'text', required: true },
          { name: 'from_status', type: 'text', required: false },
          { name: 'to_status', type: 'text', required: true },
          { name: 'reason', type: 'text', required: false },
          ...AUTODATE,
        ],
      },
    ]

    for (const def of connectCollections) {
      try {
        app.findCollectionByNameOrId(def.name)
        console.log('[connect] coleção já existe, mantendo: ' + def.name)
      } catch (_) {
        const col = new Collection({
          type: 'base',
          name: def.name,
          listRule: def.listRule,
          viewRule: def.viewRule,
          createRule: def.createRule,
          updateRule: def.updateRule,
          deleteRule: def.deleteRule,
          fields: def.fields,
        })
        app.save(col)
        console.log('[connect] coleção criada: ' + def.name)
      }
    }
  },
  (app) => {
    // down: remove APENAS as coleções criadas nesta migração (reversível)
    const names = [
      'connect_funnel_events',
      'connect_lead_status',
      'connect_ai_audit',
      'connect_schedule_config',
      'connect_campaigns',
      'connect_price_policies',
      'connect_knowledge_versions',
      'connect_knowledge',
      'connect_messages',
      'connect_conversations',
      'connect_numbers',
      'connect_settings',
    ]
    for (const name of names) {
      try {
        const col = app.findCollectionByNameOrId(name)
        app.delete(col)
        console.log('[connect down] coleção removida: ' + name)
      } catch (_) {
        /* já não existe */
      }
    }
  },
)
