import { describe, expect, it, vi } from 'vitest'
import { ApiClientError, apiRequest, formatApiError } from './client'

describe('apiRequest envelope client', () => {
  it('reports an invalid API response when a stale server serves the SPA shell', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>应用工作台</html>', { headers: { 'Content-Type': 'text/html' } }),
    )
    try {
      await expect(apiRequest('/api/v1/applications/scenarios')).rejects.toMatchObject({
        code: 'API_INVALID_RESPONSE',
        status: 200,
      })
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('unwraps standard OK envelope and returns data + requestId', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 'OK',
          message: 'success',
          data: { status: 'alive' },
          meta: { timestamp: '2026-11-30T00:00:00Z' },
          request_id: 'req_test_123',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const res = await apiRequest<{ status: string }>('/api/v1/health/live')
    expect(res.data.status).toBe('alive')
    expect(res.requestId).toBe('req_test_123')
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/health/live',
      expect.objectContaining({ credentials: 'include' }),
    )
    fetchSpy.mockRestore()
  })

  it('throws typed ApiClientError on business error envelope', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 'ASSET_IN_USE',
          message: '该照片已被冻结批次引用，无法撤下。',
          data: null,
          meta: { timestamp: '2026-11-30T00:00:00Z' },
          request_id: 'req_err_409',
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    await expect(apiRequest('/api/v1/scenes/s1/assets/a1', { method: 'DELETE' })).rejects.toThrowError(
      ApiClientError,
    )

    fetchSpy.mockRestore()
    const err = new ApiClientError('已被引用', {
      code: 'ASSET_IN_USE',
      status: 409,
      requestId: 'req_1',
    })
    expect(formatApiError(err)).toContain('ASSET_IN_USE')
  })
})
