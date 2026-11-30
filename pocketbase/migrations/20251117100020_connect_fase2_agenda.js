/**
 * LFG CONNECT AI — Fase 2 (1/2): AGENDA DO SISTEMA
 *
 * A Geovanna passa a agendar na agenda INTERNA (coleção appointments) — SEM
 * Google Calendar (decisão da usuária), SEM WhatsApp, SEM Fase 3.
 *
 * O que cria (TUDO ADITIVO E REVERSÍVEL):
 *  1. connect_appointment_types — tipos de atendimento com duração e regras
 *     (auto_schedule = somente avaliações podem ser agendadas pela Geovanna),
 *     já semeada com os 7 tipos pedidos.
 *  2. connect_schedule_blocks — bloqueios, férias/viagens/feriados e horários
 *     excepcionais por unidade/profissional.
 *  3. connect_appointment_policies — políticas de avaliação (gratuita, paga,
 *     cortesia, valor, desconto, pagamento antecipado), prazo de confirmação e
 *     reserva temporária (estrutura pronta para lembretes futuros, sem envio).
 *  4. appointments ganha 4 campos novos: origin (manual|geovanna),
 *     source_lead (relation→leads, não duplica nem converte lead),
 *     connect_type (relation→connect_appointment_types) e pending_payment
 *     (reserva pendente de confirmação manual quando a política é antecipada).
 *  5. connect_schedule_config semeada com os horários reais da Dra. Luciana
 *     Granja / unidade Tutti Belli — Balneário Camboriú/SC (ter/qui 9h–18h com
 *     almoço 12h–13h, sex 14h–18h; seg/qua/sáb/dom indisponíveis — ausência de
 *     linha = dia indisponível), duração de avaliação 60 min, fuso
 *     America/Sao_Paulo.
 *
 * down: apaga as 3 coleções novas, remove os 4 campos de appointments e remove
 * as linhas de agenda semeadas. Nunca deleta migração já aplicada.
 */
migrate(
  (app) => {
    /* ---------- 1. connect_appointment_types ---------- */
    let tipos = null
    try {
      tipos = app.findCollectionByNameOrId('connect_appointment_types')
    } catch (_) {
      tipos = null
    }
    if (!tipos) {
      tipos = new Collection({
        name: 'connect_appointment_types',
        type: 'base',
        fields: [
          new TextField({ name: 'clinic' }),
          new TextField({ name: 'code' }),
          new TextField({ name: 'label' }),
          new NumberField({ name: 'duration_minutes', onlyInt: true, min: 5 }),
          new BoolField({ name: 'auto_schedule' }),
          new BoolField({ name: 'active' }),
          new NumberField({ name: 'sort', onlyInt: true }),
          new TextField({ name: 'notes' }),
          new AutodateField({ name: 'created', onCreate: true }),
          new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }),
        ],
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
      })
      tipos.addIndex('idx_connect_appt_types_code', false, 'code')
      app.save(tipos)
      console.log('[connect fase2] coleção connect_appointment_types criada')
    }

    const TIPOS = [
      ['avaliacao_rinomodelacao', 'Avaliação de Rinomodelação', 60, true, 1],
      ['avaliacao_harmonizacao', 'Avaliação de Harmonização Orofacial', 60, true, 2],
      ['avaliacao_cirurgica_facial', 'Avaliação de Procedimentos Cirúrgicos Faciais', 60, true, 3],
      ['avaliacao_odontologica', 'Avaliação Odontológica', 60, true, 4],
      ['procedimento', 'Procedimento', 60, false, 5],
      ['retorno', 'Retorno', 30, false, 6],
      ['pos_procedimento', 'Acompanhamento Pós-Procedimento', 30, false, 7],
    ]
    try {
      const colTipos = app.findCollectionByNameOrId('connect_appointment_types')
      for (const t of TIPOS) {
        const existente = app.findFirstRecordByFilter(
          'connect_appointment_types',
          "code = '" + t[0] + "'",
        )
        if (existente) continue
        const rec = new Record(colTipos)
        rec.set('clinic', 'lfg')
        rec.set('code', t[0])
        rec.set('label', t[1])
        rec.set('duration_minutes', t[2])
        rec.set('auto_schedule', t[3])
        rec.set('active', true)
        rec.set('sort', t[4])
        app.save(rec)
      }
      console.log('[connect fase2] tipos de atendimento semeados')
    } catch (err) {
      console.log('[connect fase2] seed tipos: ' + String(err && err.message ? err.message : err))
    }

    /* ---------- 2. connect_schedule_blocks ---------- */
    let blocos = null
    try {
      blocos = app.findCollectionByNameOrId('connect_schedule_blocks')
    } catch (_) {
      blocos = null
    }
    if (!blocos) {
      const profId = app.findCollectionByNameOrId('professionals').id
      blocos = new Collection({
        name: 'connect_schedule_blocks',
        type: 'base',
        fields: [
          new TextField({ name: 'clinic' }),
          new TextField({ name: 'unit' }),
          new RelationField({ name: 'professional', collectionId: profId, maxSelect: 1 }),
          new SelectField({
            name: 'kind',
            values: ['bloqueio', 'ferias', 'viagem', 'feriado', 'horario_excepcional'],
            maxSelect: 1,
          }),
          new DateField({ name: 'date_start' }),
          new DateField({ name: 'date_end' }),
          new TextField({ name: 'start_time' }),
          new TextField({ name: 'end_time' }),
          new TextField({ name: 'reason' }),
          new BoolField({ name: 'active' }),
          new AutodateField({ name: 'created', onCreate: true }),
          new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }),
        ],
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
      })
      blocos.addIndex('idx_connect_sched_blocks_start', false, 'date_start')
      app.save(blocos)
      console.log('[connect fase2] coleção connect_schedule_blocks criada')
    }

    /* ---------- 3. connect_appointment_policies ---------- */
    let politicas = null
    try {
      politicas = app.findCollectionByNameOrId('connect_appointment_policies')
    } catch (_) {
      politicas = null
    }
    if (!politicas) {
      const tipoId = app.findCollectionByNameOrId('connect_appointment_types').id
      const procId = app.findCollectionByNameOrId('procedures').id
      politicas = new Collection({
        name: 'connect_appointment_policies',
        type: 'base',
        fields: [
          new TextField({ name: 'clinic' }),
          new TextField({ name: 'unit' }),
          new RelationField({ name: 'appointment_type', collectionId: tipoId, maxSelect: 1 }),
          new RelationField({ name: 'procedure', collectionId: procId, maxSelect: 1 }),
          new TextField({ name: 'campaign' }),
          new SelectField({
            name: 'mode',
            values: ['gratuita', 'paga', 'cortesia', 'valor', 'desconto', 'antecipado'],
            maxSelect: 1,
          }),
          new NumberField({ name: 'value' }),
          new NumberField({ name: 'discount_percent' }),
          new NumberField({ name: 'confirmation_hours', onlyInt: true }),
          new NumberField({ name: 'temp_hold_minutes', onlyInt: true }),
          new BoolField({ name: 'active' }),
          new TextField({ name: 'notes' }),
          new AutodateField({ name: 'created', onCreate: true }),
          new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }),
        ],
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
      })
      politicas.addIndex('idx_connect_appt_pol_type', false, 'appointment_type')
      app.save(politicas)
      console.log('[connect fase2] coleção connect_appointment_policies criada')
    }

    /* ---------- 4. Novos campos em appointments ---------- */
    const apptCol = app.findCollectionByNameOrId('appointments')
    const leadId = app.findCollectionByNameOrId('leads').id
    const tipoIdRef = app.findCollectionByNameOrId('connect_appointment_types').id

    if (!apptCol.fields.getByName('origin')) {
      apptCol.fields.add(
        new SelectField({ name: 'origin', values: ['manual', 'geovanna'], maxSelect: 1 }),
      )
    }
    if (!apptCol.fields.getByName('source_lead')) {
      apptCol.fields.add(
        new RelationField({ name: 'source_lead', collectionId: leadId, maxSelect: 1 }),
      )
    }
    if (!apptCol.fields.getByName('connect_type')) {
      apptCol.fields.add(
        new RelationField({ name: 'connect_type', collectionId: tipoIdRef, maxSelect: 1 }),
      )
    }
    if (!apptCol.fields.getByName('pending_payment')) {
      apptCol.fields.add(new BoolField({ name: 'pending_payment' }))
    }
    app.save(apptCol)
    try {
      app
        .db()
        .newQuery("UPDATE appointments SET origin = 'manual' WHERE origin IS NULL OR origin = ''")
        .execute()
    } catch (err) {
      console.log(
        '[connect fase2] backfill origin: ' + String(err && err.message ? err.message : err),
      )
    }

    /* ---------- 5. Horários reais da Dra. Luciana (Tutti Belli) ---------- */
    let profLuciana = ''
    try {
      const p = app.findFirstRecordByFilter('professionals', "name ~ 'Luciana'")
      if (p) profLuciana = p.id
    } catch (_) {}

    const UNIT = 'Tutti Belli — Balneário Camboriú/SC'
    const HORARIOS = [
      {
        weekday: 2,
        start_time: '09:00',
        end_time: '18:00',
        lunch_start: '12:00',
        lunch_end: '13:00',
      },
      {
        weekday: 4,
        start_time: '09:00',
        end_time: '18:00',
        lunch_start: '12:00',
        lunch_end: '13:00',
      },
      { weekday: 5, start_time: '14:00', end_time: '18:00', lunch_start: '', lunch_end: '' },
    ]
    try {
      const colCfg = app.findCollectionByNameOrId('connect_schedule_config')
      for (const h of HORARIOS) {
        const existente = app.findFirstRecordByFilter(
          'connect_schedule_config',
          'weekday = ' + h.weekday + " && unit = '" + UNIT + "'",
        )
        if (existente) continue
        const rec = new Record(colCfg)
        rec.set('clinic', 'lfg')
        rec.set('unit', UNIT)
        rec.set('professional', profLuciana)
        rec.set('weekday', h.weekday)
        rec.set('start_time', h.start_time)
        rec.set('end_time', h.end_time)
        rec.set('lunch_start', h.lunch_start)
        rec.set('lunch_end', h.lunch_end)
        rec.set('evaluation_minutes', 60)
        rec.set('timezone', 'America/Sao_Paulo')
        app.save(rec)
      }
      console.log(
        '[connect fase2] horários da Dra. Luciana semeados (ter/qui 9-18 almoço 12-13, sex 14-18)',
      )
    } catch (err) {
      console.log(
        '[connect fase2] seed horários: ' + String(err && err.message ? err.message : err),
      )
    }
  },
  (app) => {
    /* ---------- down: reverso limpo ---------- */
    try {
      const col = app.findCollectionByNameOrId('connect_appointment_policies')
      app.delete(col)
    } catch (err) {
      console.log(
        '[connect fase2 down] policies: ' + String(err && err.message ? err.message : err),
      )
    }
    try {
      const col = app.findCollectionByNameOrId('connect_schedule_blocks')
      app.delete(col)
    } catch (err) {
      console.log('[connect fase2 down] blocks: ' + String(err && err.message ? err.message : err))
    }
    try {
      const col = app.findCollectionByNameOrId('connect_appointment_types')
      app.delete(col)
    } catch (err) {
      console.log('[connect fase2 down] types: ' + String(err && err.message ? err.message : err))
    }
    try {
      const apptCol = app.findCollectionByNameOrId('appointments')
      let mudou = false
      for (const f of ['pending_payment', 'connect_type', 'source_lead', 'origin']) {
        const field = apptCol.fields.getByName(f)
        if (field) {
          apptCol.fields.removeByName(f)
          mudou = true
        }
      }
      if (mudou) app.save(apptCol)
    } catch (err) {
      console.log(
        '[connect fase2 down] appointments: ' + String(err && err.message ? err.message : err),
      )
    }
    try {
      const lista = app.findRecordsByFilter(
        'connect_schedule_config',
        "unit = 'Tutti Belli — Balneário Camboriú/SC' && clinic = 'lfg'",
        '',
        50,
        0,
      )
      for (const rec of lista) app.delete(rec)
    } catch (err) {
      console.log(
        '[connect fase2 down] schedule_config: ' + String(err && err.message ? err.message : err),
      )
    }
    console.log('[connect fase2 down] reverso concluído')
  },
)
