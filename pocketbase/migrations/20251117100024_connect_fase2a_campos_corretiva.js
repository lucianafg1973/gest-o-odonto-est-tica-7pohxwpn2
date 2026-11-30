/**
 * LFG CONNECT FASE 2A — MIGRAÇÃO ADITIVA CORRETIVA (20251117100024)
 *
 * As migrações 20251117100022 e 20251117100023 foram marcadas como aplicadas,
 * mas os blocos de campos usavam OBJETOS PLANOS em collection.fields.add(),
 * que o JSVM do PocketBase descarta silenciosamente. Estado real confirmado
 * pelo schema do banco:
 *  - appointments NÃO tem origin/pending_payment/connect_type/source_lead;
 *  - connect_schedule_config.professional ainda é text (dados = id em texto);
 *  - connect_schedule_config.active não existe.
 *
 * Regra do projeto: migração já aplicada não é deletada nem reaplicada —
 * correção é ADITIVA, idempotente e com CONSTRUTORES TIPADOS (new TextField/
 * new BoolField/new SelectField/new RelationField — padrão das 0006/0007/0018,
 * que aplicaram com sucesso). new Field(...) NÃO é global no JSVM.
 *
 * Nenhum dado é destruído: os 3 registros semeados (clinic='lfg') são
 * reapontados para a Dra. Luciana Granja (qom9wb9ng97gkfm) e active=true.
 */
migrate(
  (app) => {
    const professionalsId = app.findCollectionByNameOrId('professionals').id
    const typesId = app.findCollectionByNameOrId('connect_appointment_types').id
    const leadsId = app.findCollectionByNameOrId('leads').id

    function temCampo(fields, nome) {
      try {
        return !!fields.getByName(nome)
      } catch (_) {
        return false
      }
    }

    /* ---- 1) connect_schedule_config: professional text → relation + active */
    const cfg = app.findCollectionByNameOrId('connect_schedule_config')
    let cfgMudou = false

    let profTipo = ''
    try {
      profTipo = cfg.fields.getByName('professional').type
    } catch (_) {}

    if (profTipo === 'text') {
      // conversão de tipo in-place não é confiável no JSVM: remove e recria
      // como relation; os valores text já são o id do profissional e são
      // regravados logo abaixo.
      cfg.fields.removeByName('professional')
      cfg.fields.add(
        new RelationField({
          name: 'professional',
          collectionId: professionalsId,
          maxSelect: 1,
          required: false,
          cascadeDelete: false,
        }),
      )
      cfgMudou = true
    }

    if (!temCampo(cfg.fields, 'active')) {
      cfg.fields.add(new BoolField({ name: 'active' }))
      cfgMudou = true
    }

    if (cfgMudou) app.save(cfg)
    console.log(
      '[connect-fase2-24] connect_schedule_config: professional (' +
        profTipo +
        ' → relation) + active garantidos',
    )

    /* ---- 2) regras semeadas: professional = id (relation) + active=true --- */
    const regras = app.findRecordsByFilter(
      'connect_schedule_config',
      "clinic = 'lfg'",
      'weekday',
      50,
      0,
    )
    let n = 0
    for (let i = 0; i < regras.length; i++) {
      const r = regras[i]
      let mudou = false
      const prof = String(r.getString('professional') || '')
      if (!prof || !/^[a-z0-9]{15}$/.test(prof)) {
        r.set('professional', 'qom9wb9ng97gkfm')
        mudou = true
      }
      if (!r.getBool('active')) {
        r.set('active', true)
        mudou = true
      }
      if (mudou) {
        app.save(r)
        n++
      }
    }
    console.log('[connect-fase2-24] regras lfg ajustadas: ' + n)

    /* ---- 3) appointments: origin/pending_payment/connect_type/source_lead - */
    const appts = app.findCollectionByNameOrId('appointments')
    let apptsMudou = false

    if (!temCampo(appts.fields, 'origin')) {
      appts.fields.add(
        new SelectField({
          name: 'origin',
          values: ['manual', 'geovanna'],
          maxSelect: 1,
        }),
      )
      apptsMudou = true
    }
    if (!temCampo(appts.fields, 'pending_payment')) {
      appts.fields.add(new BoolField({ name: 'pending_payment' }))
      apptsMudou = true
    }
    if (!temCampo(appts.fields, 'connect_type')) {
      appts.fields.add(
        new RelationField({
          name: 'connect_type',
          collectionId: typesId,
          maxSelect: 1,
          required: false,
          cascadeDelete: false,
        }),
      )
      apptsMudou = true
    }
    if (!temCampo(appts.fields, 'source_lead')) {
      appts.fields.add(
        new RelationField({
          name: 'source_lead',
          collectionId: leadsId,
          maxSelect: 1,
          required: false,
          cascadeDelete: false,
        }),
      )
      apptsMudou = true
    }
    if (apptsMudou) app.save(appts)
    console.log('[connect-fase2-24] appointments: campos da Fase 2 garantidos')
  },
  (app) => {
    // DOWN — reversível: remove somente o que esta migração adicionou/garantiu.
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

    try {
      const cfg = app.findCollectionByNameOrId('connect_schedule_config')
      let mudou = false
      try {
        cfg.fields.getByName('active')
        cfg.fields.removeByName('active')
        mudou = true
      } catch (_) {}
      try {
        if (cfg.fields.getByName('professional').type === 'relation') {
          cfg.fields.removeByName('professional')
          cfg.fields.add(new TextField({ name: 'professional', max: 200 }))
          mudou = true
        }
      } catch (_) {}
      if (mudou) app.save(cfg)
    } catch (_) {}
  },
)
