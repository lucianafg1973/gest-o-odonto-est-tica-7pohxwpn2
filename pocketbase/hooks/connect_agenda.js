/**
 * FASE 2 — LFG CONNECT AI · Hook de AGENDA DO SISTEMA
 *
 * A Geovanna agenda na agenda INTERNA (coleção appointments) através destas
 * rotas autenticadas — o agente NUNCA escreve direto na coleção:
 *
 *  POST /backend/v1/connect/agenda/agendar   → registra agendamento
 *  POST /backend/v1/connect/agenda/disponibilidade → lista horários livres
 *  POST /backend/v1/connect/agenda/remarcar  → remarca (via confirmação)
 *  POST /backend/v1/connect/agenda/cancelar  → cancela (via confirmação)
 *
 * Regras rígidas implementadas AQUI (servidor, não no prompt):
 *  - disponibilidade recalculada na hora (config de horários + bloqueios +
 *    compromissos existentes) — a Geovanna não pode inventar horário;
 *  - anti-duplicidade: mesmo contato (telefone) com agendamento ativo no
 *    mesmo dia → rejeitado com code=duplicado;
 *  - o registro devolve sucesso APENAS depois de gravado (nunca confirma
 *    antes); conflito → HTTP 409 com code=ocupado;
 *  - somente tipos com auto_schedule=true são agendáveis pela Geovanna;
 *  - reserva pendente: política mode=antecipado → pending_payment=true
 *    (comprovante enviado NUNCA é pagamento validado);
 *  - histórico de status em appointment_status_events (coleção da 0018);
 *  - SIMULAÇÃO: body.simulacao=true → NUNCA grava nada (valida e devolve
 *    o que aconteceria) — o Simulador fica isolado dos dados reais.
 *
 * Todo o cálculo de janelas usa o fuso America/Sao_Paulo (config.timezone).
 */

var TZ_OFFSET_MIN = -180 // America/Sao_Paulo (sem horário de verão desde 2019)

function isoDateInTZ(jsDate) {
  var d = new Date(jsDate.getTime() + TZ_OFFSET_MIN * 60000)
  return d.toISOString().slice(0, 10)
}

function weekdayInTZ(isoDate) {
  // 0=domingo … 6=sábado (ancora ao meio-dia UTC para não trocar de dia)
  return new Date(isoDate + 'T12:00:00Z').getUTCDay()
}

function toMin(hhmm) {
  var p = String(hhmm || '').split(':')
  return parseInt(p[0] || '0', 10) * 60 + parseInt(p[1] || '0', 10)
}

function toHHMM(min) {
  var h = Math.floor(min / 60)
  var m = min % 60
  return (h < 10 ? '0' + h : '' + h) + ':' + (m < 10 ? '0' + m : '' + m)
}

/** Janelas livres (em minutos) de um dia, já sem bloqueios. */
function janelasDoDia(app, cfg, blocos, isoDate) {
  var wd = weekdayInTZ(isoDate)
  var janelas = []
  for (var i = 0; i < cfg.length; i++) {
    var c = cfg[i]
    if (parseInt(c.weekday, 10) !== wd) continue
    var ini = toMin(c.start_time)
    var fim = toMin(c.end_time)
    if (c.lunch_start && c.lunch_end) {
      var lIni = toMin(c.lunch_start)
      var lFim = toMin(c.lunch_end)
      if (lIni > ini) janelas.push([ini, lIni])
      if (lFim < fim) janelas.push([lFim, fim])
    } else {
      janelas.push([ini, fim])
    }
  }
  // Bloqueios do período (date_end cobre faixas de férias/viagem).
  for (var b = 0; b < blocos.length; b++) {
    var bl = blocos[b]
    var bIni = String(bl.date_start).slice(0, 10)
    var bFim = String(bl.date_end || bl.date_start).slice(0, 10)
    if (isoDate < bIni || isoDate > bFim) continue
    if (bl.kind === 'horario_excepcional') {
      // horário excepcional SUBSTITUI a janela do dia
      janelas = [[toMin(bl.start_time), toMin(bl.end_time)]]
      continue
    }
    if (!bl.start_time || !bl.end_time) {
      janelas = [] // dia inteiro bloqueado (férias/feriado/viagem)
      continue
    }
    var bs = toMin(bl.start_time)
    var be = toMin(bl.end_time)
    var novas = []
    for (var j = 0; j < janelas.length; j++) {
      var w = janelas[j]
      if (be <= w[0] || bs >= w[1]) {
        novas.push(w)
        continue
      }
      if (bs > w[0]) novas.push([w[0], Math.min(bs, w[1])])
      if (be < w[1]) novas.push([Math.max(be, w[0]), w[1]])
    }
    janelas = novas
  }
  return janelas.filter(function (w) {
    return w[1] - w[0] > 0
  })
}

/** Minutos livres dentro das janelas, removendo compromissos existentes. */
function minutosLivres(janelas, compromissos) {
  var ocupados = compromissos.map(function (a) {
    return [toMin(a.start_time), toMin(a.end_time || a.start_time)]
  })
  ocupados.sort(function (a, b) {
    return a[0] - b[0]
  })
  var livres = []
  for (var i = 0; i < janelas.length; i++) {
    var cursor = janelas[i][0]
    for (var o = 0; o < ocupados.length; o++) {
      var oc = ocupados[o]
      if (oc[1] <= cursor || oc[0] >= janelas[i][1]) continue
      if (oc[0] > cursor) livres.push([cursor, oc[0]])
      cursor = Math.max(cursor, oc[1])
    }
    if (cursor < janelas[i][1]) livres.push([cursor, janelas[i][1]])
  }
  return livres
}

/** Até N opções de início (alinhadas de 30 em 30 min) que caibam na duração. */
function opcoesDeHorarios(livres, duracao, limite) {
  var opcoes = []
  for (var i = 0; i < livres.length && opcoes.length < limite; i++) {
    var w = livres[i]
    for (var m = w[0]; m + duracao <= w[1] && opcoes.length < limite; m += 30) {
      opcoes.push(toHHMM(m))
    }
  }
  return opcoes
}

function carregarCfg(app, unit) {
  var filtro = "clinic = 'lfg'"
  if (unit) filtro += " && unit = '" + unit.replace(/'/g, "\\'") + "'"
  try {
    return $app.findRecordsByFilter('connect_schedule_config', filtro, 'weekday', 50, 0)
  } catch (_) {
    return []
  }
}

function carregarBlocos(app) {
  try {
    return $app.findRecordsByFilter(
      'connect_schedule_blocks',
      'active = true',
      '-date_start',
      100,
      0,
    )
  } catch (_) {
    return []
  }
}

function compromissosDoDia(app, isoDate) {
  try {
    return $app.findRecordsByFilter(
      'appointments',
      'date >= "' + isoDate + ' 00:00:00.000Z" && date < "' + isoDate + ' 23:59:59.999Z"',
      'start_time',
      100,
      0,
    )
  } catch (_) {
    return []
  }
}

function compromissosAtivosDoContato(app, isoDate, telefone) {
  var dig = String(telefone || '').replace(/\D/g, '')
  if (!dig) return []
  try {
    var lista = $app.findRecordsByFilter(
      'appointments',
      'date >= "' + isoDate + ' 00:00:00.000Z" && date < "' + isoDate + ' 23:59:59.999Z"',
      'start_time',
      50,
      0,
    )
    return lista.filter(function (a) {
      var f = ''
      try {
        f = String(a.getString('patient_phone') || '')
      } catch (_) {
        try {
          f = String(a.get('patient_phone') || '')
        } catch (_e) {}
      }
      return f.replace(/\D/g, '').slice(-11) === dig.slice(-11)
    })
  } catch (_) {
    return []
  }
}

/** Cria (ou acha) o paciente pelo telefone — sem dados clínicos sensíveis. */
function pacientePorTelefone(app, nome, telefone) {
  var dig = String(telefone || '').replace(/\D/g, '')
  try {
    var existente = $app.findFirstRecordByFilter('patients', "phone ~ '" + dig.slice(-11) + "'")
    if (existente) return existente.id
  } catch (_) {}
  try {
    var col = $app.findCollectionByNameOrId('patients')
    var rec = new Record(col)
    rec.set('name', String(nome || 'Paciente Connect'))
    rec.set('phone', String(telefone || ''))
    $app.save(rec)
    return rec.id
  } catch (err) {
    console.log('[connect/agenda] paciente: ' + String(err && err.message ? err.message : err))
    return ''
  }
}

function registrarEventoStatus(app, appointmentId, status, origem) {
  try {
    var col = $app.findCollectionByNameOrId('appointment_status_events')
    var rec = new Record(col)
    rec.set('appointment', appointmentId)
    rec.set('status', status)
    rec.set('note', 'Origem: ' + (origem || 'geovanna'))
    $app.save(rec)
  } catch (err) {
    console.log('[connect/agenda] status_event: ' + String(err && err.message ? err.message : err))
  }
}

function politicaDoTipo(app, tipoId) {
  try {
    return $app.findFirstRecordByFilter(
      'connect_appointment_policies',
      'active = true && appointment_type = "' + tipoId + '"',
    )
  } catch (_) {
    return null
  }
}

/* ======================================================================= */
/* POST /backend/v1/connect/agenda/agendar                                  */
/* ======================================================================= */
routerAdd(
  'POST',
  '/backend/v1/connect/agenda/agendar',
  function (e) {
    if (!e.auth?.id) return e.unauthorizedError('Autenticação necessária')
    var body = e.requestInfo().body || {}
    var clinica = String(body.clinic || 'lfg')
    var simulacao = !!body.simulacao

    var data = String(body.date || '').slice(0, 10)
    var hora = String(body.start_time || '').slice(0, 5)
    var duracao = parseInt(body.duration_minutes, 10) || 60
    var nome = String(body.nome || '').trim()
    var telefone = String(body.telefone || '').trim()
    var tipoId = String(body.tipo_id || '')
    var unidade = String(body.unidade || '').trim()
    var leadId = String(body.lead_id || '')
    var origem = simulacao ? 'simulacao' : String(body.origem || 'geovanna')

    if (!data || !hora || !nome) {
      return e.json(400, {
        ok: false,
        code: 'dados_invalidos',
        message: 'Data, hora e nome são obrigatórios',
      })
    }

    /* Unidade ImplaOrto → confirmação humana (regra rígida). */
    if (/implaorto/i.test(unidade)) {
      return e.json(409, {
        ok: false,
        code: 'unidade_humana',
        message: 'Pedidos para a unidade ImplaOrto precisam de confirmação humana da equipe.',
      })
    }

    /* Tipo de atendimento: só avaliações (auto_schedule=true) são automáticas. */
    var tipo = null
    if (tipoId) {
      try {
        tipo = $app.findRecordById('connect_appointment_types', tipoId)
      } catch (_) {
        tipo = null
      }
    }
    if (!tipo) {
      try {
        tipo = $app.findFirstRecordByFilter('connect_appointment_types', 'active = true', '', 1, 0)
      } catch (_) {
        tipo = null
      }
    }
    if (tipo && !tipo.getBool('auto_schedule') && !simulacao) {
      return e.json(409, {
        ok: false,
        code: 'tipo_nao_automatico',
        message:
          'Este tipo de atendimento (' +
          String(tipo.get('label') || '') +
          ') exige autorização da equipe — não é agendado automaticamente.',
      })
    }

    /* Disponibilidade REAL recalculada agora (proteção anti-simultâneo). */
    var cfg = carregarCfg($app, unidade)
    var blocos = carregarBlocos($app)
    var janelas = janelasDoDia($app, cfg, blocos, data)
    var ocupados = compromissosDoDia($app, data)
    var livres = minutosLivres(janelas, ocupados)
    var cabe = livres.some(function (w) {
      return toMin(hora) >= w[0] && toMin(hora) + duracao <= w[1]
    })

    if (simulacao) {
      // Simulador: valida e responde SEM gravar nada.
      if (!cabe) {
        return e.json(409, {
          ok: false,
          code: 'ocupado',
          message: 'Horário indisponível na simulação (nada foi gravado).',
          livres: livres.map(function (w) {
            return [toHHMM(w[0]), toHHMM(w[1])]
          }),
        })
      }
      return e.json(200, {
        ok: true,
        simulacao: true,
        message: 'Simulação: agendamento validado e NÃO gravado.',
        data: data,
        start_time: hora,
        duration_minutes: duracao,
      })
    }

    if (!cabe) {
      return e.json(409, {
        ok: false,
        code: 'ocupado',
        message: 'Horário indisponível — a agenda mudou. Ofereça as próximas opções.',
        livres: livres.map(function (w) {
          return [toHHMM(w[0]), toHHMM(w[1])]
        }),
      })
    }

    /* Anti-duplicidade: mesmo telefone com agendamento ativo no mesmo dia. */
    var dup = compromissosAtivosDoContato($app, data, telefone)
    if (dup.length > 0) {
      return e.json(409, {
        ok: false,
        code: 'duplicado',
        message:
          'Este contato já tem agendamento para este dia — ofereça remarcar em vez de criar outro.',
        existente_id: dup[0].id,
      })
    }

    /* Política de avaliação → reserva pendente quando antecipado. */
    var pendente = false
    try {
      if (tipo) {
        var pol = politicaDoTipo($app, tipo.id)
        if (pol && String(pol.get('mode') || '') === 'antecipado') pendente = true
      }
    } catch (_) {}

    var pacienteId = pacientePorTelefone($app, nome, telefone)
    var fimMin = toMin(hora) + duracao

    try {
      var col = $app.findCollectionByNameOrId('appointments')
      var rec = new Record(col)
      rec.set('date', data + ' 12:00:00.000Z')
      rec.set('start_time', hora)
      rec.set('end_time', toHHMM(fimMin))
      rec.set('status', pendente ? 'aguardando_confirmacao' : 'agendado')
      rec.set('origin', 'geovanna')
      rec.set('pending_payment', pendente)
      rec.set('notes', 'Agendado pela Geovanna (Connect AI)')
      if (unidade) rec.set('unit', unidade)
      if (pacienteId) rec.set('patient', pacienteId)
      if (tipoId) rec.set('connect_type', tipoId)
      if (leadId) rec.set('source_lead', leadId)
      $app.save(rec)
      registrarEventoStatus($app, rec.id, pendente ? 'aguardando_confirmacao' : 'agendado', origem)
      return e.json(200, {
        ok: true,
        appointment_id: rec.id,
        status: pendente ? 'aguardando_confirmacao' : 'agendado',
        pending_payment: pendente,
        message: pendente
          ? 'Reserva PENDENTE de confirmação de pagamento pela equipe (comprovante enviado não é pagamento validado).'
          : 'Agendamento registrado com sucesso.',
        data: data,
        start_time: hora,
        end_time: toHHMM(fimMin),
      })
    } catch (err) {
      console.log('[connect/agenda] gravar: ' + String(err && err.message ? err.message : err))
      return e.json(500, {
        ok: false,
        code: 'erro_gravar',
        message: 'Falha ao gravar o agendamento',
      })
    }
  },
  $apis.requireAuth(),
)

/* ======================================================================= */
/* POST /backend/v1/connect/agenda/disponibilidade                          */
/* ======================================================================= */
routerAdd(
  'POST',
  '/backend/v1/connect/agenda/disponibilidade',
  function (e) {
    if (!e.auth?.id) return e.unauthorizedError('Autenticação necessária')
    var body = e.requestInfo().body || {}
    var unidade = String(body.unidade || '').trim()
    var duracao = parseInt(body.duration_minutes, 10) || 60
    var dias = parseInt(body.dias, 10) || 14
    var limite = parseInt(body.limite, 10) || 3

    var cfg = carregarCfg($app, unidade)
    var blocos = carregarBlocos($app)
    var hoje = isoDateInTZ(new Date())
    var opcoes = []

    for (var d = 0; d < dias && opcoes.length < limite; d++) {
      var dia = new Date(new Date(hoje + 'T12:00:00Z').getTime() + d * 86400000)
      var iso = isoDateInTZ(dia)
      var janelas = janelasDoDia($app, cfg, blocos, iso)
      if (!janelas.length) continue
      var livres = minutosLivres(janelas, compromissosDoDia($app, iso))
      var opts = opcoesDeHorarios(livres, duracao, limite - opcoes.length)
      if (opts.length) opcoes.push({ date: iso, weekday: weekdayInTZ(iso), horarios: opts })
    }

    return e.json(200, { ok: true, duracao: duracao, opcoes: opcoes })
  },
  $apis.requireAuth(),
)

/* ======================================================================= */
/* POST /backend/v1/connect/agenda/remarcar                                 */
/* ======================================================================= */
routerAdd(
  'POST',
  '/backend/v1/connect/agenda/remarcar',
  function (e) {
    if (!e.auth?.id) return e.unauthorizedError('Autenticação necessária')
    var body = e.requestInfo().body || {}
    var simulacao = !!body.simulacao
    var apptId = String(body.appointment_id || '')
    var data = String(body.date || '').slice(0, 10)
    var hora = String(body.start_time || '').slice(0, 5)

    if (!apptId || !data || !hora) {
      return e.json(400, {
        ok: false,
        code: 'dados_invalidos',
        message: 'appointment_id, date e start_time são obrigatórios',
      })
    }

    var appt = null
    try {
      appt = $app.findRecordById('appointments', apptId)
    } catch (_) {
      return e.json(404, {
        ok: false,
        code: 'nao_encontrado',
        message: 'Agendamento não encontrado',
      })
    }

    var duracao =
      toMin(String(appt.get('end_time') || '0')) - toMin(String(appt.get('start_time') || '0')) ||
      60
    var unidade = ''
    try {
      unidade = String(appt.get('unit') || '')
    } catch (_) {}
    var cfg = carregarCfg($app, unidade)
    var janelas = janelasDoDia($app, cfg, carregarBlocos($app), data)
    var outros = compromissosDoDia($app, data).filter(function (a) {
      return a.id !== apptId
    })
    var livres = minutosLivres(janelas, outros)
    var cabe = livres.some(function (w) {
      return toMin(hora) >= w[0] && toMin(hora) + duracao <= w[1]
    })

    if (simulacao) {
      return e.json(200, {
        ok: cabe,
        simulacao: true,
        code: cabe ? 'validado' : 'ocupado',
        message: cabe
          ? 'Simulação: remarcação validada e NÃO gravada.'
          : 'Horário indisponível na simulação.',
      })
    }
    if (!cabe) {
      return e.json(409, {
        ok: false,
        code: 'ocupado',
        message: 'Horário indisponível para remarcação.',
      })
    }

    var de =
      String(appt.get('date') || '').slice(0, 10) + ' ' + String(appt.get('start_time') || '')
    try {
      appt.set('date', data + ' 12:00:00.000Z')
      appt.set('start_time', hora)
      appt.set('end_time', toHHMM(toMin(hora) + duracao))
      var hist = []
      try {
        hist = appt.get('reschedule_history') || []
      } catch (_) {}
      hist.push({ from: de, to: data + ' ' + hora, by: 'geovanna' })
      appt.set('reschedule_history', hist)
      $app.save(appt)
      registrarEventoStatus($app, apptId, 'remarcado', 'geovanna')
      return e.json(200, { ok: true, appointment_id: apptId, date: data, start_time: hora })
    } catch (err) {
      console.log('[connect/agenda] remarcar: ' + String(err && err.message ? err.message : err))
      return e.json(500, { ok: false, code: 'erro_gravar', message: 'Falha ao remarcar' })
    }
  },
  $apis.requireAuth(),
)

/* ======================================================================= */
/* POST /backend/v1/connect/agenda/cancelar                                 */
/* ======================================================================= */
routerAdd(
  'POST',
  '/backend/v1/connect/agenda/cancelar',
  function (e) {
    if (!e.auth?.id) return e.unauthorizedError('Autenticação necessária')
    var body = e.requestInfo().body || {}
    var simulacao = !!body.simulacao
    var apptId = String(body.appointment_id || '')
    var motivo = String(body.motivo || 'Cancelado pela paciente via Geovanna')

    if (!apptId) {
      return e.json(400, {
        ok: false,
        code: 'dados_invalidos',
        message: 'appointment_id é obrigatório',
      })
    }
    if (simulacao) {
      return e.json(200, {
        ok: true,
        simulacao: true,
        message: 'Simulação: cancelamento validado e NÃO gravado.',
      })
    }

    var appt = null
    try {
      appt = $app.findRecordById('appointments', apptId)
    } catch (_) {
      return e.json(404, {
        ok: false,
        code: 'nao_encontrado',
        message: 'Agendamento não encontrado',
      })
    }

    try {
      appt.set('status', 'cancelado')
      appt.set('canceled_reason', motivo)
      $app.save(appt)
      registrarEventoStatus($app, apptId, 'cancelado', 'geovanna')
      return e.json(200, { ok: true, appointment_id: apptId, status: 'cancelado' })
    } catch (err) {
      console.log('[connect/agenda] cancelar: ' + String(err && err.message ? err.message : err))
      return e.json(500, { ok: false, code: 'erro_gravar', message: 'Falha ao cancelar' })
    }
  },
  $apis.requireAuth(),
)
