/**
 * LFG CONNECT FASE 2 — AGENDA DO SISTEMA (1/2)
 *
 * Cria connect_appointment_types (tipos de atendimento; so avaliações têm
 * auto_schedule=true). Reaproveita as coleções já existentes do Connect:
 *  - connect_schedule_config (horários, com unit/professional/lunch/eval)
 *  - connect_schedule_blocks (bloqueios/férias/feriado/horário excepcional)
 * Idempotente (try/catch por coleção) e reversível (down apaga só o que criou).
 * Índice SOMENTE sobre colunas declaradas (QA: 'code' não existia).
 */
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId('connect_appointment_types')
    } catch (_) {
      const col = new Collection({
        type: 'base',
        name: 'connect_appointment_types',
        fields: [
          { name: 'clinic', type: 'text' },
          { name: 'label', type: 'text' },
          { name: 'duration_minutes', type: 'number', onlyInt: true },
          { name: 'auto_schedule', type: 'bool' },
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
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('connect_appointment_types'))
    } catch (_) {
      // already absent
    }
  },
)
