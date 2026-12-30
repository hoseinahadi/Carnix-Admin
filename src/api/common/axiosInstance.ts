// src/api/axiosInstance.ts
import axios from 'axios'
import { isAuthEndpoint, refreshAccessToken, tokenStore } from '@/lib/api'

const axiosInstance = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'https://api.carnix.ir/api',
  headers: {
    'Content-Type': 'application/json',
  },
})

axiosInstance.interceptors.request.use((config) => {
  const token = tokenStore.get() || (typeof window !== 'undefined' ? localStorage.getItem('token') : null)
  if (token) {
    config.headers.Authorization = `ApiToken ${token}`
  }
  return config
})

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error?.config as (typeof error.config & { _carnixSessionRetried?: boolean }) | undefined
    if (error?.response?.status !== 401 || !config || config._carnixSessionRetried || isAuthEndpoint(config.url)) {
      return Promise.reject(error)
    }

    const failedToken = tokenStore.get()
    if (!failedToken) return Promise.reject(error)

    config._carnixSessionRetried = true
    const refreshAtFailure = tokenStore.getRefresh()
    const renewal = await refreshAccessToken(failedToken)
    if (renewal === 'renewed') {
      config.headers = config.headers || {}
      config.headers.Authorization = `ApiToken ${tokenStore.get()}`
      return axiosInstance(config)
    }

    if (renewal === 'rejected' && tokenStore.get() === failedToken && tokenStore.getRefresh() === refreshAtFailure) {
      tokenStore.clear()
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login'
      }
    }
    return Promise.reject(error)
  },
)

export default axiosInstance
// Test
