/**
 * LFG CONNECT AI — correção da apresentação em connect_settings (00013, aditiva)
 *
 * A migração 20251117100012 atualizou o agente e o conhecimento, mas a
 * connect_settings.default_greeting tinha um texto editado manualmente
 * (com erro de digitação "poço") que o filtro de igualdade não pegou.
 * Esta migração torna o campo idêntico ao Cenário 2 da usuária
 * ("cliente não se identificou"), sem condicionar a conteúdo anterior.
 */
migrate(
  (app) => {
    const GREETING_NOVO =
      'Olá, sou a Geovanna, assistente da Dra. Luciana Granja e para que eu possa conduzir o seu atendimento de forma personalizada, por gentileza, me informe seu nome que já respondo a sua pergunta.'
    try {
      const settings = app.findRecordsByFilter('connect_settings', 'id != ""', '', 10, 0)
      for (const rec of settings) {
        if (rec.getString('default_greeting') !== GREETING_NOVO) {
          rec.set('default_greeting', GREETING_NOVO)
          app.save(rec)
          console.log('[connect v4b] connect_settings.default_greeting alinhada ao Cenário 2')
        }
      }
    } catch (err) {
      console.log(
        '[connect v4b] connect_settings: ' + String(err && err.message ? err.message : err),
      )
    }
  },
  (app) => {
    try {
      const settings = app.findRecordsByFilter('connect_settings', 'id != ""', '', 10, 0)
      for (const rec of settings) {
        const atual = rec.getString('default_greeting')
        if (
          atual ===
          'Olá, sou a Geovanna, assistente da Dra. Luciana Granja e para que eu possa conduzir o seu atendimento de forma personalizada, por gentileza, me informe seu nome que já respondo a sua pergunta.'
        ) {
          rec.set(
            'default_greeting',
            'Olá! Tudo bem? Sou a Geovanna, assistente da Dra. Luciana Granja e vou conduzir seu atendimento. Por gentileza, me informe seu nome e me diga como poço te ajudar.',
          )
          app.save(rec)
        }
      }
    } catch (_) {}
  },
)
