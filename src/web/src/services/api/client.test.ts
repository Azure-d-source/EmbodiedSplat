import { describe, expect, it, vi } from 'vitest'
import { ApiClientError, apiRequest, formatApiError, showcaseApi } from './client'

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

  it('calls showcaseApi.publish and showcaseApi.deleteScene with proper endpoints', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'OK',
            message: '已发布',
            data: {
              showcase_id: 'sc_1',
              scene_id: 's_1',
              creator_id: 'u_1',
              creator_name: 'Member B',
              can_delete: true,
              title: 'Test Scene',
              description: '',
              source_kind: 'sim_rover',
              category: 'sim_rover',
              summary: 'demo',
              preview_glb_url: null,
              preview_sog_url: null,
              metrics_summary: {},
              sort_order: 100,
              updated_at: '2026-12-01T12:00:00Z',
            },
            meta: { timestamp: '2026-12-01T12:00:00Z' },
            request_id: 'req_pub',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'OK',
            message: '已删除',
            data: { showcase_id: 'sc_1', scene_id: 's_1', visibility: 'private' },
            meta: { timestamp: '2026-12-01T12:00:01Z' },
            request_id: 'req_del',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )

    const pub = await showcaseApi.publish({
      scene_id: 's_1',
      category: 'sim_rover',
      summary: 'demo',
    })
    expect(pub.can_delete).toBe(true)
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      '/api/v1/showcase/publish',
      expect.objectContaining({ method: 'POST' }),
    )

    const del = await showcaseApi.deleteScene('sc_1')
    expect(del.visibility).toBe('private')
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      '/api/v1/showcase/scenes/sc_1',
      expect.objectContaining({ method: 'DELETE' }),
    )
    fetchSpy.mockRestore()
  })
})
