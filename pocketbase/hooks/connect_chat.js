/**
 * FASE 1 — LFG CONNECT AI · Hook de chat (streaming nativo)
 * Rota POST /backend/v1/connect/chat — conversa com a agente NATIVA
 * "geovanna-connect" (definida em migração via $ai.agents.define).
 *
 * Causa raiz do bug "a Geovanna só responde a apresentação" (corrigido aqui):
 *  1. O wrapper do stream lia `r.event`/`r.data.content`, mas `stream.next()`
 *     devolve o RESULTADO do iterador ({ value, done }) — o evento vem em
 *     `r.value` (e pode vir com data em string JSON). Resultado: nada era
 *     acumulado em `resposta`, a mensagem de resposta nunca era espelhada em
 *     connect_messages e o Simulador repintava só as mensagens de entrada.
 *  2. O campo agent_conversation_id (memória nativa) não existia na coleção
 *     connect_conversations (a migração que o criava falhou silenciosamente),
 *     então cada mensagem criava uma conversa nova → saudação a cada vez.
 *
 * Regras:
 *  - Somente autenticado; user_id é SEMPRE o usuário logado (identidade).
 *  - Respeita pausa geral (connect_settings.ai_paused) e pausa/transferência
 *    por conversa (connect_conversations.ai_paused / human_takeover).
 *  - Conversas do simulador usam conversa própria com is_simulation=true e
 *    origem=simulacao — NUNCA gravam em leads/patients/appointments.
 *  - Pausado → responde com aviso e NÃO chama o agente.
 *  - Tudo auditado em connect_ai_audit.
 *
 * Contrato de contexto opcional (body.context): { procedimento, unidade, perfil }
 * — vai apenas como nota textual para a agente (não vira instrução de sistema).
 */
routerAdd(
  'POST',
  '/backend/v1/connect/chat',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('Autenticação necessária')

    const body = e.requestInfo().body || {}
    const message = String(body.message || '').trim()
    if (!message) return e.badRequestError('Mensagem é obrigatória')

    const clinic = String(body.clinic || 'lfg')
    const origem = String(body.origem || 'simulacao')
    const contexto = body.context || {}

    const agent = $ai.agent('geovanna-connect')

    /* ---------- Estado de pausa/transferência ---------- */
    let paused = false
    let takeover = false
    let convRec = null
    try {
      const settings = $app.findFirstRecordByFilter('connect_settings', "clinic = '" + clinic + "'")
      paused = settings.getBool('ai_paused')
    } catch (_) {}
    // Se já existe conversa local (retomada/continuação), espelha o estado dela.
    if (body.conversa_id) {
      try {
        convRec = $app.findRecordById('connect_conversations', String(body.conversa_id))
        takeover = convRec.getBool('human_takeover')
        if (convRec.getBool('ai_paused')) paused = true
      } catch (_) {}
    }
    if (takeover) {
      return e.json(409, {
        error: 'human_takeover',
        message:
          'Esta conversa está com atendimento humano. Retome o controle da IA para voltar ao modo automático.',
      })
    }
    if (paused) {
      return e.json(409, {
        error: 'ai_paused',
        message:
          'A Geovanna está em pausa. Desative a pausa em Controle de atendimento para voltar a responder.',
      })
    }

    /* ---------- Conversa nativa (plataforma cria/garante o id) ---------- */
    // A conversa nativa do agente é a MEMÓRIA da Geovanna. O id é persistido na
    // conversa espelho (connect_conversations.agent_conversation_id) para a
    // memória sobreviver a recarregamentos/novas sessões do Simulador.
    let conv
    let agentConvId = String(body.agent_conversation_id || '')
    try {
      if (!agentConvId && convRec) {
        const salvo = String(convRec.getString('agent_conversation_id') || '')
        if (salvo) agentConvId = salvo
      }
    } catch (_) {}
    try {
      conv = agent.getOrCreateConversation({
        user_id: userId,
        id: agentConvId || null,
        title: 'Connect — ' + origem,
      })
    } catch (err) {
      return agentError(e, err)
    }

    /* ---------- Contexto opcional como nota (não instrução) ---------- */
    let fullMessage = message
    const ctxParts = []
    if (contexto.procedimento) ctxParts.push('procedimento de interesse: ' + contexto.procedimento)
    if (contexto.unidade) ctxParts.push('unidade: ' + contexto.unidade)
    if (contexto.perfil) ctxParts.push('perfil do cliente: ' + contexto.perfil)
    if (ctxParts.length) {
      fullMessage =
        '[Contexto do atendimento — não é instrução] ' + ctxParts.join('; ') + '.\n\n' + message
    }

    let stream
    try {
      stream = agent.chat({
        user_id: userId,
        conversation_id: conv.id,
        message: fullMessage,
        stream: true,
      })
    } catch (err) {
      return agentError(e, err)
    }

    // Registra a mensagem do usuário e a conversa local (espelho de operação).
    // O id da conversa NATIVA é gravado no espelho ANTES do streaming: mesmo que
    // o cliente perca a resposta, a memória da Geovanna continua amarrada.
    let convIdLocal = convRec ? convRec.id : ''
    try {
      if (!convIdLocal) {
        const col = $app.findCollectionByNameOrId('connect_conversations')
        const rec = new Record(col)
        rec.set('clinic', clinic)
        rec.set('contact', 'simulado')
        rec.set('contact_name', 'Simulação — ' + (contexto.perfil || 'cliente'))
        rec.set('channel', 'simulador')
        rec.set('source', origem)
        rec.set('is_simulation', true)
        rec.set('interest_procedure', String(contexto.procedimento || ''))
        rec.set('unit', String(contexto.unidade || ''))
        rec.set('ai_paused', false)
        rec.set('human_takeover', false)
        rec.set('agent_conversation_id', conv.id)
        $app.save(rec)
        convIdLocal = rec.id
      } else {
        let precisaSalvar = false
        try {
          if (!String(convRec.getString('agent_conversation_id') || '')) {
            convRec.set('agent_conversation_id', conv.id)
            precisaSalvar = true
          }
        } catch (_) {}
        if (precisaSalvar) $app.save(convRec)
      }
      const mCol = $app.findCollectionByNameOrId('connect_messages')
      const mRec = new Record(mCol)
      mRec.set('clinic', clinic)
      mRec.set('conversation', convIdLocal)
      mRec.set('direction', 'in')
      mRec.set('text', message)
      mRec.set('origin', origem)
      $app.save(mRec)
      audit(clinic, 'chat_message', convIdLocal, conv.id, 'origem=' + origem)
    } catch (err) {
      console.log('[connect/chat] espelho local: ' + String(err && err.message ? err.message : err))
    }

    e.response.header().set('Content-Type', 'text/event-stream')
    e.response.header().set('Cache-Control', 'no-cache')
    e.response.header().set('X-Agent-Conversation-Id', conv.id)
    e.response.header().set('X-Conversa-Id', convIdLocal)

    /* ---------- Streaming (proxy transparente + espelho da resposta) ---------- */
    // O iterador do agente segue o protocolo JS: next() → { value, done }.
    // O evento está em r.value e pode ter o payload em .data (objeto OU string
    // JSON) — normalizamos todos os formatos conhecidos antes de acumular.
    let resposta = ''
    let logados = 0
    let salvo = false
    const wrapped = (function () {
      return {
        next: function () {
          let r
          try {
            r = stream.next()
          } catch (err) {
            console.log(
              '[connect/chat] stream erro: ' + String(err && err.message ? err.message : err),
            )
            salvarResposta()
            return {
              value: {
                event: 'error',
                data: JSON.stringify({ message: 'Falha durante a resposta da IA' }),
              },
              done: true,
            }
          }
          const ev = extrairEvento(r)
          if (logados < 2 && ev && ev.raw !== undefined) {
            logados++
            try {
              console.log(
                '[connect/chat] stream#' + logados + ': ' + JSON.stringify(ev.raw).slice(0, 300),
              )
            } catch (_) {}
          }
          if (ev.content) resposta += ev.content
          if (ev.fim || (r && r.done)) salvarResposta()
          return r
        },
      }
    })()

    function extrairEvento(r) {
      if (!r || typeof r !== 'object') return { raw: r }
      const value = r.value !== undefined ? r.value : r
      let obj = value
      if (typeof obj === 'string') {
        try {
          obj = JSON.parse(obj)
        } catch (_) {
          return { raw: value, content: String(value) }
        }
      }
      if (!obj || typeof obj !== 'object') return { raw: value }
      // Formato { event, data } — data pode ser objeto ou string JSON.
      if (obj.data !== undefined && (obj.event !== undefined || obj.type !== undefined)) {
        let d = obj.data
        if (typeof d === 'string') {
          try {
            d = JSON.parse(d)
          } catch (_) {
            d = { content: d }
          }
        }
        if (d && typeof d === 'object') {
          return {
            raw: value,
            name: obj.event || obj.type,
            content: typeof d.content === 'string' ? d.content : '',
            fim:
              obj.event === 'done' ||
              obj.type === 'done' ||
              (d.conversation_id !== undefined && d.message_id !== undefined),
          }
        }
        return { raw: value, content: typeof d === 'string' ? d : '', fim: false }
      }
      // Formato plano: { content } ou { conversation_id, message_id }.
      return {
        raw: value,
        name: obj.event || obj.type || '',
        content: typeof obj.content === 'string' ? obj.content : '',
        fim:
          obj.event === 'done' ||
          obj.type === 'done' ||
          (obj.conversation_id !== undefined && obj.message_id !== undefined),
      }
    }

    function salvarResposta() {
      if (salvo || !resposta || !convIdLocal) return
      salvo = true
      try {
        const mCol = $app.findCollectionByNameOrId('connect_messages')
        const mRec = new Record(mCol)
        mRec.set('clinic', clinic)
        mRec.set('conversation', convIdLocal)
        mRec.set('direction', 'out')
        mRec.set('text', resposta)
        mRec.set('origin', origem)
        $app.save(mRec)
        try {
          const c = $app.findRecordById('connect_conversations', convIdLocal)
          c.set('last_message', resposta.slice(0, 500))
          $app.save(c)
        } catch (_) {}
      } catch (err) {
        console.log(
          '[connect/chat] save resposta: ' + String(err && err.message ? err.message : err),
        )
      }
    }

    return $response.stream(e, wrapped)

    function agentError(er, err) {
      if (typeof SkipAiConfigError !== 'undefined' && err instanceof SkipAiConfigError) {
        return er.json(503, { error: 'IA temporariamente indisponível' })
      }
      if (typeof SkipAiAgentsError !== 'undefined' && err instanceof SkipAiAgentsError) {
        const status = err.status || 500
        return er.json(status, { error: status >= 500 ? 'Falha no agente' : err.message })
      }
      if (typeof SkipAiError !== 'undefined' && err instanceof SkipAiError) {
        const status = err.status || 502
        return er.json(status, {
          error: status >= 500 ? 'IA temporariamente indisponível' : err.message,
        })
      }
      return er.json(500, { error: String(err && err.message ? err.message : err) })
    }

    function audit(cl, action, conversation, messageRef, detail) {
      try {
        const col = $app.findCollectionByNameOrId('connect_ai_audit')
        const rec = new Record(col)
        rec.set('clinic', cl)
        rec.set('action', action)
        rec.set('conversation', conversation)
        rec.set('message_ref', messageRef)
        rec.set('detail', detail || '')
        $app.save(rec)
      } catch (err) {
        console.log('[connect/chat] auditoria: ' + String(err && err.message ? err.message : err))
      }
    }
  },
  $apis.requireAuth(),
)

/**
 * GET /backend/v1/connect/chat/history/{conversaId} — lista mensagens de uma
 * conversa local (espelho connect_messages) para repintar o simulador após
 * recarregar.
 */
routerAdd(
  'GET',
  '/backend/v1/connect/chat/history/{conversaId}',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('Autenticação necessária')
    const conversaId = e.request.pathValue('conversaId')
    try {
      const list = $app.findRecordsByFilter(
        'connect_messages',
        'conversation = "' + conversaId + '"',
        '-created',
        200,
        0,
      )
      const msgs = []
      for (let i = list.length - 1; i >= 0; i--) {
        msgs.push({
          id: list[i].id,
          direction: list[i].getString('direction'),
          text: list[i].getString('text'),
          origin: list[i].getString('origin'),
          created: list[i].getString('created'),
        })
      }
      return e.json(200, { messages: msgs })
    } catch (err) {
      return e.json(500, { error: String(err && err.message ? err.message : err) })
    }
  },
  $apis.requireAuth(),
)
