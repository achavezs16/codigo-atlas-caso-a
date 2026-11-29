
import { describe, test, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

import {
  RequireAuth,
  RequireAdmin,
} from '../src/components/RoleGuard'

import { useAuth } from '../src/hooks/useAuth'

vi.mock('../src/hooks/useAuth', () => ({
  useAuth: vi.fn(),
}))

describe('Pruebas unitarias de control de acceso - Atlas', () => {

  beforeEach(() => {
    vi.resetAllMocks()
  })

  test('PU-07: Redirige al login cuando no existe token', () => {
    useAuth.mockReturnValue({
      token: null,
    })

    render(
      <MemoryRouter initialEntries={['/privado']}>
        <Routes>
          <Route
            path="/privado"
            element={
              <RequireAuth>
                <div>Contenido protegido</div>
              </RequireAuth>
            }
          />

          <Route
            path="/login"
            element={<div>Página de inicio de sesión</div>}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(
      screen.getByText('Página de inicio de sesión')
    ).toBeInTheDocument()

    expect(
      screen.queryByText('Contenido protegido')
    ).not.toBeInTheDocument()
  })

  test('PU-08: Permite acceso cuando existe token', () => {
    useAuth.mockReturnValue({
      token: 'token-simulado',
    })

    render(
      <MemoryRouter>
        <RequireAuth>
          <div>Contenido protegido</div>
        </RequireAuth>
      </MemoryRouter>
    )

    expect(
      screen.getByText('Contenido protegido')
    ).toBeInTheDocument()
  })

  test('PU-09: Permite acceso al administrador', () => {
    useAuth.mockReturnValue({
      role: 'administrador',
    })

    render(
      <RequireAdmin>
        <div>Panel administrativo</div>
      </RequireAdmin>
    )

    expect(
      screen.getByText('Panel administrativo')
    ).toBeInTheDocument()
  })

  test('PU-10: Deniega acceso al editor', () => {
    useAuth.mockReturnValue({
      role: 'editor',
    })

    render(
      <RequireAdmin>
        <div>Panel administrativo</div>
      </RequireAdmin>
    )

    expect(
      screen.getByText('No autorizado (solo administrador).')
    ).toBeInTheDocument()

    expect(
      screen.queryByText('Panel administrativo')
    ).not.toBeInTheDocument()
  })
})
