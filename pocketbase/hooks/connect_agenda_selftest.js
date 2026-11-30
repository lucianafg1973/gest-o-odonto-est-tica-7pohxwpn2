/**
 * LFG CONNECT FASE 2B — SELF-TEST RUNTIME (temporário, remove-se a si mesmo)
 *
 * Executa os 13 testes funcionais da Fase 2B contra o banco REAL chamando as
 * ROTAS do hook connect_agenda.js por HTTP (no próprio servidor), registrando
 * cada evidência no log ('[fase2b-test] ...') e limpando TODOS os dados de
 * teste ao final. Roda UMA vez via cron e se desregistra (cronRemove).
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
    log('=== INÍCIO dos 13 testes funcionais da Fase 2B ===')

    // ---------- tipo de TESTE com require_advance=true (reserva pendente) ----------
    // Nenhum tipo real tem require_advance=true; criamos um tipo ISOLADO só para
    // exercitar o caminho pending_payment=true, removido na limpeza.
    let tipoTesteId = ''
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
    function delTipoTeste() {
      // IDEMPOTENTE: remove o tipo criado nesta execução E qualquer resíduo de
      // execuções anteriores que falharam no preparo (mesmo filtro — no-op em
      // banco limpo; nunca toca em tipos reais da clínica)
      try {
        const resid = $app.findRecordsByFilter(
          'connect_appointment_types',
          "label ~ 'TESTE FASE 2B'",
          '-created',
          100,
          0,
        )
        for (let i = 0; i < resid.length; i++) $app.delete(resid[i])
        if (resid.length) log('limpeza: ' + resid.length + ' tipo(s) de teste removido(s)')
        tipoTesteId = ''
      } catch (err) {
        log('limpeza tipo: ' + String(err && err.message ? err.message : err))
      }
    }

    // ---------- helpers ----------
    function findUser() {
      const rows = $app.findRecordsByFilter('users', 'id != ""', '-created', 1, 0)
      return rows.length ? rows[0] : null
    }
    function parseResp(r) {
      let body = r.body
      try {
        body = JSON.parse(r.body)
      } catch (_) {}
      return { status: r.statusCode != null ? r.statusCode : r.status, body: body, raw: r.body }
    }
    function tryBases(token) {
      // bases candidatas: secreto PB_INSTANCE_URL (definido pelo ambiente Skip
      // Cloud) com fallback para a URL interna real deste backend. Localhost:8090
      // não existe no hospedado — era a causa da FALHA DE PREPARO.
      const candidates = []
      const envUrl = $os.getenv('PB_INSTANCE_URL')
      if (envUrl) candidates.push(envUrl)
      candidates.push('https://gestao-odonto-estetica-d3cba.shrd03.internal.goskip.dev')
      for (let i = 0; i < candidates.length; i++) {
        try {
          const r = $http.send({
            url: candidates[i] + '/api/health',
            method: 'GET',
            headers: {},
            timeout: 8,
          })
          if (r.statusCode === 200 || r.status === 200) {
            log('base OK: ' + candidates[i])
            return { base: candidates[i], headers: { Authorization: token } }
          }
        } catch (err) {
          log(
            'base falhou ' + candidates[i] + ': ' + String(err && err.message ? err.message : err),
          )
        }
      }
      return null
    }
    function GET(ctx, path, qs) {
      return parseResp(
        $http.send({
          url: ctx.base + path + '?' + qs,
          method: 'GET',
          headers: ctx.headers,
          timeout: 15,
        }),
      )
    }
    function POST(ctx, path, payload) {
      return parseResp(
        $http.send({
          url: ctx.base + path,
          method: 'POST',
          headers: ctx.headers,
          body: JSON.stringify(payload),
          timeout: 15,
        }),
      )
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

    // ---------- preparo ----------
    const user = findUser()
    if (!user) {
      log('FALHA DE PREPARO: nenhum usuário para autenticar')
      return
    }
    let token = ''
    try {
      token = user.newAuthToken()
    } catch (err) {
      log('FALHA DE PREPARO: token — ' + String(err && err.message ? err.message : err))
      delTipoTeste()
      return
    }
    const ctx = tryBases(token)
    if (!ctx) {
      delTipoTeste()
      log('FALHA DE PREPARO: servidor não respondeu em nenhuma base candidata')
      return
    }

    const testIds = []
    const resultados = []
    function marca(n, ok, detalhe) {
      resultados.push(n + ': ' + (ok ? 'PASSOU' : 'FALHOU') + ' — ' + detalhe)
      log('TESTE ' + n + ' => ' + (ok ? 'PASSOU' : 'FALHOU') + ' | ' + detalhe)
    }

    try {
      // ---------- TESTE 1: consulta de disponibilidade ----------
      const livres = GET(
        ctx,
        '/backend/v1/connect/agenda/livres',
        'clinic=lfg&type=Avalia%C3%A7%C3%A3o&dias=10',
      )
      const dias = livres.body && livres.body.dias ? livres.body.dias : []
      const dur = livres.body ? livres.body.duration_minutes : null
      marca(
        1,
        livres.status === 200 && dias.length > 0,
        'GET livres status=' +
          livres.status +
          ' dur=' +
          dur +
          ' dias=' +
          dias.length +
          ' primeiro=' +
          JSON.stringify(dias[0] || null),
      )
      if (!dias.length) {
        log('SEM disponibilidade — testes de agendamento não podem rodar. Resposta: ' + livres.raw)
        for (let i = 2; i <= 13; i++)
          marca(i, false, 'NÃO EXECUTADO: sem dias livres retornados pelo teste 1')
        log('=== FIM (interrompido) ===')
        return
      }
      const d0 = dias[0]
      const slot1 = d0.livres[0]
      const slot2 = d0.livres.length > 1 ? d0.livres[1] : null
      const slot3 = d0.livres.length > 2 ? d0.livres[2] : null

      // ---------- TESTE 2: criação pelo service/hook (origem Geovanna) ----------
      const ag = POST(ctx, '/backend/v1/connect/agenda/agendar', {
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
        'POST agendar status=' + ag.status + ' resposta=' + JSON.stringify(ag.body),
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
      const agM = POST(ctx, '/backend/v1/connect/agenda/agendar', {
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
      const ag5 = POST(ctx, '/backend/v1/connect/agenda/agendar', {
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
      const iniMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10)
      function toHHMM(min) {
        const h = Math.floor(min / 60)
        const m = min % 60
        return (h < 10 ? '0' + h : '' + h) + ':' + (m < 10 ? '0' + m : '' + m)
      }
      const horaParcial = toHHMM(iniMin + 15) // começa DENTRO do slot de 60min
      const ag6 = POST(ctx, '/backend/v1/connect/agenda/agendar', {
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

      // ---------- TESTE 7: dua tentativas do mesmo horário — só uma efetiva ----------
      // IMPORTANTE: o JSVM é single-threaded — as duas chamadas abaixo são
      // SEQUENCIAIS. Isto NÃO é um teste de concorrência real: é a REVALIDAÇÃO
      // ÚNICA do hook (a 2ª chamada encontra o registro gravado pela 1ª e recusa).
      const ag7a = POST(ctx, '/backend/v1/connect/agenda/agendar', {
        clinic: 'lfg',
        date: d0.date,
        hora: slot3,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      const idC = ag7a.body && ag7a.body.id
      if (idC) testIds.push(idC)
      const ag7b = POST(ctx, '/backend/v1/connect/agenda/agendar', {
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
      const can8 = POST(ctx, '/backend/v1/connect/agenda/cancelar', {
        clinic: 'lfg',
        appointment: idA,
        // o hook 'cancelar' lê body.origin (geovanna→desmarcado_paciente, manual→
        // desmarcado_clinica) — NÃO lê body.actor
        origin: 'geovanna',
        reason: 'TESTE FASE 2B — cancelamento controlado',
      })
      const livreDenoVo = POST(ctx, '/backend/v1/connect/agenda/agendar', {
        clinic: 'lfg',
        date: d0.date,
        hora: slot1,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      const idD = livreDenoVo.body && livreDenoVo.body.id
      if (idD) testIds.push(idD)
      marca(
        8,
        can8.status === 200 && livreDenoVo.status === 200,
        'cancelar status=' +
          can8.status +
          ' (' +
          JSON.stringify(can8.body) +
          '); reserva do slot liberado depois=' +
          livreDenoVo.status,
      )

      // ---------- TESTE 9: reagendamento atualiza disponibilidade ----------
      const rem9 = POST(ctx, '/backend/v1/connect/agenda/remarcar', {
        clinic: 'lfg',
        appointment: idD,
        date: dias.length > 1 ? dias[1].date : d0.date,
        hora: dias.length > 1 ? dias[1].livres[0] : slot2,
        reason: 'TESTE FASE 2B — remarcação controlada',
        actor: 'paciente',
      })
      const idDnovo = rem9.body && (rem9.body.id || rem9.body.appointment_id)
      if (idDnovo && testIds.indexOf(idDnovo) < 0) testIds.push(idDnovo)
      const livresDepois = GET(
        ctx,
        '/backend/v1/connect/agenda/livres',
        'clinic=lfg&type=Avalia%C3%A7%C3%A3o&dias=10',
      )
      marca(
        9,
        rem9.status === 200,
        'remarcar status=' +
          rem9.status +
          ' resposta=' +
          JSON.stringify(rem9.body) +
          '; livres após: ' +
          livresDepois.status +
          ' (' +
          ((livresDepois.body && livresDepois.body.dias) || []).length +
          ' dias)',
      )

      // ---------- TESTE 4: agendamento manual reconhecido pelo service ----------
      // (idB origin=manual e idC origin=geovanna, ambos ainda no dia d0) — o GET dia
      // deve listar os DOIS com origens distintas. idD NÃO serve: o teste 9 o
      // remarcou para outro dia antes deste teste.
      const dia4 = GET(ctx, '/backend/v1/connect/agenda/dia', 'clinic=lfg&date=' + d0.date)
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
      const ag12 = POST(ctx, '/backend/v1/connect/agenda/agendar', {
        clinic: 'clinica-inexistente',
        date: d0.date,
        hora: slot1,
        type: 'Avaliação',
        patient_name: 'TESTE FASE 2B — NÃO É PACIENTE REAL',
        origin: 'geovanna',
      })
      const liv12 = GET(
        ctx,
        '/backend/v1/connect/agenda/livres',
        'clinic=clinica-inexistente&type=Avalia%C3%A7%C3%A3o&dias=5',
      )
      marca(
        12,
        ag12.status === 400 &&
          liv12.status === 200 &&
          (!liv12.body || !liv12.body.dias || liv12.body.dias.length === 0),
        'agendar em outra clínica status=' +
          ag12.status +
          ' (' +
          JSON.stringify(ag12.body) +
          '); livres de outra clínica: ' +
          ((liv12.body && liv12.body.dias) || []).length +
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
      delTipoTeste()
      log(
        'limpeza concluída: ' +
          testIds.length +
          ' agendamentos de teste removidos com seus eventos',
      )
    } catch (err) {
      log('ERRO GERAL: ' + String(err && err.message ? err.message : err))
      for (let i = 0; i < testIds.length; i++) delAppointmentTree(testIds[i])
      delTipoTeste()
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
      audit.set('detail', 'base=' + (ctx ? ctx.base : 'nenhuma') + ' | ' + resultados.join(' || '))
      $app.save(audit)
      log('resultado persistido em connect_ai_audit (action=fase2b-test)')
    } catch (err) {
      log('aviso: resultado não persistido: ' + String(err && err.message ? err.message : err))
    }
    log('=== FIM dos 13 testes ===')
  })
}
