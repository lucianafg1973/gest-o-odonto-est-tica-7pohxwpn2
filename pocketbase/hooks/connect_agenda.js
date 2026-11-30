/**
 * LFG CONNECT FASE 2A — Agenda do SISTEMA (coleção appointments — ÚNICA fonte
 * oficial de agendamentos; sem Google Agenda, sem agenda paralela).
 *
 * ROTAS (todas autenticadas; clinic sempre do body/query):
 *  GET  /backend/v1/connect/agenda/livres   — opções por dia (até 3 por dia)
 *  GET  /backend/v1/connect/agenda/dia      — agenda de um dia (ocupantes + regras)
 *  POST /backend/v1/connect/agenda/agendar  — cria agendamento (origin=geovanna|manual)
 *  POST /backend/v1/connect/agenda/remarcar — remarca (history + evento de status)
 *  POST /backend/v1/connect/agenda/cancelar — cancela (desmarcado_paciente|desmarcado_clinica)
 *  POST /backend/v1/connect/agenda/bloquear — férias/exceção (dia inteiro → config; parcial → compromisso)
 *
 * ESTRUTURA REAL DO BANCO (migrações 0018 + 20251117100024):
 *  - appointments: date (DATA), start_time/end_time (HH:MM), status com os 9 valores
 *    da 0018, entry_kind ('consulta'|'compromisso'), entry_title, is_all_day,
 *    origin (manual|geovanna), pending_payment (bool), connect_type (relation),
 *    source_lead (relation → leads), rescheduled_from (relation → appointments —
 *    NÃO gravar data nela), reschedule_history (json), professional (relation).
 *    SEM clinic, SEM active, SEM blocked, SEM title, SEM patient_phone, SEM unit.
 *  - connect_schedule_config: block_start/block_end são DATE (não HH:MM!).
 *    Bloqueio de dia inteiro = block_start == block_end; intervalo bs <= data <= be
 *    bloqueia o dia. active=true = expediente; ativa=false = linha de exceção.
 *  - connect_appointment_types: label (FILTRAR por label, não code), duration_minutes,
 *    auto_schedule, requires_authorization, require_advance (política de reserva),
 *    evaluation_policy, active.
 *  - appointment_status_events: from_status/to_status/reason/actor_kind com enum
 *    clinica|paciente|sistema (a IA do Connect usa 'sistema'; equipe usa 'clinica').
 *  - Telefone SEMPRE do expand de patient. NUNCA cria paciente (vínculo só via
 *    source_lead). Conflito validado por PROFISSIONAL com duração integral.
 *
 * body.simulacao = true → nada é gravado (Simulador devolve só a validação).
 *
 * IMPORTANTE (Goja): TODAS as funções auxiliares vivem DENTRO de cada callback —
 * declarações top-level entre callbacks não são visíveis dentro deles.
 */

routerAdd(
  'GET',
  '/backend/v1/connect/agenda/livres',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('Autenticação necessária')
    const q = e.requestInfo().query || {}
    const clinic = String(q.clinic || 'lfg')
    const typeLabel = String(q.type || 'Avaliação')
    const dias = Math.min(Math.max(parseInt(q.dias || '14', 10) || 14, 1), 45)
    const profId = String(q.professional || '')

    // ---- auxiliares (escopo do callback) ----
    function toHHMM(min) {
      const h = Math.floor(min / 60)
      const m = min % 60
      return (h < 10 ? '0' + h : '' + h) + ':' + (m < 10 ? '0' + m : '' + m)
    }
    function toMin(hhmm) {
      const parts = String(hhmm || '').split(':')
      return (parseInt(parts[0] || '0', 10) || 0) * 60 + (parseInt(parts[1] || '0', 10) || 0)
    }
    function isoDateInTZ(date) {
      // Data local (America/Sao_Paulo = UTC-3 sem DST) em ISO yyyy-mm-dd.
      const d = new Date(date.getTime() - 3 * 3600 * 1000)
      return d.toISOString().slice(0, 10)
    }
    function weekdayInTZ(iso) {
      const d = new Date(iso + 'T12:00:00Z')
      return d.getUTCDay() // 0=dom … 6=sáb
    }
    // appointments.date é tipo DATE → filtro por intervalo do dia local
    // ("yyyy-mm-dd 00:00:00.000Z" a < dia seguinte). starts_with NÃO é sintaxe
    // válida de filtro PocketBase.
    function filtroDia(dateISO) {
      const next = new Date(new Date(dateISO + 'T12:00:00Z').getTime() + 86400000)
      const nextISO = next.toISOString().slice(0, 10)
      return 'date >= "' + dateISO + ' 00:00:00.000Z" && date < "' + nextISO + ' 00:00:00.000Z"'
    }
    function carregarCfg(cl, prof) {
      // professional é relation — filtra pelo id quando informado
      let filtro = "clinic = '" + cl + "'"
      if (prof) filtro += " && professional = '" + prof + "'"
      const rows = $app.findRecordsByFilter('connect_schedule_config', filtro, 'weekday', 50, 0)
      const cfg = []
      for (let i = 0; i < rows.length; i++) {
        cfg.push({
          weekday: rows[i].getInt('weekday'),
          active: rows[i].getBool('active'),
          start: rows[i].getString('start_time'),
          end: rows[i].getString('end_time'),
          lunch_start: rows[i].getString('lunch_start'),
          lunch_end: rows[i].getString('lunch_end'),
          // DATE → 'yyyy-mm-dd 00:00:00.000Z'; normaliza para yyyy-mm-dd
          block_start: String(rows[i].getString('block_start') || '').slice(0, 10),
          block_end: String(rows[i].getString('block_end') || '').slice(0, 10),
          block_reason: rows[i].getString('block_reason'),
        })
      }
      return cfg
    }
    /**
     * Janelas de expediente de um dia. Bloqueio: block_start/block_end são DATAS —
     * o dia está bloqueado quando bs <= dateISO <= be (bs == be = dia inteiro).
     * Retorna { janelas, diaBloqueado }.
     */
    function janelasDoDia(cfgList, weekday, dateISO) {
      const janelas = []
      let diaBloqueado = false
      for (let i = 0; i < cfgList.length; i++) {
        const c = cfgList[i]
        if (c.block_start && c.block_end && dateISO >= c.block_start && dateISO <= c.block_end) {
          diaBloqueado = true
          continue
        }
        if (c.weekday !== weekday || !c.active) continue
        if (!c.start || !c.end) continue
        janelas.push(c)
      }
      return { janelas: janelas, diaBloqueado: diaBloqueado }
    }
    function minutosLivres(janelas, ocupadosMin, duracao, slotStep) {
      // ocupadosMin: array [{start,end}] em minutos
      function conflita(a, b) {
        return a.start < b.end && b.start < a.end
      }
      const livres = []
      for (let j = 0; j < janelas.length; j++) {
        const c = janelas[j]
        const jStart = toMin(c.start)
        const jEnd = toMin(c.end)
        const intervalos = []
        const lStart = c.lunch_start ? toMin(c.lunch_start) : -1
        const lEnd = c.lunch_end ? toMin(c.lunch_end) : -1
        let cursor = jStart
        function corta(a, b) {
          if (a >= b) return
          if (lStart >= 0 && b > lStart && a < lEnd) {
            corta(a, lStart)
            corta(lEnd, b)
            return
          }
          intervalos.push({ start: a, end: b })
        }
        corta(cursor, jEnd)
        for (let k = 0; k < intervalos.length; k++) {
          for (let t = intervalos[k].start; t + duracao <= intervalos[k].end; t += slotStep) {
            const slot = { start: t, end: t + duracao }
            let ok = true
            for (let o = 0; o < ocupadosMin.length; o++) {
              if (conflita(slot, ocupadosMin[o])) {
                ok = false
                break
              }
            }
            if (ok) livres.push(toHHMM(t))
          }
        }
      }
      return livres
    }
    function ocupantesDoDia(cl, dateISO, prof) {
      let filtro =
        filtroDia(dateISO) +
        ' && ' +
        (prof ? 'professional = "' + prof + '" && ' : '') +
        "status != 'desmarcado_clinica' && status != 'desmarcado_paciente'"
      let rows = []
      try {
        rows = $app.findRecordsByFilter('appointments', filtro, 'start_time', 200, 0)
      } catch (err) {
        console.log('[connect/agenda] ocupantes: ' + String(err && err.message ? err.message : err))
      }
      const out = []
      for (let i = 0; i < rows.length; i++) {
        out.push({
          start: toMin(rows[i].getString('start_time')),
          end: toMin(rows[i].getString('end_time')),
        })
      }
      return out
    }

    // ---- execução ----
    try {
      const cfgList = carregarCfg(clinic, profId)
      // tipo (duração + política) — FILTRO POR LABEL (campo real)
      let tipo = null
      try {
        tipo = $app.findFirstRecordByFilter(
          'connect_appointment_types',
          "clinic = '" + clinic + "' && label ~ '" + typeLabel.replace(/'/g, "\\'") + "'",
        )
      } catch (_) {}
      const duracao = tipo ? tipo.getInt('duration_minutes') || 60 : 60
      const slotStep = duracao // slots encadeados à duração

      const hoje = isoDateInTZ(new Date())
      const porDia = []
      for (let i = 0; i < dias && porDia.length < 10; i++) {
        const d = new Date(new Date(hoje + 'T12:00:00Z').getTime() + i * 86400000)
        const dateISO = isoDateInTZ(d)
        const weekday = weekdayInTZ(dateISO)
        const dia = janelasDoDia(cfgList, weekday, dateISO)
        if (dia.diaBloqueado || !dia.janelas.length) continue
        const ocupados = ocupantesDoDia(clinic, dateISO, profId)
        const livres = minutosLivres(dia.janelas, ocupados, duracao, slotStep)
        if (!livres.length) continue
        porDia.push({ date: dateISO, weekday: weekday, livres: livres.slice(0, 3) })
      }
      return e.json(200, { type: typeLabel, duration_minutes: duracao, dias: porDia })
    } catch (err) {
      return e.json(500, { error: String(err && err.message ? err.message : err) })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/connect/agenda/dia',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('Autenticação necessária')
    const q = e.requestInfo().query || {}
    const clinic = String(q.clinic || 'lfg')
    const dateISO = String(q.date || '')
    const profId = String(q.professional || '')

    function toMin(hhmm) {
      const parts = String(hhmm || '').split(':')
      return (parseInt(parts[0] || '0', 10) || 0) * 60 + (parseInt(parts[1] || '0', 10) || 0)
    }
    function toHHMM(min) {
      const h = Math.floor(min / 60)
      const m = min % 60
      return (h < 10 ? '0' + h : '' + h) + ':' + (m < 10 ? '0' + m : '' + m)
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
      return e.badRequestError('Data inválida (yyyy-mm-dd)')
    }
    try {
      const weekday = new Date(dateISO + 'T12:00:00Z').getUTCDay()
      // regras do dia (expediente + bloqueios DATE) — relation professional
      const regras = $app.findRecordsByFilter(
        'connect_schedule_config',
        "clinic = '" + clinic + "'" + (profId ? " && professional = '" + profId + "'" : ''),
        'weekday',
        50,
        0,
      )
      let janela = null
      let bloqueio = null
      for (let i = 0; i < regras.length; i++) {
        const r = regras[i]
        // bloqueio por intervalo de datas (block_start == block_end = dia inteiro)
        const bs = String(r.getString('block_start') || '').slice(0, 10)
        const be = String(r.getString('block_end') || '').slice(0, 10)
        if (bs && be && dateISO >= bs && dateISO <= be) {
          bloqueio = { all_day: true, reason: r.getString('block_reason') || 'Bloqueado' }
          continue
        }
        if (
          !janela &&
          r.getBool('active') &&
          r.getInt('weekday') === weekday &&
          r.getString('start_time')
        ) {
          janela = {
            start: r.getString('start_time'),
            end: r.getString('end_time'),
            lunch_start: r.getString('lunch_start'),
            lunch_end: r.getString('lunch_end'),
          }
        }
      }
      let agendamentos = []
      try {
        const filtro = filtroDia(dateISO)
        const rows = $app.findRecordsByFilter('appointments', filtro, 'start_time', 200, 0)
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i]
          let patientName = ''
          let patientPhone = ''
          let typeName = ''
          // expand no JSVM: r.expand('rel').rel
          try {
            const p = r.expand('patient').patient
            if (p) {
              patientName = p.getString('name')
              patientPhone = p.getString('phone')
            }
          } catch (_) {}
          try {
            const t = r.expand('connect_type').connect_type
            if (t) typeName = t.getString('label')
          } catch (_) {}
          let pending = false
          try {
            pending = r.getBool('pending_payment')
          } catch (_) {}
          agendamentos.push({
            id: r.id,
            patient: patientName,
            phone: patientPhone,
            start: r.getString('start_time'),
            end: r.getString('end_time'),
            status: r.getString('status'),
            entry_kind: r.getString('entry_kind'),
            entry_title: r.getString('entry_title'),
            origin: r.getString('origin') || 'manual',
            pending_payment: pending,
            type: typeName,
            professional: r.getString('professional'),
          })
        }
      } catch (err) {
        console.log('[connect/agenda] dia: ' + String(err && err.message ? err.message : err))
      }
      return e.json(200, {
        date: dateISO,
        weekday: weekday,
        janela: janela,
        bloqueio: bloqueio,
        agendamentos: agendamentos,
      })
    } catch (err) {
      return e.json(500, { error: String(err && err.message ? err.message : err) })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/connect/agenda/agendar',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('Autenticação necessária')
    const body = e.requestInfo().body || {}

    function toMin(hhmm) {
      const parts = String(hhmm || '').split(':')
      return (parseInt(parts[0] || '0', 10) || 0) * 60 + (parseInt(parts[1] || '0', 10) || 0)
    }
    function toHHMM(min) {
      const h = Math.floor(min / 60)
      const m = min % 60
      return (h < 10 ? '0' + h : '' + h) + ':' + (m < 10 ? '0' + m : '' + m)
    }
    function conflita(a, b) {
      return a.start < b.end && b.start < a.end
    }
    // actor_kind do enum real: clinica | paciente | sistema
    function registrarEventoStatus(appointmentId, from, to, reason, actorKind) {
      try {
        const col = $app.findCollectionByNameOrId('appointment_status_events')
        const rec = new Record(col)
        rec.set('appointment', appointmentId)
        rec.set('from_status', from || '')
        rec.set('to_status', to)
        rec.set('reason', reason || '')
        rec.set('actor_kind', actorKind || 'sistema')
        $app.save(rec)
      } catch (err) {
        console.log(
          '[connect/agenda] status_event: ' + String(err && err.message ? err.message : err),
        )
      }
    }

    const clinic = String(body.clinic || 'lfg')
    const dateISO = String(body.date || '')
    const hora = String(body.hora || '')
    const typeLabel = String(body.type || 'Avaliação')
    const patientId = String(body.patient || '')
    const patientName = String(body.patient_name || '')
    const sourceLead = String(body.source_lead || '')
    const origem = String(body.origin || 'geovanna') // geovanna | manual
    const professionalId = String(body.professional || 'qom9wb9ng97gkfm')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !/^\d{2}:\d{2}$/.test(hora)) {
      return e.badRequestError('Data (yyyy-mm-dd) e hora (HH:MM) são obrigatórias')
    }
    if (!patientId && !patientName) {
      return e.badRequestError('Paciente é obrigatório')
    }

    // Simulação (Simulador Connect): valida sem gravar
    if (body.simulacao === true || String(body.simulacao || '') === 'true') {
      return e.json(200, {
        ok: true,
        simulacao: true,
        date: dateISO,
        start: hora,
        status: 'agendado',
        origin: origem,
      })
    }

    try {
      // tipo — FILTRO POR LABEL (campo real; require_advance é a política de reserva)
      let tipo = null
      try {
        tipo = $app.findFirstRecordByFilter(
          'connect_appointment_types',
          "clinic = '" + clinic + "' && label ~ '" + typeLabel.replace(/'/g, "\\'") + "'",
        )
      } catch (_) {}
      const duracao = tipo ? tipo.getInt('duration_minutes') || 60 : 60
      if (tipo && !tipo.getBool('active')) {
        return e.json(400, { error: 'tipo_inativo', message: 'Tipo de atendimento inativo' })
      }
      if (tipo && !tipo.getBool('auto_schedule')) {
        return e.json(400, {
          error: 'tipo_sem_auto_schedule',
          message: 'Este tipo não é agendado automaticamente — encaminhe à equipe',
        })
      }

      // config do dia: expediide (active) por weekday + bloqueios por intervalo de datas
      const weekday = new Date(dateISO + 'T12:00:00Z').getUTCDay()
      const regras = $app.findRecordsByFilter(
        'connect_schedule_config',
        "clinic = '" + clinic + "' && professional = '" + professionalId + "'",
        'weekday',
        50,
        0,
      )
      let cfg = null
      let bloqueioReason = ''
      for (let i = 0; i < regras.length; i++) {
        const r = regras[i]
        const bs = String(r.getString('block_start') || '').slice(0, 10)
        const be = String(r.getString('block_end') || '').slice(0, 10)
        if (bs && be && dateISO >= bs && dateISO <= be) {
          bloqueioReason = r.getString('block_reason') || 'Dia bloqueado'
          continue
        }
        if (
          !cfg &&
          r.getBool('active') &&
          r.getInt('weekday') === weekday &&
          r.getString('start_time')
        ) {
          cfg = r
        }
      }
      if (bloqueioReason) {
        return e.json(400, { error: 'bloqueado', message: bloqueioReason })
      }
      if (!cfg) {
        return e.json(400, { error: 'fora_do_expediente', message: 'Sem expediente neste dia' })
      }

      // duração → end
      const iniMin = toMin(hora)
      const fimMin = iniMin + duracao

      // REVALIDAÇÃO IMEDIATA: conflito por PROFISSIONAL com duração integral
      const filtroOcup =
        filtroDia(dateISO) +
        ' && professional = "' +
        professionalId +
        '" && ' +
        "status != 'desmarcado_clinica' && status != 'desmarcado_paciente'"
      const ocup = $app.findRecordsByFilter('appointments', filtroOcup, 'start_time', 200, 0)
      for (let i = 0; i < ocup.length; i++) {
        const o = {
          start: toMin(ocup[i].getString('start_time')),
          end: toMin(ocup[i].getString('end_time')),
        }
        if (conflita({ start: iniMin, end: fimMin }, o)) {
          return e.json(409, {
            error: 'horario_ocupado',
            message: 'Este horário acabou de ser ocupado — consulte as opções novamente',
          })
        }
      }

      // expediente + almoço
      const jStart = toMin(cfg.getString('start_time'))
      const jEnd = toMin(cfg.getString('end_time'))
      if (iniMin < jStart || fimMin > jEnd) {
        return e.json(400, { error: 'fora_do_expediente', message: 'Horário fora do expediente' })
      }
      const lStart = cfg.getString('lunch_start') ? toMin(cfg.getString('lunch_start')) : -1
      const lEnd = cfg.getString('lunch_end') ? toMin(cfg.getString('lunch_end')) : -1
      if (lStart >= 0 && iniMin < lEnd && lStart < fimMin) {
        return e.json(400, { error: 'horario_almoco', message: 'Horário conflita com o almoço' })
      }

      // duplicidade: mesmo contato (paciente) com compromisso ATIVO no mesmo dia
      if (patientId) {
        for (let i = 0; i < ocup.length; i++) {
          try {
            const p = ocup[i].expand('patient').patient
            if (p && p.id === patientId) {
              return e.json(409, {
                error: 'duplicado',
                message:
                  'Este contato já tem agendamento para o dia ' + dateISO + ' — ofereça REMARCAR',
                appointment_id: ocup[i].id,
              })
            }
          } catch (_) {}
        }
      }

      // política do tipo → reserva pendente (require_advance é o campo REAL do tipo)
      const pending = tipo ? tipo.getBool('require_advance') : false

      const col = $app.findCollectionByNameOrId('appointments')
      const rec = new Record(col)
      rec.set('date', dateISO)
      rec.set('start_time', toHHMM(iniMin))
      rec.set('end_time', toHHMM(fimMin))
      rec.set('status', 'agendado')
      rec.set('entry_kind', 'consulta')
      rec.set('entry_title', tipo ? tipo.getString('label') : typeLabel)
      rec.set('origin', origem)
      rec.set('professional', professionalId)
      if (tipo) rec.set('connect_type', tipo.id)
      rec.set('pending_payment', pending)
      if (patientId) rec.set('patient', patientId)
      if (sourceLead) rec.set('source_lead', sourceLead)
      $app.save(rec)
      registrarEventoStatus(
        rec.id,
        '',
        'agendado',
        'Criado pela Geovanna/agenda Connect',
        origem === 'geovanna' ? 'sistema' : 'clinica',
      )

      return e.json(200, {
        id: rec.id,
        date: dateISO,
        start: rec.getString('start_time'),
        end: rec.getString('end_time'),
        status: 'agendado',
        pending_payment: pending,
        origin: origem,
      })
    } catch (err) {
      console.log(
        '[connect/agenda] agendar erro: ' + String(err && err.message ? err.message : err),
      )
      return e.json(500, { error: String(err && err.message ? err.message : err) })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/connect/agenda/remarcar',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('Autenticação necessária')
    const body = e.requestInfo().body || {}

    function toMin(hhmm) {
      const parts = String(hhmm || '').split(':')
      return (parseInt(parts[0] || '0', 10) || 0) * 60 + (parseInt(parts[1] || '0', 10) || 0)
    }
    function toHHMM(min) {
      const h = Math.floor(min / 60)
      const m = min % 60
      return (h < 10 ? '0' + h : '' + h) + ':' + (m < 10 ? '0' + m : '' + m)
    }
    function conflita(a, b) {
      return a.start < b.end && b.start < a.end
    }
    function registrarEventoStatus(appointmentId, from, to, reason, actorKind) {
      try {
        const col = $app.findCollectionByNameOrId('appointment_status_events')
        const rec = new Record(col)
        rec.set('appointment', appointmentId)
        rec.set('from_status', from || '')
        rec.set('to_status', to)
        rec.set('reason', reason || '')
        rec.set('actor_kind', actorKind || 'sistema')
        $app.save(rec)
      } catch (err) {
        console.log(
          '[connect/agenda] status_event: ' + String(err && err.message ? err.message : err),
        )
      }
    }

    const apptId = String(body.appointment || '')
    const dateISO = String(body.date || '')
    const hora = String(body.hora || '')
    const clinic = String(body.clinic || 'lfg')
    const origem = String(body.origin || 'geovanna')
    if (!apptId) return e.badRequestError('appointment é obrigatório')

    if (body.simulacao === true || String(body.simulacao || '') === 'true') {
      return e.json(200, { ok: true, simulacao: true, id: apptId, date: dateISO, start: hora })
    }

    try {
      const rec = $app.findRecordById('appointments', apptId)
      const statusAtual = rec.getString('status')
      if (statusAtual === 'desmarcado_clinica' || statusAtual === 'desmarcado_paciente') {
        return e.json(400, { error: 'cancelado', message: 'Este agendamento já foi cancelado' })
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !/^\d{2}:\d{2}$/.test(hora)) {
        return e.badRequestError('Nova data e hora são obrigatórias')
      }
      let duracao = toMin(rec.getString('end_time')) - toMin(rec.getString('start_time'))
      if (duracao <= 0) duracao = 60
      // duração do tipo de atendimento (relation connect_type)
      try {
        const t = rec.expand('connect_type').connect_type
        if (t) duracao = t.getInt('duration_minutes') || duracao
      } catch (_) {}

      const profId = rec.getString('professional')
      const weekday = new Date(dateISO + 'T12:00:00Z').getUTCDay()
      const regras = $app.findRecordsByFilter(
        'connect_schedule_config',
        "clinic = '" + clinic + "'" + (profId ? " && professional = '" + profId + "'" : ''),
        'weekday',
        50,
        0,
      )
      let cfg = null
      let bloqueioReason = ''
      for (let i = 0; i < regras.length; i++) {
        const r = regras[i]
        const bs = String(r.getString('block_start') || '').slice(0, 10)
        const be = String(r.getString('block_end') || '').slice(0, 10)
        if (bs && be && dateISO >= bs && dateISO <= be) {
          bloqueioReason = r.getString('block_reason') || 'Dia bloqueado'
          continue
        }
        if (
          !cfg &&
          r.getBool('active') &&
          r.getInt('weekday') === weekday &&
          r.getString('start_time')
        ) {
          cfg = r
        }
      }
      if (bloqueioReason) {
        return e.json(400, { error: 'bloqueado', message: bloqueioReason })
      }
      if (!cfg) {
        return e.json(400, { error: 'fora_do_expediente', message: 'Sem expediente neste dia' })
      }

      const iniMin = toMin(hora)
      const fimMin = iniMin + duracao

      // REVALIDAÇÃO imediata por PROFISSIONAL (excluindo o próprio agendamento)
      const filtroOcup =
        filtroDia(dateISO) +
        ' && id != "' +
        apptId +
        '" && ' +
        (profId ? 'professional = "' + profId + '" && ' : '') +
        "status != 'desmarcado_clinica' && status != 'desmarcado_paciente'"
      const ocup = $app.findRecordsByFilter('appointments', filtroOcup, 'start_time', 200, 0)
      for (let i = 0; i < ocup.length; i++) {
        const o = {
          start: toMin(ocup[i].getString('start_time')),
          end: toMin(ocup[i].getString('end_time')),
        }
        if (conflita({ start: iniMin, end: fimMin }, o)) {
          return e.json(409, {
            error: 'horario_ocupado',
            message: 'Este horário acabou de ser ocupado — consulte as opções novamente',
          })
        }
      }

      const jStart = toMin(cfg.getString('start_time'))
      const jEnd = toMin(cfg.getString('end_time'))
      if (iniMin < jStart || fimMin > jEnd) {
        return e.json(400, { error: 'fora_do_expediente', message: 'Horário fora do expediente' })
      }
      const lStart = cfg.getString('lunch_start') ? toMin(cfg.getString('lunch_start')) : -1
      const lEnd = cfg.getString('lunch_end') ? toMin(cfg.getString('lunch_end')) : -1
      if (lStart >= 0 && iniMin < lEnd && lStart < fimMin) {
        return e.json(400, { error: 'horario_almoco', message: 'Horário conflita com o almoço' })
      }

      // histórico (rescheduled_from é RELATION → appointments; a data vai no json)
      const history = []
      try {
        const raw = rec.getString('reschedule_history')
        if (raw) {
          const arr = JSON.parse(raw)
          if (Array.isArray(arr)) history.push.apply(history, arr)
        }
      } catch (_) {}
      history.push({
        from_date: rec.getString('date'),
        from_start: rec.getString('start_time'),
        to_date: dateISO,
        to_start: toHHMM(iniMin),
        at: new Date().toISOString(),
        by: 'connect',
      })

      const fromStatus = statusAtual
      rec.set('reschedule_history', JSON.stringify(history))
      rec.set('date', dateISO)
      rec.set('start_time', toHHMM(iniMin))
      rec.set('end_time', toHHMM(fimMin))
      // o mesmo registro continua na agenda, agora no novo horário: volta a AGENDADO
      rec.set('status', 'agendado')
      rec.set('status_changed_by', 'connect')
      rec.set('status_changed_at', new Date().toISOString())
      $app.save(rec)
      registrarEventoStatus(
        rec.id,
        fromStatus,
        'agendado',
        String(body.reason || 'Remarcado pela Geovanna/agenda Connect') +
          ' (de ' +
          history[history.length - 1].from_date +
          ' ' +
          history[history.length - 1].from_start +
          ')',
        origem === 'geovanna' ? 'sistema' : 'clinica',
      )

      return e.json(200, {
        id: rec.id,
        date: dateISO,
        start: rec.getString('start_time'),
        end: rec.getString('end_time'),
        status: 'agendado',
      })
    } catch (err) {
      console.log(
        '[connect/agenda] remarcar erro: ' + String(err && err.message ? err.message : err),
      )
      return e.json(500, { error: String(err && err.message ? err.message : err) })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/connect/agenda/cancelar',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('Autenticação necessária')
    const body = e.requestInfo().body || {}

    function registrarEventoStatus(appointmentId, from, to, reason, actorKind) {
      try {
        const col = $app.findCollectionByNameOrId('appointment_status_events')
        const rec = new Record(col)
        rec.set('appointment', appointmentId)
        rec.set('from_status', from || '')
        rec.set('to_status', to)
        rec.set('reason', reason || '')
        rec.set('actor_kind', actorKind || 'sistema')
        $app.save(rec)
      } catch (err) {
        console.log(
          '[connect/agenda] status_event: ' + String(err && err.message ? err.message : err),
        )
      }
    }

    const apptId = String(body.appointment || '')
    if (!apptId) return e.badRequestError('appointment é obrigatório')
    const origem = String(body.origin || 'geovanna')
    const motivo = String(body.reason || '')

    if (body.simulacao === true || String(body.simulacao || '') === 'true') {
      return e.json(200, { ok: true, simulacao: true, id: apptId, status: 'desmarcado_paciente' })
    }

    try {
      const rec = $app.findRecordById('appointments', apptId)
      const fromStatus = rec.getString('status')
      if (fromStatus === 'desmarcado_clinica' || fromStatus === 'desmarcado_paciente') {
        return e.json(400, { error: 'ja_cancelado', message: 'Este agendamento já foi cancelado' })
      }
      const toStatus = origem === 'manual' ? 'desmarcado_clinica' : 'desmarcado_paciente'
      rec.set('status', toStatus)
      rec.set('canceled_by', origem === 'manual' ? 'equipe' : 'paciente')
      rec.set('canceled_reason', motivo || 'Cancelado via Connect')
      rec.set('status_changed_by', 'connect')
      rec.set('status_changed_at', new Date().toISOString())
      $app.save(rec)
      registrarEventoStatus(
        rec.id,
        fromStatus,
        toStatus,
        rec.getString('canceled_reason'),
        origem === 'geovanna' ? 'sistema' : 'clinica',
      )
      return e.json(200, { id: rec.id, status: toStatus })
    } catch (err) {
      return e.json(500, { error: String(err && err.message ? err.message : err) })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/connect/agenda/bloquear',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('Autenticação necessária')
    const body = e.requestInfo().body || {}

    const dateISO = String(body.date || '')
    const allDay = body.all_day === true || String(body.all_day || '') === 'true'
    const horaInicio = String(body.hora_inicio || '')
    const horaFim = String(body.hora_fim || '')
    const reason = String(body.reason || 'Bloqueio')
    const origem = String(body.origin || 'manual')
    const professionalId = String(body.professional || 'qom9wb9ng97gkfm')
    const clinic = String(body.clinic || 'lfg')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
      return e.badRequestError('Data (yyyy-mm-dd) é obrigatória')
    }
    if (!allDay && (!/^\d{2}:\d{2}$/.test(horaInicio) || !/^\d{2}:\d{2}$/.test(horaFim))) {
      return e.badRequestError('Bloqueio parcial exige hora_inicio e hora_fim (HH:MM)')
    }

    if (body.simulacao === true || String(body.simulacao || '') === 'true') {
      return e.json(200, {
        ok: true,
        simulacao: true,
        date: dateISO,
        all_day: allDay,
        start: horaInicio,
        end: horaFim,
        reason: reason,
      })
    }

    try {
      if (allDay) {
        // Dia inteiro: linha de EXCEÇÃO em connect_schedule_config (active=false;
        // block_start == block_end == data). Bloqueios vivem aqui — NÃO existe
        // coleção connect_schedule_blocks.
        const existentes = $app.findRecordsByFilter(
          'connect_schedule_config',
          "clinic = '" + clinic + "'",
          'created',
          1,
          0,
        )
        const unidade = existentes.length ? existentes[0].getString('unit') : 'Tutti Belli'
        const tz = existentes.length ? existentes[0].getString('timezone') : 'America/Sao_Paulo'
        const weekday = new Date(dateISO + 'T12:00:00Z').getUTCDay()
        const col = $app.findCollectionByNameOrId('connect_schedule_config')
        const rec = new Record(col)
        rec.set('clinic', clinic)
        rec.set('unit', unidade)
        rec.set('professional', professionalId)
        rec.set('weekday', weekday)
        rec.set('active', false)
        rec.set('block_start', dateISO)
        rec.set('block_end', dateISO)
        rec.set('block_reason', reason)
        rec.set('timezone', tz)
        $app.save(rec)
        return e.json(200, { id: rec.id, date: dateISO, all_day: true, reason: reason })
      }

      // Parcial: compromisso interno (entry_kind='compromisso') na agenda central —
      // ocupa o horário do profissional como qualquer outro compromisso.
      const col = $app.findCollectionByNameOrId('appointments')
      const rec = new Record(col)
      rec.set('date', dateISO)
      rec.set('start_time', horaInicio)
      rec.set('end_time', horaFim)
      rec.set('status', 'agendado')
      rec.set('entry_kind', 'compromisso')
      rec.set('entry_title', reason)
      rec.set('origin', origem)
      rec.set('professional', professionalId)
      rec.set('pending_payment', false)
      $app.save(rec)
      return e.json(200, {
        id: rec.id,
        date: dateISO,
        all_day: false,
        start: horaInicio,
        end: horaFim,
        reason: reason,
      })
    } catch (err) {
      console.log(
        '[connect/agenda] bloquear erro: ' + String(err && err.message ? err.message : err),
      )
      return e.json(500, { error: String(err && err.message ? err.message : err) })
    }
  },
  $apis.requireAuth(),
)
