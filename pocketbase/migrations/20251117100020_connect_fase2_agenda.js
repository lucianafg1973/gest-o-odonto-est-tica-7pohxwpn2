/**
 * LFG CONNECT FASE 2 — AGENDA DO SISTEMA (1/2)
 *
 * Aditiva e reversível:
 *  1) coleção connect_appointment_types — tipos de atendimento com duração,
 *     política de avaliação e sinal de agendamento automático (só avaliações
 *     têm auto_schedule=true);
 *  2) campos novos em appointments: origin (manual|geovanna), pending_payment
 *     (reserva pendente de confirmação de pagamento) e connect_type (tipo do
 *     Connect). NÃO cria unit nem patient_phone (não existem e não são usados);
 *  3) seed editável da agenda da Dra. Luciana Granja em connect_schedule_config
 *     (coleção que JÁ tem unit/professional/lunch/evaluation/timezone e os
 *     bloqueios block_start/block_end/block_reason — não existe coleção de
 *     blocos separada, e é por isso que o agente não pode ter connect_schedule
 *     _blocks como tool);
 *  4) seed dos 7 tipos de atendimento.
 *
 * Idempotente: cada bloco em try/catch, seguro em re-aplicação parcial.
 * Índice SOMENTE sobre colunas declaradas (a versão anterior indexava "code",
 * coluna que nunca existiu — causa do erro de migração).
 */
migrate(
  (app) => {
    /* ---- 1) connect_appointment_types --------------------------------- */
    try {
      app.findCollectionByNameOrId('connect_appointment_types')
      console.log('[connect-fase2] connect_appointment_types já existe')
    } catch (_) {
      const col = new Collection({
        type: 'base',
        name: 'connect_appointment_types',
        fields: [
          { name: 'clinic', type: 'text' },
          { name: 'label', type: 'text' },
          { name: 'duration_minutes', type: 'number', onlyInt: true },
          { name: 'auto_schedule', type: 'bool' },
          { name: 'requires_authorization', type: 'bool' },
          { name: 'evaluation_policy', type: 'select', values: ['gratuita', 'paga', 'cortesia'] },
          { name: 'evaluation_value', type: 'number' },
          { name: 'require_advance', type: 'bool' },
          { name: 'payment_terms', type: 'text' },
          { name: 'sort', type: 'number', onlyInt: true },
          { name: 'active', type: 'bool' },
          { name: 'notes', type: 'text' },
        ],
        indexes: [
          'CREATE INDEX idx_connect_appt_types_clinic ON connect_appointment_types (clinic)',
        ],
      })
      app.save(col)
      console.log('[connect-fase2] created connect_appointment_types')
    }

    /* ---- 2) campos novos em appointments (aditivos) -------------------- */
    const apptFields = [
      { name: 'origin', type: 'text' },
      { name: 'pending_payment', type: 'bool' },
      { name: 'connect_type', type: 'text' },
      {
        name: 'source_lead',
        type: 'relation',
        collectionId: app.findCollectionByNameOrId('leads').id,
      },
    ]
    try {
      const appts = app.findCollectionByNameOrId('appointments')
      let mudou = false
      for (const f of apptFields) {
        try {
          appts.fields.getByName(f.name)
        } catch (_) {
          appts.fields.add(new Field(f))
          mudou = true
        }
      }
      if (mudou) {
        app.save(appts)
        console.log('[connect-fase2] appointments: campos Connect adicionados')
      }
    } catch (err) {
      console.log('[connect-fase2] appointments: ' + String(err && err.message ? err.message : err))
    }

    /* ---- 3) seed da agenda da Dra. Luciana (editável na tela) ---------- */
    try {
      const existentes = app.findRecordsByFilter(
        'connect_schedule_config',
        "clinic = 'lfg'",
        'weekday',
        50,
        0,
      )
      if (existentes.length === 0) {
        const col = app.findCollectionByNameOrId('connect_schedule_config')
        const linhas = [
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
        for (const l of linhas) {
          const rec = new Record(col)
          rec.set('clinic', 'lfg')
          rec.set('unit', 'Tutti Belli — Balneário Camboriú/SC')
          rec.set('professional', 'Dra. Luciana Granja')
          rec.set('weekday', l.weekday)
          rec.set('start_time', l.start_time)
          rec.set('end_time', l.end_time)
          if (l.lunch_start) rec.set('lunch_start', l.lunch_start)
          if (l.lunch_end) rec.set('lunch_end', l.lunch_end)
          rec.set('evaluation_minutes', 60)
          rec.set('timezone', 'America/Sao_Paulo')
          app.save(rec)
        }
        console.log('[connect-fase2] connect_schedule_config semeada (3 dias)')
      }
    } catch (err) {
      console.log(
        '[connect-fase2] schedule seed: ' + String(err && err.message ? err.message : err),
      )
    }

    /* ---- 4) seed dos 7 tipos de atendimento --------------------------- */
    try {
      const existentes = app.findRecordsByFilter(
        'connect_appointment_types',
        "clinic = 'lfg'",
        'sort',
        50,
        0,
      )
      if (existentes.length === 0) {
        const col = app.findCollectionByNameOrId('connect_appointment_types')
        const tipos = [
          {
            label: 'Avaliação — Rinomodelação',
            dur: 60,
            auto: true,
            auth: false,
            pol: 'cortesia',
            val: 0,
            adv: false,
            terms: '',
            sort: 1,
          },
          {
            label: 'Avaliação — Harmonização Orofacial',
            dur: 60,
            auto: true,
            auth: false,
            pol: 'cortesia',
            val: 0,
            adv: false,
            terms: '',
            sort: 2,
          },
          {
            label: 'Avaliação — Cirúrgicos Faciais',
            dur: 60,
            auto: true,
            auth: false,
            pol: 'cortesia',
            val: 0,
            adv: false,
            terms: '',
            sort: 3,
          },
          {
            label: 'Avaliação — Odontológica',
            dur: 60,
            auto: true,
            auth: false,
            pol: 'cortesia',
            val: 0,
            adv: false,
            terms: '',
            sort: 4,
          },
          {
            label: 'Procedimento',
            dur: 90,
            auto: false,
            auth: true,
            pol: 'cortesia',
            val: 0,
            adv: false,
            terms: '',
            sort: 5,
          },
          {
            label: 'Retorno',
            dur: 30,
            auto: false,
            auth: true,
            pol: 'gratuita',
            val: 0,
            adv: false,
            terms: '',
            sort: 6,
          },
          {
            label: 'Pós-procedimento',
            dur: 30,
            auto: false,
            auth: true,
            pol: 'gratuita',
            val: 0,
            adv: false,
            terms: '',
            sort: 7,
          },
        ]
        for (const t of tipos) {
          const rec = new Record(col)
          rec.set('clinic', 'lfg')
          rec.set('label', t.label)
          rec.set('duration_minutes', t.dur)
          rec.set('auto_schedule', t.auto)
          rec.set('requires_authorization', t.auth)
          rec.set('evaluation_policy', t.pol)
          rec.set('evaluation_value', t.val)
          rec.set('require_advance', t.adv)
          rec.set('payment_terms', t.terms)
          rec.set('sort', t.sort)
          rec.set('active', true)
          app.save(rec)
        }
        console.log('[connect-fase2] 7 tipos de atendimento semeados')
      }
    } catch (err) {
      console.log('[connect-fase2] tipos seed: ' + String(err && err.message ? err.message : err))
    }
  },
  (app) => {
    // down — remove só o que esta migração criou.
    try {
      app.delete(app.findCollectionByNameOrId('connect_appointment_types'))
    } catch (_) {}
    try {
      const appts = app.findCollectionByNameOrId('appointments')
      let mudou = false
      for (const nome of ['origin', 'pending_payment', 'connect_type', 'source_lead']) {
        try {
          appts.fields.getByName(nome)
          appts.fields.removeByName(nome)
          mudou = true
        } catch (_) {}
      }
      if (mudou) app.save(appts)
    } catch (_) {}
    // schedule_config/tipos semeados ficam (dados editáveis da usuária).
  },
)
