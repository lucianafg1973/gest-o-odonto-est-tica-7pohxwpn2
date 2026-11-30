/**
 * LFG CONNECT FASE 2 — MIGRAÇÃO ADITIVA CORRETIVA (20251117100023)
 *
 * Converte connect_schedule_config.professional de text → relation→professionals
 * (a migração 22 rodou ANTES da correção de campos e a conversão de tipo não
 * ficou aplicada — aqui ela é garantida, idempotente), adiciona o campo
 * active (bool) e garante os 4 campos da Fase 2 em appointments:
 * origin, pending_payment, connect_type (relation), source_lead (relation).
 *
 * Tudo aditivo e reversível; `new Field(...)` não é global no JSVM — usa-se
 * objetos planos em collection.fields.add(), padrão já comprovado (0008/0011).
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

    /* ---- 1) connect_schedule_config: professional text → relation ------- */
    try {
      const cfg = app.findCollectionByNameOrId('connect_schedule_config')
      let mudou = false

      // active (bool) — primeiro o campo (a conversão de tipo vem depois)
      let temActive = false
      try {
        cfg.fields.getByName('active')
        temActive = true
      } catch (_) {}
      if (!temActive) {
        cfg.fields.add({ type: 'bool', name: 'active' })
        mudou = true
      }

      // professional: text → relation→professionals
      let profTipo = ''
      try {
        profTipo = cfg.fields.getByName('professional').type
      } catch (_) {}
      if (profTipo === 'text' && professionalsId) {
        const f = cfg.fields.getByName('professional')
        f.type = 'relation'
        f.collectionId = professionalsId
        f.maxSelect = 1
        f.required = false
        mudou = true
      }

      if (mudou) app.save(cfg)
      console.log(
        '[connect-fase2-23] connect_schedule_config: active garantido + professional → relation (' +
          profTipo +
          ' → ' +
          (profTipo === 'text' ? 'relation' : profTipo) +
          ')',
      )
    } catch (err) {
      console.log(
        '[connect-fase2-23] connect_schedule_config: ' +
          String(err && err.message ? err.message : err),
      )
    }

    /* ---- 2) regras semeadas → Dra. Luciana (relation id) + active=true -- */
    try {
      const regras = app.findRecordsByFilter(
        'connect_schedule_config',
        "clinic = 'lfg'",
        'weekday',
        50,
        0,
      )
      let n = 0
      for (let i = 0; i < regras.length; i++) {
        let mudou = false
        const prof = regras[i].getString('professional')
        if (!prof || prof === 'Dra. Luciana Granja' || !/^[a-z0-9]{15}$/.test(prof)) {
          try {
            regras[i].set('professional', 'qom9wb9ng97gkfm')
            mudou = true
          } catch (_) {}
        }
        try {
          if (!regras[i].getBool('active')) {
            regras[i].set('active', true)
            mudou = true
          }
        } catch (_) {}
        if (mudou) {
          app.save(regras[i])
          n++
        }
      }
      console.log('[connect-fase2-23] regras lfg ajustadas: ' + n)
    } catch (err) {
      console.log(
        '[connect-fase2-23] seed regras: ' + String(err && err.message ? err.message : err),
      )
    }

    /* ---- 3) appointments: garantir os 4 campos da Fase 2 ----------------- */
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

      let mudou = false
      if (!temCampo('origin')) {
        appts.fields.add({
          type: 'select',
          name: 'origin',
          values: ['manual', 'geovanna'],
          maxSelect: 1,
        })
        mudou = true
      }
      if (!temCampo('pending_payment')) {
        appts.fields.add({ type: 'bool', name: 'pending_payment' })
        mudou = true
      }
      if (!temCampo('connect_type') && typesId) {
        appts.fields.add({
          type: 'relation',
          name: 'connect_type',
          collectionId: typesId,
          maxSelect: 1,
        })
        mudou = true
      }
      if (!temCampo('source_lead') && leadsId) {
        appts.fields.add({
          type: 'relation',
          name: 'source_lead',
          collectionId: leadsId,
          maxSelect: 1,
        })
        mudou = true
      }
      if (mudou) app.save(appts)
      console.log('[connect-fase2-23] appointments: campos Fase 2 garantidos')
    } catch (err) {
      console.log(
        '[connect-fase2-23] appointments: ' + String(err && err.message ? err.message : err),
      )
    }
  },
  (app) => {
    // DOWN — reversível: remove o que esta migração adicionou.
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
          const f = cfg.fields.getByName('professional')
          f.type = 'text'
          f.collectionId = ''
          f.maxSelect = 0
          mudou = true
        }
      } catch (_) {}
      if (mudou) app.save(cfg)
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
  },
)
