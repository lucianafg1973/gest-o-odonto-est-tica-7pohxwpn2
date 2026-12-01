/**
 * LFG CLINIC — FASE 2C.1: DISPONIBILIDADE INDIVIDUAL DOS PROFISSIONAIS
 *
 * Migração ADITIVA e idempotente (pode rodar de novo sem duplicar nada):
 *  1) users.role (text) — "admin" gerencia a disponibilidade de todos;
 *     o 1º usuário existente é semeado como admin (a proprietária).
 *  2) connect_schedule_config.effective_from (date) — início da vigência dos
 *     horários habituais (linhas de exceção/bloqueio não são afetadas).
 *  3) Regra delete de connect_schedule_config vira autenticada — a exclusão de
 *     linhas de expediente reconfiguradas é validada pelo hook
 *     connect_disponibilidade.js (admin ou dono do profissional).
 *
 * A modelagem de MÚLTIPLOS PERÍODOS por dia NÃO exige campo novo: continua
 * sendo UMA linha de connect_schedule_config por período (weekday + start/end +
 * lunch_start/lunch_end + active=true), do jeito que o hook connect_agenda.js
 * já lê. Fase 2C.2 (exceções/bloqueios/férias) estende por aí.
 */
migrate(
  (app) => {
    // ---- 1) users.role ----
    try {
      const users = app.findCollectionByNameOrId('users')
      let temRole = false
      try {
        temRole = !!users.fields.getByName('role')
      } catch (_) {}
      if (!temRole) {
        users.fields.add(new TextField({ name: 'role' }))
        app.save(users)
        console.log('[2c1] campo users.role adicionado')
      }
    } catch (err) {
      console.log('[2c1] users: ' + String(err && err.message ? err.message : err))
    }

    // Semeia o primeiro usuário como admin (só se não existir nenhum admin).
    try {
      let admins = []
      try {
        admins = app.findRecordsByFilter('users', "role = 'admin'", 'created', 1, 0)
      } catch (_) {}
      if (!admins.length) {
        const primeiro = app.findRecordsByFilter('users', 'id != ""', 'created', 1, 0)
        if (primeiro.length) {
          primeiro[0].set('role', 'admin')
          app.save(primeiro[0])
          console.log('[2c1] primeiro usuário semeado como admin')
        }
      }
    } catch (err) {
      console.log('[2c1] seed admin: ' + String(err && err.message ? err.message : err))
    }

    // ---- 2) connect_schedule_config.effective_from ----
    try {
      const col = app.findCollectionByNameOrId('connect_schedule_config')
      let temEf = false
      try {
        temEf = !!col.fields.getByName('effective_from')
      } catch (_) {}
      if (!temEf) {
        col.fields.add(new DateField({ name: 'effective_from' }))
        app.save(col)
        console.log('[2c1] campo connect_schedule_config.effective_from adicionado')
      }
    } catch (err) {
      console.log('[2c1] schedule_config: ' + String(err && err.message ? err.message : err))
    }

    // ---- 3) delete autenticado (validação fina no hook) ----
    try {
      const col = app.findCollectionByNameOrId('connect_schedule_config')
      if (String(col.deleteRule || '') !== '@request.auth.id != ""') {
        col.deleteRule = '@request.auth.id != ""'
        app.save(col)
        console.log('[2c1] deleteRule de connect_schedule_config atualizada')
      }
    } catch (err) {
      console.log('[2c1] deleteRule: ' + String(err && err.message ? err.message : err))
    }
  },
  (app) => {
    // DOWN: remove os campos adicionados (role permanece para não travar acesso;
    // a semeadura de admin não é revertida — mudança de conteúdo, não de schema).
    try {
      const col = app.findCollectionByNameOrId('connect_schedule_config')
      let temEf = false
      try {
        temEf = !!col.fields.getByName('effective_from')
      } catch (_) {}
      if (temEf) {
        col.fields.removeByName('effective_from')
        app.save(col)
      }
    } catch (_) {}
    try {
      const users = app.findCollectionByNameOrId('users')
      let temRole = false
      try {
        temRole = !!users.fields.getByName('role')
      } catch (_) {}
      if (temRole) {
        users.fields.removeByName('role')
        app.save(users)
      }
    } catch (_) {}
  },
)
