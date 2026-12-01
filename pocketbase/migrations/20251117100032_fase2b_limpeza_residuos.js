/**
 * FASE 2B — LIMPEZA DEFINITIVA DOS RESÍDUOS DE SELF-TEST.
 *
 * Apaga SOMENTE os registros comprovadamente criados pelos self-tests da
 * Fase 2B: os tipos de atendimento com label começando em 'TESTE FASE 2B'
 * (15 registros residuais). Preserva os 7 tipos REAIS e TODAS as evidências
 * de auditoria em connect_ai_audit (action='fase2b-test').
 * Idempotente: sem resíduos, é no-op (seguro para replay em banco novo).
 * Nenhum agendamento (appointments) nem evento de status (appointment_status_events)
 * de teste existe — verificado antes (queries retornaram 0 linhas).
 *
 * Obs.: SQL direto porque a coleção não tem campo `created` (sort/ordenação
 * da API de records não se aplica a ela).
 */
migrate(
  (app) => {
    if (!app.hasTable('connect_appointment_types')) return

    const res = app
      .db()
      .newQuery("DELETE FROM connect_appointment_types WHERE label LIKE 'TESTE FASE 2B%'")
      .execute()
    console.log('[fase2b-limpeza] tipos de teste removidos (resíduo = 0 se já limpo)')
    console.log('[fase2b-limpeza] concluída')
  },
  (app) => {
    // down: no-op — os registros eram resíduos de teste, não há como/porquê restaurá-los
  },
)
