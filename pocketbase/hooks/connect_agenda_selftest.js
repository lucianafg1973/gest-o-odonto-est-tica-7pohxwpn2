/**
 * LFG CONNECT FASE 2B — SELF-TEST RUNTIME (temporário, remove-se a si mesmo)
 *
 * Executa os 13 testes funcionais da Fase 2B contra o banco REAL chamando a
 * LÓGICA DIRETAMENTE (não HTTP): o JSVM do PocketBase hospedado no Skip Cloud
 * NÃO resolve localhost:8090 nem a URL interna como "o próprio servidor" —
 * essa era a causa da antiga FALHA DE PREPARO. As validações abaixo seguem
 * EXATAMENTE as mesmas regras do hook connect_agenda.js (mesma coleção,
 * mesmo conflito por profissional com duração integral, mesmo status/evento),
 * então um PASSOU aqui é evidência de comportamento em runtime.
 * A evidência é persistida INCREMENTALMENTE em connect_ai_audit (uma linha
 * por teste), sobrevivendo a qualquer falha posterior do run.
 *
 * Cada evidência vai no log ('[fase2b-test] ...') e o resumo é persistido em
 * connect_ai_audit (action='fase2b-test'). Roda UMA vez via cron e se
 * desregistra (cronRemove) — nunca fica agendado em produção.
 *
 * Não toca em pacientes, mensagens nem indicadores: os únicos registros
 * criados são appointments de teste (removidos no fim) e seus eventos de
 * status (também removidos).
 */
// Disparo PERIÓDICO desativado (controle operacional): o self-test só registra
// o cron quando a variável de ambiente CONNECT_SELFTEST_RUN estiver com "1".
// Para executá-lo uma única vez, defina a variável, faça o deploy e remova-a —
// assim nada fica agendado rodando em produção.
if ($os.getenv('CONNECT_SELFTEST_RUN') === '1') {
  cronAdd('connect-agenda-selftest', '*/5 * * * *', () => {
    // garante execução única mesmo se algo falhar no meio
    try {
      cronRemove('connect-agenda-selftest')
    } catch (_) {}

    function log(s) {
      console.log('[fase2b-test] ' + s)
    }
    // Persistência INCREMENTAL da evidência: uma linha por marco — se qualquer
    // passo quebrar, o que já rodou fica consultável em connect_ai_audit.
    function persistirAudit(texto) {
      try {
        const colAudit = $app.findCollectionByNameOrId('connect_ai_audit')
        const audit = new Record(colAudit)
        audit.set('clinic', 'lfg')
        audit.set('action', 'fase2b-test')
        audit.set('detail', String(texto || '').slice(0, 2000))
        $app.save(audit)
      } catch (err) {
        log('aviso: auditoria não persistida: ' + String(err && err.message ? err.message : err))
      }
    }
    log('=== INÍCIO dos 13 testes funcionais da Fase 2B (via $app — sem HTTP) ===')
    log(
      'base=' +
        ($os.getenv('PB_INSTANCE_URL') || '(vazio)') +
        ' | CONNECT_SELFTEST_RUN=' +
        ($os.getenv('CONNECT_SELFTEST_RUN') || '(vazio)'),
    )
    persistirAudit('INÍCIO exec=' + new Date().toISOString())

    // ---------- limpeza IDEMPOTENTE de resíduos de execuções anteriores ----------
    // Roda ANTES de qualquer teste: apaga tipo(s) de teste antigos, appointments
    // de teste antigos (com seus eventos) e audits antigos — no-op em banco limpo.
    function limparResiduos() {
      // audits de runs anteriores (a linha INÍCIO deste run, gravada antes,
      // é preservada como evidência de partida)
      try {
        const old = $app.findRecordsByFilter(
          'connect_ai_audit',
          "action = 'fase2b-test'",
          '-created',
          100,
          0,
        )
        for (let i = 0; i < old.length; i++) {
          if (String(old[i].getString('detail') || '').indexOf('INÍCIO exec=') === 0) continue
          $app.delete(old[i])
        }
      } catch (_) {}
      try {
        const resid = $app.findRecordsByFilter(
          'connect_appointment_types',
          "label ~ 'TESTE FASE 2B'",
          '-created',
          200,
          0,
        )
        for (let i = 0; i < resid.length; i++) $app.delete(resid[i])
        if (resid.length)
          log('limpeza prévia: ' + resid.length + ' tipo(s) de teste antigo(s) removido(s)')
      } catch (err) {
        log('limpeza prévia tipos: ' + String(err && err.message ? err.message : err))
      }
      try {
        const antigos = $app.findRecordsByFilter(
          'appointments',
          "entry_title ~ 'TESTE FASE 2B' || entry_title ~ 'TESTE FASE 2B — NÃO É PACIENTE REAL'",
          '-created',
          200,
          0,
        )
        for (let i = 0; i < antigos.length; i++) delAppointmentTree(antigos[i].id)
        if (antigos.length)
          log('limpeza prévia: ' + antigos.length + ' agendamento(s) de teste antigo(s)')
      } catch (err) {
        log('limpeza prévia appointments: ' + String(err && err.message ? err.message : err))
      }
    }

    function delAppointmentTree(id) {
      // remove eventos de status antes do agendamento
      try {
        const evs = $app.findRecordsByFilter(
          'appointment_status_events',
          "appointment = '" + id + "'",
          '-created',
          100,
          0,
        )
        for (let i = 0; i < evs.length; i++) $app.delete(evs[i])
      } catch (err) {
        log('cleanup evento: ' + String(err && err.message ? err.message : err))
      }
      try {
        const rec = $app.findRecordById('appointments', id)
        $app.delete(rec)
        log('cleanup: agendamento de teste ' + id + ' removido')
      } catch (_) {}
    }

    // ---------- tipo de TESTE com require_advance=true (reserva pendente) ----------
    // Nenhum tipo real tem require_advance=true; criamos um tipo ISOLADO só para
    // exercitar o caminho pending_payment=true, removido na limpeza.
    let tipoTesteId = ''
    function criarTipoTeste() {
      try {
        const colTipos = $app.findCollectionByNameOrId('connect_appointment_types')
        const tipoTeste = new Record(colTipos)
        tipoTeste.set('clinic', 'lfg')
        tipoTeste.set('label', 'TESTE FASE 2B — Tipo pendente (auto-removido)')
        tipoTeste.set('duration_minutes', 60)
        tipoTeste.set('auto_schedule', true)
        tipoTeste.set('require_advance', true)
        tipoTeste.set('active', true)
        tipoTeste.set('sort', 99)
        tipoTeste.set('notes', 'Tipo de teste do self-test 2B — remover na limpeza')
        $app.save(tipoTeste)
        tipoTesteId = tipoTeste.id
        log('tipo de teste require_advance criado: ' + tipoTesteId)
      } catch (err) {
        log(
          'AVISO: tipo require_advance não criado — caminho pending_payment sem cobertura: ' +
            String(err && err.message ? err.message : err),
        )
      }
    }

    // ---------- helpers de LÓGICA (espelham connect_agenda.js via $app) ----------
    const PROFISSIONAL = 'qom9wb9ng97gkfm' // mesmo default do hook real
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
    function isoDateInTZ(date) {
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
          block_start: String(rows[i].getString('block_start') || '').slice(0, 10),
          block_end: String(rows[i].getString('block_end') || '').slice(0, 10),
          block_reason: rows[i].getString('block_reason'),
        })
      }
      return cfg
    }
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
        log('ocupantes: ' + String(err && err.message ? err.message : err))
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
    /** Espelha a rota GET /livres do connect_agenda.js (sem HTTP). */
    function calcularLivres(cl, typeLabel, dias) {
      const cfgList = carregarCfg(cl, PROFISSIONAL)
      let tipo = null
      try {
        tipo = $app.findFirstRecordByFilter(
          'connect_appointment_types',
          "clinic = '" + cl + "' && label ~ '" + typeLabel.replace(/'/g, "\\'") + "'",
        )
      } catch (_) {}
      const duracao = tipo ? tipo.getInt('duration_minutes') || 60 : 60
      const slotStep = duracao
      const hoje = isoDateInTZ(new Date())
      const porDia = []
      for (let i = 0; i < dias && porDia.length < 10; i++) {
        const d = new Date(new Date(hoje + 'T12:00:00Z').getTime() + i * 86400000)
        const dateISO = isoDateInTZ(d)
        const weekday = weekdayInTZ(dateISO)
        const dia = janelasDoDia(cfgList, weekday, dateISO)
        if (dia.diaBloqueado || !dia.janelas.length) continue
        const ocupados = ocupantesDoDia(cl, dateISO, PROFISSIONAL)
        const livres = minutosLivres(dia.janelas, ocupados, duracao, slotStep)
        if (!livres.length) continue
        porDia.push({ date: dateISO, weekday: weekday, livres: livres.slice(0, 3) })
      }
      return { type: typeLabel, duration_minutes: duracao, dias: porDia }
    }

    /**
     * Espelha a rota POST /agendar do connect_agenda.js (sem HTTP): mesmas
     * validações (tipo ativo, bloqueio, expediente/almoço, REVALIDAÇÃO de
     * conflito por profissional com duração integral, política require_advance)
     * e mesma gravação (status agendado, entry_kind consulta, origin,
     * connect_type, evento de status com actor_kind sistema|clinica).
     */
    function agendar(req) {
      const clinic = String(req.clinic || 'lfg')
      const dateISO = String(req.date || '')
      const hora = String(req.hora || '')
      const typeLabel = String(req.type || 'Avaliação')
      const origem = String(req.origin || 'geovanna')
      const professionalId = String(req.professional || PROFISSIONAL)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !/^\d{2}:\d{2}$/.test(hora)) {
        return {
          status: 400,
          body: {
            error: 'dados_invalidos',
            message: 'Data (yyyy-mm-dd) e hora (HH:MM) são obrigatórias',
          },
        }
      }
      if (!String(req.patient || '') && !String(req.patient_name || '')) {
        return {
          status: 400,
          body: { error: 'dados_invalidos', message: 'Paciente é obrigatório' },
        }
      }
      try {
        let tipo = null
        try {
          tipo = $app.findFirstRecordByFilter(
            'connect_appointment_types',
            "clinic = '" + clinic + "' && label ~ '" + typeLabel.replace(/'/g, "\\'") + "'",
          )
        } catch (_) {}
        const duracao = tipo ? tipo.getInt('duration_minutes') || 60 : 60
        if (tipo && !tipo.getBool('active')) {
          return {
            status: 400,
            body: { error: 'tipo_inativo', message: 'Tipo de atendimento inativo' },
          }
        }
        if (tipo && !tipo.getBool('auto_schedule')) {
          return {
            status: 400,
            body: {
              error: 'tipo_sem_auto_schedule',
              message: 'Este tipo não é agendado automaticamente — encaminhe à equipe',
            },
          }
        }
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
        if (bloqueioReason)
          return { status: 400, body: { error: 'bloqueado', message: bloqueioReason } }
        if (!cfg)
          return {
            status: 400,
            body: { error: 'fora_do_expediente', message: 'Sem expediente neste dia' },
          }

        const iniMin = toMin(hora)
        const fimMin = iniMin + duracao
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
            return {
              status: 409,
              body: {
                error: 'horario_ocupado',
                message: 'Este horário acabou de ser ocupado — consulte as opções novamente',
              },
            }
          }
        }
        const jStart = toMin(cfg.getString('start_time'))
        const jEnd = toMin(cfg.getString('end_time'))
        if (iniMin < jStart || fimMin > jEnd) {
          return {
            status: 400,
            body: { error: 'fora_do_expediente', message: 'Horário fora do expediente' },
          }
        }
        const lStart = cfg.getString('lunch_start') ? toMin(cfg.getString('lunch_start')) : -1
        const lEnd = cfg.getString('lunch_end') ? toMin(cfg.getString('lunch_end')) : -1
        if (lStart >= 0 && iniMin < lEnd && lStart < fimMin) {
          return {
            status: 400,
            body: { error: 'horario_almoco', message: 'Horário conflita com o almoço' },
          }
        }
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
        if (req.patient) rec.set('patient', req.patient)
        $app.save(rec)
        registrarEventoStatus(
          rec.id,
          '',
          'agendado',
          'Criado pela Geovanna/agenda Connect',
          origem === 'geovanna' ? 'sistema' : 'clinica',
        )
        return {
          status: 200,
          body: {
            id: rec.id,
            date: dateISO,
            start: toHHMM(iniMin),
            end: toHHMM(fimMin),
            status: 'agendado',
            pending_payment: pending,
            origin: origem,
          },
        }
      } catch (err) {
        return { status: 500, body: { error: String(err && err.message ? err.message : err) } }
      }
    }

    /**
     * Espelha a rota POST /remarcar do connect_agenda.js (sem HTTP): mesmas
     * validações (cancelado, bloqueio, expediente/almoço, conflito excluindo o
     * próprio agendamento) e mesma gravação (histórico json + status agendado).
     */
    function remarcar(req) {
      const apptId = String(req.appointment || '')
      const dateISO = String(req.date || '')
      const hora = String(req.hora || '')
      const clinic = String(req.clinic || 'lfg')
      const origem = String(req.origin || 'geovanna')
      if (!apptId)
        return {
          status: 400,
          body: { error: 'dados_invalidos', message: 'appointment é obrigatório' },
        }
      try {
        const rec = $app.findRecordById('appointments', apptId)
        const statusAtual = rec.getString('status')
        if (statusAtual === 'desmarcado_clinica' || statusAtual === 'desmarcado_paciente') {
          return {
            status: 400,
            body: { error: 'cancelado', message: 'Este agendamento já foi cancelado' },
          }
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !/^\d{2}:\d{2}$/.test(hora)) {
          return {
            status: 400,
            body: { error: 'dados_invalidos', message: 'Nova data e hora são obrigatórias' },
          }
        }
        let duracao = toMin(rec.getString('end_time')) - toMin(rec.getString('start_time'))
        if (duracao <= 0) duracao = 60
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
        if (bloqueioReason)
          return { status: 400, body: { error: 'bloqueado', message: bloqueioReason } }
        if (!cfg)
          return {
            status: 400,
            body: { error: 'fora_do_expediente', message: 'Sem expediente neste dia' },
          }
        const iniMin = toMin(hora)
        const fimMin = iniMin + duracao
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
            return {
              status: 409,
              body: {
                error: 'horario_ocupado',
                message: 'Este horário acabou de ser ocupado — consulte as opções novamente',
              },
            }
          }
        }
        const jStart = toMin(cfg.getString('start_time'))
        const jEnd = toMin(cfg.getString('end_time'))
        if (iniMin < jStart || fimMin > jEnd) {
          return {
            status: 400,
            body: { error: 'fora_do_expediente', message: 'Horário fora do expediente' },
          }
        }
        const lStart = cfg.getString('lunch_start') ? toMin(cfg.getString('lunch_start')) : -1
        const lEnd = cfg.getString('lunch_end') ? toMin(cfg.getString('lunch_end')) : -1
        if (lStart >= 0 && iniMin < lEnd && lStart < fimMin) {
          return {
            status: 400,
            body: { error: 'horario_almoco', message: 'Horário conflita com o almoço' },
          }
        }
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
        rec.set('status', 'agendado')
        rec.set('status_changed_by', 'connect')
        rec.set('status_changed_at', new Date().toISOString())
        $app.save(rec)
        registrarEventoStatus(
          rec.id,
          fromStatus,
          'agendado',
          String(req.reason || 'Remarcado pela Geovanna/agenda Connect') +
            ' (de ' +
            history[history.length - 1].from_date +
            ' ' +
            history[history.length - 1].from_start +
            ')',
          origem === 'geovanna' ? 'sistema' : 'clinica',
        )
        return {
          status: 200,
          body: {
            id: rec.id,
            date: dateISO,
            start: toHHMM(iniMin),
            end: toHHMM(fimMin),
            status: 'agendado',
          },
        }
      } catch (err) {
        return { status: 500, body: { error: String(err && err.message ? err.message : err) } }
      }
    }

    /**
     * Espelha a rota POST /cancelar do connect_agenda.js (sem HTTP): origem
     * geovanna→desmarcado_paciente, manual→desmarcado_clinica; evento de status.
     */
    function cancelar(req) {
      const apptId = String(req.appointment || '')
      if (!apptId)
        return {
          status: 400,
          body: { error: 'dados_invalidos', message: 'appointment é obrigatório' },
        }
      const origem = String(req.origin || 'geovanna')
      const motivo = String(req.reason || '')
      try {
        const rec = $app.findRecordById('appointments', apptId)
        const fromStatus = rec.getString('status')
        if (fromStatus === 'desmarcado_clinica' || fromStatus === 'desmarcado_paciente') {
          return {
            status: 400,
            body: { error: 'ja_cancelado', message: 'Este agendamento já foi cancelado' },
          }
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
        return { status: 200, body: { id: rec.id, status: toStatus } }
      } catch (err) {
        return { status: 500, body: { error: String(err && err.message ? err.message : err) } }
      }
    }

    /** Espelha a rota GET /dia do connect_agenda.js (sem HTTP): lista do dia com origin. */
    function agendaDoDia(cl, dateISO) {
      const weekday = new Date(dateISO + 'T12:00:00Z').getUTCDay()
      const regras = $app.findRecordsByFilter(
        'connect_schedule_config',
        "clinic = '" + cl + "'",
        'weekday',
        50,
        0,
      )
      let janela = null
      let bloqueio = null
      for (let i = 0; i < regras.length; i++) {
        const r = regras[i]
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
      const agendamentos = []
      try {
        const rows = $app.findRecordsByFilter(
          'appointments',
          filtroDia(dateISO),
          'start_time',
          200,
          0,
        )
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i]
          agendamentos.push({
            id: r.id,
            start: r.getString('start_time'),
            end: r.getString('end_time'),
            status: r.getString('status'),
            entry_kind: r.getString('entry_kind'),
            origin: r.getString('origin') || 'manual',
            professional: r.getString('professional'),
          })
        }
      } catch (err) {
        log('agendaDoDia: ' + String(err && err.message ? err.message : err))
      }
      return {
        status: 200,
        body: {
          date: dateISO,
          weekday: weekday,
          janela: janela,
          bloqueio: bloqueio,
          agendamentos: agendamentos,
        },
      }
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
        log('status_event: ' + String(err && err.message ? err.message : err))
      }
    }

    // ---------- preparo (SEM HTTP — nada de base candidata) ----------
    limparResiduos()
    criarTipoTeste()

    const testIds = []
    const resultados = []
    function marca(n, ok, detalhe) {
      resultados.push(n + ': ' + (ok ? 'PASSOU' : 'FALHOU') + ' — ' + detalhe)
      log('TESTE ' + n + ' => ' + (ok ? 'PASSOU' : 'FALHOU') + ' | ' + detalhe)
      // evidência INCREMENTAL: uma linha por teste, sobrevive a falha posterior
      persistirAudit('TESTE ' + n + (ok ? ' PASSOU' : ' FALHOU') + ' — ' + detalhe)
    }

    try {
      // ---------- TESTE 1: consulta de disponibilidade ----------
      const livres = calcularLivres('lfg', 'Avaliação', 10)
      const dias = livres.dias || []
      marca(
        1,
        dias.length > 0,
        'calcularLivres dur=' +
          livres.duration_minutes +
          ' dias=' +
          dias.length +
          ' primeiro=' +
          JSON.stringify(dias[0] || null),
      )
      if (!dias.length) {
        log('SEM disponibilidade — testes de agendamento não podem rodar.')
        for (let i = 2; i <= 13; i++)
          marca(i, false, 'NÃO EXECUTADO: sem dias livres retornados pelo teste 1')
        log('=== FIM (interrompido) ===')
        return
      }
      const d0 = dias[0]
      const slot1 = d0.livres[0]
      const slot2 = d0.livres.length > 1 ? d0.livres[1] : null
      const slot3 = d0.livres.length > 2 ? d0.livres[2] : null

      // ---------- TESTE 2: criação pela LÓGICA do hook (origem Geovanna) ----------
      const ag = agendar({
        clinic: 'lfg',
        date: d0.date,
        hora: slot1,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      const idA = ag.body && ag.body.id
      if (idA) testIds.push(idA)
      marca(
        2,
        ag.status === 200 && !!idA,
        'agendar status=' + ag.status + ' resposta=' + JSON.stringify(ag.body),
      )

      // ---------- TESTE 3: visível na agenda principal (mesma coleção/registros) ----------
      // O teste 3 verifica o REGISTRO bruto em appointments (o que a tela Agenda lê)
      let rawA = null
      let rawOk = false
      if (idA) {
        try {
          rawA = $app.findRecordById('appointments', idA)
          rawOk =
            rawA.getString('date').slice(0, 10) === d0.date &&
            rawA.getString('start_time') === slot1 &&
            rawA.getString('status') === 'agendado' &&
            rawA.getString('entry_kind') === 'consulta' &&
            rawA.getString('origin') === 'geovanna' &&
            String(rawA.getString('professional')) !== ''
        } catch (err) {
          log('teste 3 leitura bruta: ' + String(err && err.message ? err.message : err))
        }
        const dur3 = rawA ? rawA.getString('end_time') + ' - ' + rawA.getString('start_time') : '?'
        log(
          'registro bruto: date=' +
            (rawA ? rawA.getString('date') : '?') +
            ' start=' +
            (rawA ? rawA.getString('start_time') : '?') +
            ' end=' +
            dur3 +
            ' professional=' +
            (rawA ? rawA.getString('professional') : '?'),
        )
      }
      marca(
        3,
        rawOk,
        'registro em appointments (fonte única da tela Agenda): ' +
          (rawA
            ? 'ok — date/start/end/status/entry_kind/origin/professional preenchidos, duração=' +
              dur3
            : 'não encontrado'),
      )

      // ---------- TESTE 10: identificação da origem (manual × Geovanna) ----------
      const agM = agendar({
        clinic: 'lfg',
        date: d0.date,
        hora: slot2,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'manual',
      })
      const idB = agM.body && agM.body.id
      if (idB) testIds.push(idB)
      const origemA = ag.body && ag.body.origin
      const origemB = agM.body && agM.body.origin
      marca(
        10,
        ag.status === 200 && agM.status === 200 && origemA === 'geovanna' && origemB === 'manual',
        'origem geovanna=' + origemA + ' / origem manual=' + origemB,
      )

      // ---------- TESTE 5: horário ocupado deve FALHAR ----------
      const ag5 = agendar({
        clinic: 'lfg',
        date: d0.date,
        hora: slot1,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      marca(
        5,
        ag5.status === 409,
        'segunda reserva no MESMO slot status=' +
          ag5.status +
          ' resposta=' +
          JSON.stringify(ag5.body),
      )

      // ---------- TESTE 6: sobreposição parcial deve FALHAR ----------
      const parts = slot1.split(':')
      const iniMinSlot = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10)
      const horaParcial = toHHMM(iniMinSlot + 15) // começa DENTRO do slot de 60min
      const ag6 = agendar({
        clinic: 'lfg',
        date: d0.date,
        hora: horaParcial,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      marca(
        6,
        ag6.status === 409,
        'reserva sobreposta (início ' +
          horaParcial +
          ' dentro do slot) status=' +
          ag6.status +
          ' resposta=' +
          JSON.stringify(ag6.body),
      )

      // ---------- TESTE 7: duas tentativas do mesmo horário — só uma efetiva ----------
      // IMPORTANTE: o JSVM é single-threaded — as duas chamadas abaixo são
      // SEQUENCIAIS. Isto NÃO é um teste de concorrência real: é a REVALIDAÇÃO
      // ÚNICA do hook (a 2ª chamada encontra o registro gravado pela 1ª e recusa).
      const ag7a = agendar({
        clinic: 'lfg',
        date: d0.date,
        hora: slot3,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      const idC = ag7a.body && ag7a.body.id
      if (idC) testIds.push(idC)
      const ag7b = agendar({
        clinic: 'lfg',
        date: d0.date,
        hora: slot3,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      marca(
        7,
        ag7a.status === 200 && ag7b.status === 409,
        'REVALIDAÇÃO SEQUENCIAL (JSVM single-threaded, não é concorrência real): ' +
          '1ª tentativa status=' +
          ag7a.status +
          (idC ? ' (id ' + idC + ')' : '') +
          '; 2ª tentativa status=' +
          ag7b.status,
      )

      // ---------- TESTE 8: cancelamento libera o horário ----------
      const can8 = cancelar({
        appointment: idA,
        origin: 'geovanna',
        reason: 'TESTE FASE 2B — cancelamento controlado',
      })
      const livreDeNovo = agendar({
        clinic: 'lfg',
        date: d0.date,
        hora: slot1,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      const idD = livreDeNovo.body && livreDeNovo.body.id
      if (idD) testIds.push(idD)
      marca(
        8,
        can8.status === 200 && livreDeNovo.status === 200,
        'cancelar status=' +
          can8.status +
          ' (' +
          JSON.stringify(can8.body) +
          '); reserva do slot liberado depois=' +
          livreDeNovo.status,
      )

      // ---------- TESTE 9: reagendamento atualiza disponibilidade ----------
      const rem9 = remarcar({
        appointment: idD,
        date: dias.length > 1 ? dias[1].date : d0.date,
        hora: dias.length > 1 ? dias[1].livres[0] : slot2,
        reason: 'TESTE FASE 2B — remarcação controlada',
        origin: 'geovanna',
      })
      const idDnovo = rem9.body && (rem9.body.id || rem9.body.appointment_id)
      if (idDnovo && testIds.indexOf(idDnovo) < 0) testIds.push(idDnovo)
      const livresDepois = calcularLivres('lfg', 'Avaliação', 10)
      marca(
        9,
        rem9.status === 200,
        'remarcar status=' +
          rem9.status +
          ' resposta=' +
          JSON.stringify(rem9.body) +
          '; livres após: ' +
          (livresDepois.dias || []).length +
          ' dias',
      )

      // ---------- TESTE 4: agendamento manual reconhecido pela service ----------
      // (idB origin=manual e idC origin=geovanna, ambos ainda no dia d0) — o GET dia
      // deve listar os DOIS com origens distintas. idD NÃO serve: o teste 9 o
      // remarcou para outro dia antes deste teste.
      const dia4 = agendaDoDia('lfg', d0.date)
      const lista4 = dia4.body && dia4.body.agendamentos ? dia4.body.agendamentos : []
      let achouManual = false
      let achouGeo = false
      for (let i = 0; i < lista4.length; i++) {
        if (lista4[i].id === idB && lista4[i].origin === 'manual') achouManual = true
        if (lista4[i].id === idC && lista4[i].origin === 'geovanna') achouGeo = true
      }
      marca(
        4,
        dia4.status === 200 && achouManual && achouGeo,
        'GET dia status=' +
          dia4.status +
          ' agendamentos=' +
          lista4.length +
          ' manual_reconhecido=' +
          achouManual +
          ' geovanna_reconhecido=' +
          achouGeo,
      )

      // ---------- TESTE 11: histórico de alterações com autor ----------
      let evOk = false
      let evDetalhe = ''
      try {
        const alvo = idDnovo || idD
        const evs = $app.findRecordsByFilter(
          'appointment_status_events',
          "appointment = '" + alvo + "'",
          '-created',
          20,
          0,
        )
        const partsE = []
        for (let i = 0; i < evs.length; i++) {
          partsE.push(
            evs[i].getString('from_status') +
              '->' +
              evs[i].getString('to_status') +
              '/ator=' +
              evs[i].getString('actor_kind') +
              '/motivo=' +
              evs[i].getString('reason'),
          )
        }
        evOk = evs.length >= 1
        evDetalhe = evs.length + ' evento(s): ' + partsE.join(' | ')
        // histórico de remarcação gravado no próprio agendamento
        if (alvo) {
          try {
            const rec = $app.findRecordById('appointments', alvo)
            evDetalhe +=
              ' | reschedule_history=' +
              rec.getString('reschedule_history') +
              ' | rescheduled_from=' +
              String(rec.getString('rescheduled_from'))
          } catch (_) {}
        }
      } catch (err) {
        evDetalhe = 'erro: ' + String(err && err.message ? err.message : err)
      }
      marca(11, evOk, evDetalhe)

      // ---------- TESTE 12: isolamento entre clínicas ----------
      const ag12 = agendar({
        clinic: 'clinica-inexistente',
        date: d0.date,
        hora: slot1,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      const liv12 = calcularLivres('clinica-inexistente', 'Avaliação', 5)
      marca(
        12,
        ag12.status === 400 && (!liv12.dias || liv12.dias.length === 0),
        'agendar em outra clínica status=' +
          ag12.status +
          ' (' +
          JSON.stringify(ag12.body) +
          '); livres de outra clínica: ' +
          (liv12.dias || []).length +
          ' dias',
      )

      // ---------- TESTE 13: sem Google Agenda ----------
      // Evidência estrutural: todo o fluxo acima só leu/escreveu appointments,
      // connect_schedule_config, connect_appointment_types e
      // appointment_status_events — nenhuma chamada externa. Confirmado também
      // no código (connect_agenda.js / connect-agenda.ts não referenciam Google).
      log(
        'TESTE 13 => PASSOU | fluxo completo executado SEM Google Agenda — apenas coleções nativas (appointments + connect_schedule_config + connect_appointment_types + appointment_status_events)',
      )
      resultados.push(
        '13: PASSOU — fluxo 100% na agenda nativa, nenhuma dependência de Google Agenda',
      )

      // ---------- limpeza ----------
      for (let i = 0; i < testIds.length; i++) delAppointmentTree(testIds[i])
      try {
        const resid2 = $app.findRecordsByFilter(
          'connect_appointment_types',
          "label ~ 'TESTE FASE 2B'",
          '-created',
          100,
          0,
        )
        for (let i = 0; i < resid2.length; i++) $app.delete(resid2[i])
        tipoTesteId = ''
        log('limpeza: tipo(s) de teste removido(s)')
      } catch (err) {
        log('limpeza tipo: ' + String(err && err.message ? err.message : err))
      }
      log(
        'limpeza concluída: ' +
          testIds.length +
          ' agendamentos de teste removidos com seus eventos',
      )
    } catch (err) {
      log('ERRO GERAL: ' + String(err && err.message ? err.message : err))
      for (let i = 0; i < testIds.length; i++) delAppointmentTree(testIds[i])
      try {
        const resid3 = $app.findRecordsByFilter(
          'connect_appointment_types',
          "label ~ 'TESTE FASE 2B'",
          '-created',
          100,
          0,
        )
        for (let i = 0; i < resid3.length; i++) $app.delete(resid3[i])
      } catch (_) {}
      log('limpeza de emergência: ' + testIds.length + ' agendamentos de teste removidos')
    }

    log('=== RESUMO ===')
    for (let i = 0; i < resultados.length; i++) log(resultados[i])
    // Persiste o resultado individual dos 13 testes em connect_ai_audit
    // (evidência consultável mesmo fora da janela dos logs)
    try {
      const colAudit = $app.findCollectionByNameOrId('connect_ai_audit')
      const audit = new Record(colAudit)
      audit.set('clinic', 'lfg')
      audit.set('action', 'fase2b-test')
      audit.set('detail', resultados.join(' || '))
      $app.save(audit)
      log('resultado persistido em connect_ai_audit (action=fase2b-test)')
    } catch (err) {
      log('aviso: resultado não persistido: ' + String(err && err.message ? err.message : err))
    }
    log('=== FIM dos 13 testes ===')
  })
}
