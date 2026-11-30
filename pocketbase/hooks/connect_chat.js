/**
 * FASE 1 — LFG CONNECT AI · Hook de chat (streaming nativo)
 * Rota POST /backend/v1/connect/chat — conversa com a agente NATIVA
 * "geovanna-connect" (definida em migração via $ai.agents.define).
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

    /* ---------- Streaming ---------- */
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

    // Registra a mensagem do usuário e a conversa local (espelho de operação)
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
      } else if (convRec) {
        try {
          if (!String(convRec.getString('agent_conversation_id') || '')) {
            convRec.set('agent_conversation_id', conv.id)
            $app.save(convRec)
          }
        } catch (_) {}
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

    // Registra a resposta da agente quando o stream termina
    let resposta = ''
    const wrapped = (function () {
      const events = []
      return {
        next: function () {
          const r = stream.next()
          if (r && r.event === 'chunk' && r.data && r.data.content) resposta += r.data.content
          if (r && r.event === 'done' && resposta) {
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
          return r
        },
      }
    })()
    $response.stream(e, wrapped)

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
 * GET /backend/v1/connect/chat/history — lista mensagens de uma conversa local
 * (espelho connect_messages) para repintar o simulador após recarregar.
 */
routerAdd(
  'GET',
  '/backend/v1/connect/chat/history',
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
