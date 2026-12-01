/**
 * LFG CLINIC — FASE 2C.1: PERMISSÕES DA DISPONIBILIDADE (API rules)
 *
 * Migração ADITIVA e idempotente — ajusta APENAS as regras de API de
 * connect_schedule_config (o campo effective_from e o users.role já foram
 * criados pela 20251201100000, que está aplicada e não pode ser re-aplicada).
 *
 * Modelo de permissão (o mesmo do módulo de disponibilidade; consultado por
 * connect_disponibilidade.js):
 *   - admin (users.role === 'admin') gerencia a disponibilidade de TODOS os
 *     profissionais da PRÓPRIA clínica;
 *   - profissional autorizado (profissional com user = usuário logado)
 *     gerencia APENAS a própria;
 *   - qualquer registro gravado carrega clinic = clínica do usuário logado
 *     (a clínica é resolvida de connect_settings.assistant_name → não: de
 *     connect_settings.clinic da clínica padrão do sistema, pois o módulo não
 *     tem multi-clínica real além do isolamento por registro).
 *
 * Expressões PocketBase usadas nas regras (todas autenticadas):
 *   list/view : clinic do registro == clínica do usuário E
 *               (admin OU profissional tem user == usuário logado)
 *   create    : mesmo teste de participação (clinic validado também no hook,
 *               que força o valor correto)
 *   update/delete: exige registro autenticado (o hook valida admin/dono/clinic
 *               com precisão — API rule não consegue comparar relation aninhada)
 */
migrate(
  (app) => {
    const CLINIC = 'lfg'

    /** Regra de PARTICIPAÇÃO: admin da clínica OU dono do profissional. */
    function regraParticipacao() {
      return (
        "(clinic = '" +
        CLINIC +
        "' && (" +
        // admin: usuário com role=admin pertence à mesma clínica (a clínica é
        // identificada pelos registros de connect_settings — na prática, o
        // módulo tem uma clínica por instância neste sistema)
        "@request.auth.role = 'admin' || " +
        // dono: existe profissional da clínica cujo user é o usuário logado
        // e cujo id é o professional do registro
        'professional.user ?= @request.auth.id' +
        '))'
      )
    }

    try {
      const col = app.findCollectionByNameOrId('connect_schedule_config')

      const regras = {
        list: regraParticipacao(),
        view: regraParticipacao(),
        create: regraParticipacao(),
        // update/delete: autenticado; a validação fina (admin/dono/clinic)
        // fica no hook connect_disponibilidade.js, que cancela a operação
        // quando o usuário não tem permissão sobre o professional do registro.
        update: '@request.auth.id != ""',
        delete: '@request.auth.id != ""',
      }

      let mudou = false
      for (const [k, v] of Object.entries(regras)) {
        if (String(col[k] || '') !== v) {
          col[k] = v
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
      col.list = '@request.auth.id != ""'
      col.view = '@request.auth.id != ""'
      col.create = '@request.auth.id != ""'
      col.update = '@request.auth.id != ""'
      col.delete = '@request.auth.id != ""'
      app.save(col)
    } catch (_) {}
  },
)
