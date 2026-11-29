/**
 * FASE 1 — LFG CONNECT AI · Hook de defaults + auditoria
 *
 * 1. Defaults de clinic='lfg' em TODAS as coleções connect_* (onCreate) —
 *    o campo clinic não pode ficar vazio, independente do cliente.
 * 2. Auditoria de ações (connect_ai_audit): criação/edição/publicação de
 *    conhecimento, políticas, campanhas, regras de agenda e mudanças de
 *    controle (pausa/transferência) registradas automaticamente.
 *
 * IMPORTANTE (JSVM do PocketBase): callbacks rodam em um pool de VMs
 * separado — TODA a lógica vai INLINE dentro de cada callback (sem
 * funções/constantes de topo).
 *
 * Padrões usados no projeto: onRecordCreate/onRecordUpdate com e.next() no
 * fim; erros são logados, nunca derrubam a request principal.
 */
const CONNECT_COLLECTIONS = [
  'connect_settings',
  'connect_numbers',
  'connect_conversations',
  'connect_messages',
  'connect_knowledge',
  'connect_knowledge_versions',
  'connect_price_policies',
  'connect_campaigns',
  'connect_schedule_config',
  'connect_lead_status',
  'connect_funnel_events',
]

/* ---------- 1. Default de clinic em onCreate ---------- */
for (const name of CONNECT_COLLECTIONS) {
  onRecordCreate((e) => {
    try {
      const clinic = e.record.getString('clinic')
      if (!clinic) {
        e.record.set('clinic', 'lfg')
        // persiste o default antes de seguir
        $app.save(e.record)
      }
    } catch (err) {
      console.log(
        '[connect/audit] clinic default: ' + String(err && err.message ? err.message : err),
      )
    }
    e.next()
  }, name)
}

/* ---------- 2. Auditoria ---------- */
/* Conhecimentos: criar/editar/publicar/desativar */
onRecordCreate((e) => {
  try {
    const col = $app.findCollectionByNameOrId('connect_ai_audit')
    const rec = new Record(col)
    rec.set('clinic', e.record.getString('clinic') || 'lfg')
    rec.set('action', 'conhecimento_criado')
    rec.set('detail', e.record.getString('title') || e.record.id)
    $app.save(rec)
  } catch (err) {
    console.log(
      '[connect/audit] conhecimento_criado: ' + String(err && err.message ? err.message : err),
    )
  }
  e.next()
}, 'connect_knowledge')

onRecordUpdate((e) => {
  try {
    const antes = e.record.original()
    const de = antes.getString('status')
    const para = e.record.getString('status')
    let action = 'conhecimento_editado'
    if (de !== para) {
      if (para === 'publicado') action = 'conhecimento_publicado'
      else if (para === 'rascunho') action = 'conhecimento_rascunho'
      else if (para === 'desativado') action = 'conhecimento_desativado'
      else action = 'conhecimento_status'
    }
    const col = $app.findCollectionByNameOrId('connect_ai_audit')
    const rec = new Record(col)
    rec.set('clinic', e.record.getString('clinic') || 'lfg')
    rec.set('action', action)
    rec.set(
      'detail',
      (e.record.getString('title') || e.record.id) +
        ' (' +
        (de || '—') +
        ' → ' +
        (para || '—') +
        ')',
    )
    $app.save(rec)
  } catch (err) {
    console.log(
      '[connect/audit] conhecimento update: ' + String(err && err.message ? err.message : err),
    )
  }
  e.next()
}, 'connect_knowledge')

/* Políticas de preço */
onRecordCreate((e) => {
  try {
    const col = $app.findCollectionByNameOrId('connect_ai_audit')
    const rec = new Record(col)
    rec.set('clinic', e.record.getString('clinic') || 'lfg')
    rec.set('action', 'politica_criada')
    rec.set('detail', e.record.getString('procedure') || e.record.id)
    $app.save(rec)
  } catch (err) {
    console.log(
      '[connect/audit] politica_criada: ' + String(err && err.message ? err.message : err),
    )
  }
  e.next()
}, 'connect_price_policies')

onRecordUpdate((e) => {
  try {
    const col = $app.findCollectionByNameOrId('connect_ai_audit')
    const rec = new Record(col)
    rec.set('clinic', e.record.getString('clinic') || 'lfg')
    rec.set('action', 'politica_editada')
    rec.set('detail', e.record.getString('procedure') || e.record.id)
    $app.save(rec)
  } catch (err) {
    console.log(
      '[connect/audit] politica_editada: ' + String(err && err.message ? err.message : err),
    )
  }
  e.next()
}, 'connect_price_policies')

/* Campanhas */
onRecordCreate((e) => {
  try {
    const col = $app.findCollectionByNameOrId('connect_ai_audit')
    const rec = new Record(col)
    rec.set('clinic', e.record.getString('clinic') || 'lfg')
    rec.set('action', 'campanha_criada')
    rec.set('detail', e.record.getString('name') || e.record.id)
    $app.save(rec)
  } catch (err) {
    console.log(
      '[connect/audit] campanha_criada: ' + String(err && err.message ? err.message : err),
    )
  }
  e.next()
}, 'connect_campaigns')

onRecordUpdate((e) => {
  try {
    const col = $app.findCollectionByNameOrId('connect_ai_audit')
    const rec = new Record(col)
    rec.set('clinic', e.record.getString('clinic') || 'lfg')
    rec.set('action', 'campanha_editada')
    rec.set('detail', e.record.getString('name') || e.record.id)
    $app.save(rec)
  } catch (err) {
    console.log(
      '[connect/audit] campanha_editada: ' + String(err && err.message ? err.message : err),
    )
  }
  e.next()
}, 'connect_campaigns')

/* Regras de agenda */
onRecordCreate((e) => {
  try {
    const col = $app.findCollectionByNameOrId('connect_ai_audit')
    const rec = new Record(col)
    rec.set('clinic', e.record.getString('clinic') || 'lfg')
    rec.set('action', 'agenda_regra_criada')
    rec.set('detail', 'unidade ' + (e.record.getString('unit') || '—'))
    $app.save(rec)
  } catch (err) {
    console.log(
      '[connect/audit] agenda_regra_criada: ' + String(err && err.message ? err.message : err),
    )
  }
  e.next()
}, 'connect_schedule_config')

onRecordUpdate((e) => {
  try {
    const col = $app.findCollectionByNameOrId('connect_ai_audit')
    const rec = new Record(col)
    rec.set('clinic', e.record.getString('clinic') || 'lfg')
    rec.set('action', 'agenda_regra_editada')
    rec.set('detail', 'unidade ' + (e.record.getString('unit') || '—'))
    $app.save(rec)
  } catch (err) {
    console.log(
      '[connect/audit] agenda_regra_editada: ' + String(err && err.message ? err.message : err),
    )
  }
  e.next()
}, 'connect_schedule_config')

/* Controle: pausa geral (settings), pausa por número, pausa/transferência por conversa */
onRecordUpdate((e) => {
  try {
    const antes = e.record.original()
    if (antes.getBool('ai_paused') !== e.record.getBool('ai_paused')) {
      const col = $app.findCollectionByNameOrId('connect_ai_audit')
      const rec = new Record(col)
      rec.set('clinic', e.record.getString('clinic') || 'lfg')
      rec.set(
        'action',
        e.record.getBool('ai_paused') ? 'pausa_geral_ativada' : 'pausa_geral_desativada',
      )
      rec.set('detail', 'connect_settings')
      $app.save(rec)
    }
  } catch (err) {
    console.log('[connect/audit] pausa_geral: ' + String(err && err.message ? err.message : err))
  }
  e.next()
}, 'connect_settings')

onRecordUpdate((e) => {
  try {
    const antes = e.record.original()
    if (antes.getBool('ai_paused') !== e.record.getBool('ai_paused')) {
      const col = $app.findCollectionByNameOrId('connect_ai_audit')
      const rec = new Record(col)
      rec.set('clinic', e.record.getString('clinic') || 'lfg')
      rec.set(
        'action',
        e.record.getBool('ai_paused') ? 'pausa_numero_ativada' : 'pausa_numero_desativada',
      )
      rec.set('detail', e.record.getString('number'))
      $app.save(rec)
    }
  } catch (err) {
    console.log('[connect/audit] pausa_numero: ' + String(err && err.message ? err.message : err))
  }
  e.next()
}, 'connect_numbers')

onRecordUpdate((e) => {
  try {
    const antes = e.record.original()
    const clinic = e.record.getString('clinic') || 'lfg'
    const contato =
      e.record.getString('contact_name') || e.record.getString('contact') || e.record.id
    const col = $app.findCollectionByNameOrId('connect_ai_audit')
    if (antes.getBool('ai_paused') !== e.record.getBool('ai_paused')) {
      const rec = new Record(col)
      rec.set('clinic', clinic)
      rec.set(
        'action',
        e.record.getBool('ai_paused') ? 'pausa_conversa_ativada' : 'pausa_conversa_desativada',
      )
      rec.set('conversation', e.record.id)
      rec.set('detail', contato)
      $app.save(rec)
    }
    if (antes.getBool('human_takeover') !== e.record.getBool('human_takeover')) {
      const rec = new Record(col)
      rec.set('clinic', clinic)
      rec.set('action', e.record.getBool('human_takeover') ? 'transferencia_humano' : 'retomada_ia')
      rec.set('conversation', e.record.id)
      rec.set('detail', contato)
      $app.save(rec)
    }
  } catch (err) {
    console.log('[connect/audit] conversa: ' + String(err && err.message ? err.message : err))
  }
  e.next()
}, 'connect_conversations')
