
import {
  describe,
  test,
  expect,
  vi,
  beforeEach,
  afterEach,
} from 'vitest'

import {
  renderHook,
  act,
} from '@testing-library/react'

import AuthProvider from '../src/context/AuthContext'
import { useAuth } from '../src/hooks/useAuth'
import { setAuthToken } from '../src/lib/api'

vi.mock('../src/lib/api', () => ({
  api: {
    post: vi.fn(),
  },
  setAuthToken: vi.fn(),
}))

describe('Pruebas unitarias del contexto de autenticación - Atlas', () => {

  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    localStorage.clear()
  })

  test('PU-11: Elimina token y usuario al cerrar sesión', () => {
    const usuario = {
      nombre_usuario: 'usuario_prueba',
      usuarioId: 1,
      empresaId: 2,
    }

    localStorage.setItem('token', 'token-simulado')
    localStorage.setItem('user', JSON.stringify(usuario))
    localStorage.setItem('role', 'editor')

    const { result } = renderHook(
      () => useAuth(),
      { wrapper: AuthProvider }
    )

    // Comprobar el estado inicial
    expect(result.current.token).toBe('token-simulado')
    expect(result.current.user).toEqual(usuario)

    // Ejecutar cierre de sesión
    act(() => {
      result.current.logout()
    })

    // Verificar el estado del contexto
    expect(result.current.token).toBeNull()
    expect(result.current.user).toBeNull()

    // Verificar el almacenamiento local
    expect(localStorage.getItem('token')).toBeNull()
    expect(localStorage.getItem('user')).toBeNull()

    // Verificar la eliminación del token de la API
    expect(setAuthToken).toHaveBeenLastCalledWith(null)
  })

  test('PU-12: No asigna privilegios administrativos por defecto', () => {
    // Simular un navegador sin sesión ni rol almacenado
    expect(localStorage.getItem('role')).toBeNull()
    expect(localStorage.getItem('token')).toBeNull()

    const { result } = renderHook(
      () => useAuth(),
      { wrapper: AuthProvider }
    )

    expect(result.current.token).toBeNull()

    // Principio de mínimo privilegio
    expect(result.current.role).not.toBe('administrador')
  })
})
