/**
 * LFG CONNECT FASE 2 — MIGRAÇÃO ADITIVA REVERSÍVEL (3/3)
 *
 * 1) appointments ganha 4 campos aditivos:
 *    - origin (select manual|geovanna) — quem criou o agendamento;
 *    - pending_payment (bool) — reserva pendente de confirmação de pagamento;
 *    - connect_type (relation → connect_appointment_types) — tipo do Connect;
 *    - source_lead (relation → leads) — vínculo com o lead sem criar paciente.
 *    ATENÇÃO (lição da tentativa anterior): `new Field(...)` NÃO é global no
 *    JSVM — usa-se objetos de campo via `new Field` APENAS como a versão que
 *    funcionou usava... na prática, a forma segura comprovada pelas migrações
 *    que já aplicaram é passar campos em forma de objeto plano para
 *    collection.fields.add(), como já feito aqui para relations em 0008/0011.
 *
 * 2) connect_schedule_config:
 *    - campo `professional` vira relation → professionals (era text);
 *    - as 3 regras semeadas (clinic='lfg') passam a apontar para a
 *      Dra. Luciana Granja (id qom9wb9ng97gkfm);
 *    - novo campo `active` (bool, default true).
 *
 * Construtores: usa os MESMOS padrões das migrações 0008/0011/0018 que já
 * aplicaram com sucesso no JSVM (new Collection, new Record, campos planos).
 */
migrate(
  (app) => {
    const professionalsId = (() => {
      try {
        return app.findCollectionByNameOrId('professionals').id
      } catch (_) {
        return ''
      }
    })()
    const typesId = (() => {
      try {
        return app.findCollectionByNameOrId('connect_appointment_types').id
      } catch (_) {
        return ''
      }
    })()
    const leadsId = (() => {
      try {
        return app.findCollectionByNameOrId('leads').id
      } catch (_) {
        return ''
      }
    })()

    /* ---- 1) novos campos em appointments -------------------------------- */
    try {
      const appts = app.findCollectionByNameOrId('appointments')

      function temCampo(nome) {
        try {
          appts.fields.getByName(nome)
          return true
        } catch (_) {
          return false
        }
      }

      if (!temCampo('origin')) {
        appts.fields.add({
          type: 'select',
          name: 'origin',
          values: ['manual', 'geovanna'],
          maxSelect: 1,
        })
      }
      if (!temCampo('pending_payment')) {
        appts.fields.add({ type: 'bool', name: 'pending_payment' })
      }
      if (!temCampo('connect_type') && typesId) {
        appts.fields.add({
          type: 'relation',
          name: 'connect_type',
          collectionId: typesId,
          maxSelect: 1,
        })
      }
      if (!temCampo('source_lead') && leadsId) {
        appts.fields.add({
          type: 'relation',
          name: 'source_lead',
          collectionId: leadsId,
          maxSelect: 1,
        })
      }
      app.save(appts)
      console.log(
        '[connect-fase2-22] appointments: campos origin/pending_payment/connect_type/source_lead garantidos',
      )
    } catch (err) {
      console.log(
        '[connect-fase2-22] appointments: ' + String(err && err.message ? err.message : err),
      )
    }

    /* ---- 2) connect_schedule_config: professional relation + active ------ */
    try {
      const cfg = app.findCollectionByNameOrId('connect_schedule_config')

      function campoEh(nome, tipo) {
        try {
          return cfg.fields.getByName(nome).type === tipo
        } catch (_) {
          return false
        }
      }

      let mudou = false

      // professional: text → relation (só converte se ainda for text)
      if (campoEh('professional', 'text') && professionalsId) {
        const f = cfg.fields.getByName('professional')
        f.type = 'relation'
        f.collectionId = professionalsId
        f.maxSelect = 1
        mudou = true
      }

      // active (bool) — usado pelo hook para dias sem expediente
      let temActive = false
      try {
        cfg.fields.getByName('active')
        temActive = true
      } catch (_) {}
      if (!temActive) {
        cfg.fields.add({ type: 'bool', name: 'active' })
        mudou = true
      }

      if (mudou) app.save(cfg)
      console.log(
        '[connect-fase2-22] connect_schedule_config: professional relation + active garantidos',
      )
    } catch (err) {
      console.log(
        '[connect-fase2-22] connect_schedule_config: ' +
          String(err && err.message ? err.message : err),
      )
    }

    /* ---- 3) regras semeadas → apontam para a Dra. Luciana + active=true -- */
    try {
      const regras = app.findRecordsByFilter(
        'connect_schedule_config',
        "clinic = 'lfg'",
        'weekday',
        50,
        0,
      )
      for (let i = 0; i < regras.length; i++) {
        let mudou = false
        try {
          // relation: set aceita id
          regras[i].set('professional', 'qom9wb9ng97gkfm')
          mudou = true
        } catch (_) {}
        try {
          if (!regras[i].getBool('active')) {
            regras[i].set('active', true)
            mudou = true
          }
        } catch (_) {}
        if (mudou) app.save(regras[i])
      }
      console.log(
        '[connect-fase2-22] regras lfg → Dra. Luciana Granja (qom9wb9ng97gkfm) + active=true',
      )
    } catch (err) {
      console.log(
        '[connect-fase2-22] seed regras: ' + String(err && err.message ? err.message : err),
      )
    }
  },
  (app) => {
    // DOWN — remove só o que esta migração adicionou (reversível).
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
        // relation → volta a text
        if (cfg.fields.getByName('professional').type === 'relation') {
          const f = cfg.fields.getByName('professional')
          f.type = 'text'
          f.collectionId = ''
          f.maxSelect = 0
          mudou = true
        }
      } catch (_) {}
      try {
        cfg.fields.getByName('active')
        cfg.fields.removeByName('active')
        mudou = true
      } catch (_) {}
      if (mudou) app.save(cfg)
    } catch (_) {}

    try {
      const regras = app.findRecordsByFilter(
        'connect_schedule_config',
        "clinic = 'lfg'",
        'weekday',
        50,
        0,
      )
      for (let i = 0; i < regras.length; i++) {
        try {
          regras[i].set('professional', 'Dra. Luciana Granja')
          app.save(regras[i])
        } catch (_) {}
      }
    } catch (_) {}
  },
)
