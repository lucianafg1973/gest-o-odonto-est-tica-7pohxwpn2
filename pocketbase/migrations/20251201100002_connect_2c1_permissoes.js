/**
 * LFG CLINIC — FASE 2C.1: PERMISSÕES DA DISPONIBILIDADE (API rules) — v2
 *
 * CORRETIVA da 20251201100001 (que não teve efeito: na JSVM as propriedades
 * das regras são listRule/viewRule/createRule/updateRule/deleteRule, não
 * list/view/…; e professional em connect_schedule_config é TEXTO, sem relação
 * navegável em regras).
 *
 * Modelo de permissão (mesmo do hook connect_disponibilidade.js):
 *   - A clínica do usuário vem de users.clinic (campo adicionado aqui,
 *     semeado com a clínica padrão 'lfg' — o sistema tem uma clínica por
 *     instância; o valor fica no registro para o isolamento funcionar).
 *   - admin (users.role = 'admin') gerencia a disponibilidade de TODOS os
 *     profissionais da PRÓPRIA clínica;
 *   - profissional autorizado gerencia APENAS a própria — a ligação
 *     profissional↔usuário é conferida pelo hook (campo professional é texto,
 *     sem relação navegável em regras); na UI, o modo "Meus horários" só
 *     aparece quando há profissional com user = usuário logado.
 *   - update/delete continuam autenticados e são validados FINAMENTE pelo
 *     hook, que cancela operações sem permissão (API rules não resolvem isso).
 */
migrate(
  (app) => {
    const CLINIC = 'lfg'

    // ---- 1) users.clinic (isolamento por clínica) ----
    try {
      const users = app.findCollectionByNameOrId('users')
      let temClinic = false
      try {
        temClinic = !!users.fields.getByName('clinic')
      } catch (_) {}
      if (!temClinic) {
        users.fields.add(new TextField({ name: 'clinic' }))
        app.save(users)
        console.log('[2c1-perms] campo users.clinic adicionado')
      }
      // semeia a clínica dos usuários existentes (idempotente)
      const semClinic = app.findRecordsByFilter('users', 'clinic = ""', 'created', 500, 0)
      for (let i = 0; i < semClinic.length; i++) {
        semClinic[i].set('clinic', CLINIC)
        app.save(semClinic[i])
      }
      if (semClinic.length)
        console.log('[2c1-perms] clinic semeada em ' + semClinic.length + ' usuário(s)')
    } catch (err) {
      console.log('[2c1-perms] users: ' + String(err && err.message ? err.message : err))
    }

    // ---- 2) API rules de connect_schedule_config ----
    const regraLeitura =
      "@request.auth.id != '' && @request.auth.clinic = clinic && " +
      "(@request.auth.role = 'admin' || @request.auth.id != '')"

    try {
      const col = app.findCollectionByNameOrId('connect_schedule_config')
      const regras = {
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule:
          "@request.auth.id != '' && @request.auth.clinic = clinic && " +
          "@request.auth.role = 'admin'",
        // update/delete: validação fina no hook connect_disponibilidade.js
        // (admin da clínica OU dono do profissional)
        updateRule: "@request.auth.id != '' && @request.auth.clinic = clinic",
        deleteRule: "@request.auth.id != '' && @request.auth.clinic = clinic",
      }
      let mudou = false
      for (const k of Object.keys(regras)) {
        if (String(col[k] || '') !== regras[k]) {
          col[k] = regras[k]
          mudou = true
        }
      }
      if (mudou) {
        app.save(col)
        console.log('[2c1-perms] API rules de connect_schedule_config atualizadas')
      }
    } catch (err) {
      console.log(
        '[2c1-perms] connect_schedule_config: ' + String(err && err.message ? err.message : err),
      )
    }
  },
  (app) => {
    // DOWN: volta às regras amplas anteriores (não destrói dados).
    try {
      const col = app.findCollectionByNameOrId('connect_schedule_config')
      col.listRule = '@request.auth.id != ""'
      col.viewRule = '@request.auth.id != ""'
      col.createRule = '@request.auth.id != ""'
      col.updateRule = '@request.auth.id != ""'
      col.deleteRule = '@request.auth.id != ""'
      app.save(col)
    } catch (_) {}
  },
)
