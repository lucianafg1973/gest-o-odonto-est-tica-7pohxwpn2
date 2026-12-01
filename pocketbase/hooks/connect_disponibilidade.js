/**
 * LFG CONNECT FASE 2C.1 — hook de PERMISSÃO da disponibilidade individual.
 *
 * connect_schedule_config só pode ser escrito por quem tem permissão sobre o
 * profissional do registro:
 *   - admin da clínica (users.role = 'admin') — qualquer registro da PRÓPRIA
 *     clínica (users.clinic, semeada pela migração 20251201100002);
 *   - profissional autorizado — APENAS os próprios registros: existe
 *     professionals com user = usuário logado E id = professional do registro.
 *
 * O campo professional é TEXTO (não relation), então o vínculo não pode ser
 * conferido em API rules — é conferido aqui, em onCreate/onUpdate/onDelete,
 * ANTES da gravação. Registros sem professional (legado geral) continuam
 * exigindo admin. O cliente nunca envia clinic: o valor do registro existente
 * (ou do usuário) é preservado/forçado.
 *
 * IMPORTANTE (Goja): funções auxiliares vivem DENTRO de cada callback.
 */
onRecordCreateRequest((e) => {
  const auth = e.auth
  if (!auth || !auth.id) return e.unauthorizedError('Autenticação necessária')
  const body = e.requestInfo().body || {}
  const professionalId = String(body.professional || '')

  function temClinica() {
    try {
      return String(auth.getString('clinic') || '')
    } catch (_) {
      return ''
    }
  }
  function ehAdmin() {
    try {
      return String(auth.getString('role') || '') === 'admin'
    } catch (_) {
      return false
    }
  }
  /** Profissional do usuário logado (vínculo professionals.user → users). */
  function profissionalDoUsuario() {
    try {
      const rows = $app.findRecordsByFilter(
        'professionals',
        'user = "' + auth.id + '"',
        'created',
        1,
        0,
      )
      return rows.length ? rows[0].id : ''
    } catch (_) {
      return ''
    }
  }

  const clinic = temClinica()
  const admin = ehAdmin()
  const meuProfissional = admin ? '' : profissionalDoUsuario()

  // Profissional sem vínculo e sem admin: bloqueado.
  if (!admin && !meuProfissional) {
    return e.forbiddenError(
      'Você não tem permissão para configurar disponibilidade — solicite ao administrador',
    )
  }
  // Não-admin só pode criar registros do PRÓPRIO profissional.
  if (!admin && professionalId && professionalId !== meuProfissional) {
    return e.forbiddenError('Você só pode configurar a sua própria disponibilidade')
  }
  if (!admin && !professionalId) professionalId = meuProfissional
  if (professionalId) body.professional = professionalId
  if (clinic && !body.clinic) body.clinic = clinic
  if (clinic) body.clinic = clinic // clinic SEMPRE da clínica do usuário

  e.requestInfo().body = body
  return e.next()
}, 'connect_schedule_config')

onRecordUpdateRequest((e) => {
  const auth = e.auth
  if (!auth || !auth.id) return e.unauthorizedError('Autenticação necessária')
  const body = e.requestInfo().body || {}
  const registro = e.record

  function temClinica() {
    try {
      return String(auth.getString('clinic') || '')
    } catch (_) {
      return ''
    }
  }
  function ehAdmin() {
    try {
      return String(auth.getString('role') || '') === 'admin'
    } catch (_) {
      return false
    }
  }
  function profissionalDoUsuario() {
    try {
      const rows = $app.findRecordsByFilter(
        'professionals',
        'user = "' + auth.id + '"',
        'created',
        1,
        0,
      )
      return rows.length ? rows[0].id : ''
    } catch (_) {
      return ''
    }
  }

  const clinic = temClinica()
  const admin = ehAdmin()
  const meuProfissional = admin ? '' : profissionalDoUsuario()
  const profDoRegistro = String(registro.getString('professional') || '')
  const clinicDoRegistro = String(registro.getString('clinic') || '')

  // isolamento entre clínicas: só toca em registro da própria clínica
  if (clinic && clinicDoRegistro && clinicDoRegistro !== clinic) {
    return e.forbiddenError('Registro pertence a outra clínica')
  }
  if (!admin) {
    if (!meuProfissional) {
      return e.forbiddenError(
        'Você não tem permissão para configurar disponibilidade — solicite ao administrador',
      )
    }
    if (profDoRegistro && profDoRegistro !== meuProfissional) {
      return e.forbiddenError('Você só pode configurar a sua própria disponibilidade')
    }
  }

  // o profissional e a clínica do registro nunca mudam via update
  delete body.professional
  delete body.clinic
  e.requestInfo().body = body
  return e.next()
}, 'connect_schedule_config')

onRecordDeleteRequest((e) => {
  const auth = e.auth
  if (!auth || !auth.id) return e.unauthorizedError('Autenticação necessária')
  const registro = e.record

  function temClinica() {
    try {
      return String(auth.getString('clinic') || '')
    } catch (_) {
      return ''
    }
  }
  function ehAdmin() {
    try {
      return String(auth.getString('role') || '') === 'admin'
    } catch (_) {
      return false
    }
  }
  function profissionalDoUsuario() {
    try {
      const rows = $app.findRecordsByFilter(
        'professionals',
        'user = "' + auth.id + '"',
        'created',
        1,
        0,
      )
      return rows.length ? rows[0].id : ''
    } catch (_) {
      return ''
    }
  }

  const clinic = temClinica()
  const admin = ehAdmin()
  const meuProfissional = admin ? '' : profissionalDoUsuario()
  const profDoRegistro = String(registro.getString('professional') || '')
  const clinicDoRegistro = String(registro.getString('clinic') || '')

  if (clinic && clinicDoRegistro && clinicDoRegistro !== clinic) {
    return e.forbiddenError('Registro pertence a outra clínica')
  }
  if (!admin) {
    if (!meuProfissional) {
      return e.forbiddenError(
        'Você não tem permissão para configurar disponibilidade — solicite ao administrador',
      )
    }
    if (profDoRegistro && profDoRegistro !== meuProfissional) {
      return e.forbiddenError('Você só pode configurar a sua própria disponibilidade')
    }
  }
  return e.next()
}, 'connect_schedule_config')
