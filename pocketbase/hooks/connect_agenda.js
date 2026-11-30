/**
 * LFG CONNECT FASE 2 — Agenda do SISTEMA (coleção appointments).
 *
 * ROTAS (todas autenticadas; clinic sempre do body, nunca do cliente):
 *  GET  /backend/v1/connect/agenda/livres            — opções por dia (até 3 por dia)
 *  POST /backend/v1/connect/agenda/agendar           — cria agendamento (origin=geovanna|manual)
 *  POST /backend/v1/connect/agenda/remarcar          — remarca (rescheduled_from + history)
 *  POST /backend/v1/connect/agenda/cancelar          — cancela (desmarcado_paciente|desmarcado_clinica)
 *  GET  /backend/v1/connect/agenda/dia               — agenda de um dia (ocupantes + livres)
 *
 * REGRAS DURAS:
 *  - SOMENTE os 9 status do enum da 0018: agendado, confirmado, chegou,
 *    em_atendimento, concluido, faltou, desmarcado_clinica, desmarcado_paciente, remarcou.
 *  - Reserva pendente = status agendado + pending_payment=true (política do tipo).
 *  - Mudanças de status vão para appointment_status_events (from/to/reason/actor_kind).
 *  - Telefone SEMPRE do expand de patient (appointments NÃO tem phone).
 *  - Bloqueios vivem em connect_schedule_config (block_start/block_end/block_reason) —
 *    NÃO existe connect_schedule_blocks.
 *  - NUNCA cria paciente. Vínculo só via source_lead (relation opcional).
 *  - Proteção de duplo agendamento: contato com compromisso ATIVO no mesmo dia → recusa.
 *  - Revalida disponibilidade imediatamente antes de confirmar (agendar/remarcar).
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
    const typeCode = String(q.type || 'avaliacao')
    const dias = Math.min(Math.max(parseInt(q.dias || '14', 10) || 14, 1), 45)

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
      return d.getUTCDay() // 0=dom, 2=ter, 4=qui, 5=sex
    }
    function carregarCfg(cl) {
      const rows = $app.findRecordsByFilter(
        'connect_schedule_config',
        "clinic = '" + cl + "'",
        'weekday',
        50,
        0,
      )
      const cfg = []
      for (let i = 0; i < rows.length; i++) {
        cfg.push({
          weekday: rows[i].getInt('weekday'),
          active: rows[i].getBool('active'),
          start: rows[i].getString('start_time'),
          end: rows[i].getString('end_time'),
          lunch_start: rows[i].getString('lunch_start'),
          lunch_end: rows[i].getString('lunch_end'),
          block_start: rows[i].getString('block_start'),
          block_end: rows[i].getString('block_end'),
          block_reason: rows[i].getString('block_reason'),
        })
      }
      return cfg
    }
    function janelasDoDia(cfgList, weekday, dateISO) {
      const janelas = []
      for (let i = 0; i < cfgList.length; i++) {
        const c = cfgList[i]
        if (c.weekday !== weekday || !c.active) continue
        // Exceção/bloco de dia inteiro (block_start==block_end com data) ou férias:
        // block_start/block_end guardam HH:MM; quando block_reason contém "dia" e
        // block_start vazio, o dia está bloqueado inteiro.
        if (!c.start || !c.end) continue
        janelas.push(c)
      }
      return janelas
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
        const bStart = c.block_start ? toMin(c.block_start) : -1
        const bEnd = c.block_end ? toMin(c.block_end) : -1
        let cursor = jStart
        function corta(a, b) {
          if (a >= b) return
          if (lStart >= 0 && b > lStart && a < lEnd) {
            corta(a, lStart)
            corta(lEnd, b)
            return
          }
          if (bStart >= 0 && b > bStart && a < bEnd) {
            corta(a, bStart)
            corta(bEnd, b)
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
    function ocupantesDoDia(cl, dateISO) {
      const filtro =
        'clinic = "' +
        cl +
        '" && starts_with(date, "' +
        dateISO +
        '") && ' +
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
      const cfgList = carregarCfg(clinic)
      // tipo (duração + política)
      let tipo = null
      try {
        tipo = $app.findFirstRecordByFilter(
          'connect_appointment_types',
          "clinic = '" + clinic + "' && code = '" + typeCode + "'",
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
        const janelas = janelasDoDia(cfgList, weekday, dateISO)
        if (!janelas.length) continue
        const ocupados = ocupantesDoDia(clinic, dateISO)
        const livres = minutosLivres(janelas, ocupados, duracao, slotStep)
        if (!livres.length) continue
        porDia.push({ date: dateISO, weekday: weekday, livres: livres.slice(0, 3) })
      }
      return e.json(200, { type: typeCode, duration_minutes: duracao, dias: porDia })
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
      let cfg = null
      try {
        cfg = $app.findFirstRecordByFilter(
          'connect_schedule_config',
          "clinic = '" + clinic + "' && weekday = " + weekday,
        )
      } catch (_) {}
      let bloqueio = null
      if (cfg && cfg.getBool('blocked')) {
        bloqueio = { reason: cfg.getString('block_reason') || 'Bloqueado' }
      } else if (cfg && cfg.getString('block_start')) {
        bloqueio = {
          start: cfg.getString('block_start'),
          end: cfg.getString('block_end'),
          reason: cfg.getString('block_reason') || 'Bloqueio',
        }
      }
      let agendamentos = []
      try {
        const filtro = 'clinic = "' + clinic + '" && starts_with(date, "' + dateISO + '")'
        const rows = $app.findRecordsByFilter('appointments', filtro, 'start_time', 200, 0)
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i]
          let patientName = ''
          let patientPhone = ''
          try {
            const p = r.expand().patient
            if (p) {
              patientName = p.getString('name')
              patientPhone = p.getString('phone')
            }
          } catch (_) {}
          agendamentos.push({
            id: r.id,
            patient: patientName,
            phone: patientPhone,
            start: r.getString('start_time'),
            end: r.getString('end_time'),
            status: r.getString('status'),
            origin: r.getString('origin') || 'manual',
            pending_payment: r.getBool('pending_payment'),
            type: r.getString('connect_type') || '',
            title: r.getString('title'),
          })
        }
      } catch (err) {
        console.log('[connect/agenda] dia: ' + String(err && err.message ? err.message : err))
      }
      return e.json(200, {
        date: dateISO,
        weekday: weekday,
        janela:
          cfg && cfg.getBool('active')
            ? {
                start: cfg.getString('start_time'),
                end: cfg.getString('end_time'),
                lunch_start: cfg.getString('lunch_start'),
                lunch_end: cfg.getString('lunch_end'),
              }
            : null,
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
    function isoDateInTZ(date) {
      const d = new Date(date.getTime() - 3 * 3600 * 1000)
      return d.toISOString().slice(0, 10)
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

    const clinic = String(body.clinic || 'lfg')
    const dateISO = String(body.date || '')
    const hora = String(body.hora || '')
    const typeCode = String(body.type || 'avaliacao')
    const patientId = String(body.patient || '')
    const patientName = String(body.patient_name || '')
    const sourceLead = String(body.source_lead || '')
    const origem = String(body.origin || 'geovanna') // geovanna | manual
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !/^\d{2}:\d{2}$/.test(hora)) {
      return e.badRequestError('Data (yyyy-mm-dd) e hora (HH:MM) são obrigatórias')
    }
    if (!patientId && !patientName) {
      return e.badRequestError('Paciente é obrigatório')
    }

    try {
      // tipo
      let tipo = null
      try {
        tipo = $app.findFirstRecordByFilter(
          'connect_appointment_types',
          "clinic = '" + clinic + "' && code = '" + typeCode + "'",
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

      // config do dia (expediente + bloqueios)
      const weekday = new Date(dateISO + 'T12:00:00Z').getUTCDay()
      let cfg = null
      try {
        cfg = $app.findFirstRecordByFilter(
          'connect_schedule_config',
          "clinic = '" + clinic + "' && weekday = " + weekday,
        )
      } catch (_) {}
      if (!cfg || !cfg.getBool('active')) {
        return e.json(400, { error: 'fora_do_expediente', message: 'Sem expediente neste dia' })
      }
      const bStart = cfg.getString('block_start')
      const bEnd = cfg.getString('block_end')
      if (bStart && bEnd) {
        const hm = toMin(hora)
        if (hm >= toMin(bStart) && hm < toMin(bEnd)) {
          return e.json(400, {
            error: 'bloqueado',
            message: cfg.getString('block_reason') || 'Horário bloqueado',
          })
        }
      }

      // duração → end
      const iniMin = toMin(hora)
      const fimMin = iniMin + duracao

      // REVALIDAÇÃO IMEDIATA: conflito com agendamentos existentes ativos
      const filtroOcup =
        'clinic = "' +
        clinic +
        '" && starts_with(date, "' +
        dateISO +
        '") && ' +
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
            const p = ocup[i].expand().patient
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

      // política do tipo → reserva pendente?
      const pending = tipo ? tipo.getBool('pending_payment') : false

      const col = $app.findCollectionByNameOrId('appointments')
      const rec = new Record(col)
      rec.set('clinic', clinic)
      rec.set('date', dateISO)
      rec.set('start_time', toHHMM(iniMin))
      rec.set('end_time', toHHMM(fimMin))
      rec.set('status', 'agendado')
      rec.set('origin', origem)
      rec.set('connect_type', typeCode)
      rec.set('pending_payment', pending)
      if (patientId) rec.set('patient', patientId)
      if (patientName && !patientId) rec.set('title', 'Connect — ' + patientName)
      if (sourceLead) rec.set('source_lead', sourceLead)
      if (tipo) rec.set('title', rec.getString('title') || tipo.getString('name'))
      $app.save(rec)
      registrarEventoStatus(
        rec.id,
        '',
        'agendado',
        'Criado pela Geovanna/agenda Connect',
        origem === 'geovanna' ? 'ia' : 'equipe',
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
    if (!apptId) return e.badRequestError('appointment é obrigatório')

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
      const typeCode = rec.getString('connect_type')
      if (typeCode) {
        try {
          const tipo = $app.findFirstRecordByFilter(
            'connect_appointment_types',
            "clinic = '" + clinic + "' && code = '" + typeCode + "'",
          )
          if (tipo) duracao = tipo.getInt('duration_minutes') || duracao
        } catch (_) {}
      }

      const weekday = new Date(dateISO + 'T12:00:00Z').getUTCDay()
      let cfg = null
      try {
        cfg = $app.findFirstRecordByFilter(
          'connect_schedule_config',
          "clinic = '" + clinic + "' && weekday = " + weekday,
        )
      } catch (_) {}
      if (!cfg || !cfg.getBool('active')) {
        return e.json(400, { error: 'fora_do_expediente', message: 'Sem expediente neste dia' })
      }
      const bStart = cfg.getString('block_start')
      const bEnd = cfg.getString('block_end')
      if (bStart && bEnd) {
        const hm = toMin(hora)
        if (hm >= toMin(bStart) && hm < toMin(bEnd)) {
          return e.json(400, {
            error: 'bloqueado',
            message: cfg.getString('block_reason') || 'Horário bloqueado',
          })
        }
      }

      const iniMin = toMin(hora)
      const fimMin = iniMin + duracao

      // REVALIDAÇÃO imediata (excluindo o próprio agendamento)
      const filtroOcup =
        'clinic = "' +
        clinic +
        '" && starts_with(date, "' +
        dateISO +
        '") && id != "' +
        apptId +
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

      // histórico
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
      rec.set('rescheduled_from', rec.getString('date'))
      rec.set('reschedule_history', JSON.stringify(history))
      rec.set('date', dateISO)
      rec.set('start_time', toHHMM(iniMin))
      rec.set('end_time', toHHMM(fimMin))
      rec.set('status', 'remarcou')
      rec.set('status_changed_by', 'connect')
      rec.set('status_changed_at', new Date().toISOString())
      $app.save(rec)
      registrarEventoStatus(
        rec.id,
        fromStatus,
        'remarcou',
        String(body.reason || 'Remarcado pela Geovanna/agenda Connect'),
        'ia',
      )

      return e.json(200, {
        id: rec.id,
        date: dateISO,
        start: rec.getString('start_time'),
        end: rec.getString('end_time'),
        status: 'remarcou',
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
      rec.set('pending_payment', false)
      $app.save(rec)
      registrarEventoStatus(
        rec.id,
        fromStatus,
        toStatus,
        rec.getString('canceled_reason'),
        origem === 'geovanna' ? 'ia' : 'equipe',
      )
      return e.json(200, { id: rec.id, status: toStatus })
    } catch (err) {
      return e.json(500, { error: String(err && err.message ? err.message : err) })
    }
  },
  $apis.requireAuth(),
)
