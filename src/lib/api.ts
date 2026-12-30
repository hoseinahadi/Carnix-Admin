// Keep local development configurable while ensuring a production build never
// silently points at the server's loopback interface.
export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || 'https://api.carnix.ir').replace(/\/$/, '');
// Keep credentials isolated per API environment. A production token is not
// valid in the local Carnix database (and vice versa), even when the same Admin
// UI origin is used for both during development.
const TOKEN_SCOPE = API_BASE.toLocaleLowerCase('en-US');
const TOKEN_KEY = `carnix_admin_api_token:${TOKEN_SCOPE}`;
const REFRESH_KEY = `carnix_admin_refresh_token:${TOKEN_SCOPE}`;
const LEGACY_TOKEN_KEY = 'carnix_admin_api_token';
const LEGACY_REFRESH_KEY = 'carnix_admin_refresh_token';
export const tokenStore = {
  get: () => typeof window === 'undefined' ? null : sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY),
  getRefresh: () => typeof window === 'undefined' ? null
    : (sessionStorage.getItem(TOKEN_KEY) ? sessionStorage : localStorage).getItem(REFRESH_KEY),
  isPersistent: () => typeof window !== 'undefined' && !sessionStorage.getItem(TOKEN_KEY) && !!localStorage.getItem(TOKEN_KEY),
  set: (value:string, refreshToken?:string, persistent = true) => {
    if (typeof window === 'undefined') return;
    const target = persistent ? localStorage : sessionStorage;
    const other = persistent ? sessionStorage : localStorage;
    for (const storage of [localStorage, sessionStorage]) {
      storage.removeItem(LEGACY_TOKEN_KEY);
      storage.removeItem(LEGACY_REFRESH_KEY);
    }
    other.removeItem(TOKEN_KEY); other.removeItem(REFRESH_KEY);
    target.setItem(TOKEN_KEY, value);
    if (refreshToken) target.setItem(REFRESH_KEY, refreshToken);
    else target.removeItem(REFRESH_KEY);
  },
  clear: () => { if (typeof window !== 'undefined') {
    for (const storage of [localStorage, sessionStorage]) {
      storage.removeItem(TOKEN_KEY); storage.removeItem(REFRESH_KEY);
      storage.removeItem(LEGACY_TOKEN_KEY); storage.removeItem(LEGACY_REFRESH_KEY);
    }
  } },
};
export type ApiOptions = { method?:string; body?:unknown; query?:Record<string, unknown>; formData?:FormData; signal?:AbortSignal };
function queryString(query?:Record<string,unknown>) {
  if (!query) return '';
  const p = new URLSearchParams();
  Object.entries(query).forEach(([k,v]) => { if (v !== undefined && v !== null && v !== '') p.set(k,String(v)); });
  const q=p.toString(); return q ? `?${q}` : '';
}
export function fillPath(path:string, params:Record<string,string|number>) {
  return path.replace(/\{([^}:]+)(?::[^}]+)?\}/g, (_,k) => encodeURIComponent(String(params[k] ?? `{${k}}`)));
}
type Renewal = 'renewed' | 'rejected' | 'unavailable';
let refreshInFlight: Promise<Renewal> | null = null;

async function renewAccess(failedToken: string): Promise<Renewal> {
  const attempt = async (): Promise<Renewal> => {
    const currentToken = tokenStore.get();
    if (currentToken && currentToken !== failedToken) return 'renewed';
    if (!currentToken) return 'rejected';
    const refreshToken = tokenStore.getRefresh();
    if (!refreshToken) return 'rejected';
    try {
      const response = await fetch(`${API_BASE}/api/Auth/refresh`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken }), credentials: 'include', cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (tokenStore.get() !== currentToken || tokenStore.getRefresh() !== refreshToken) {
        return tokenStore.get() ? 'renewed' : 'rejected';
      }
      if (response.status === 401) return 'rejected';
      if (!response.ok) return 'unavailable';
      const result = await response.json();
      const tokens = result?.data ?? result?.Data;
      const access = tokens?.accessToken ?? tokens?.AccessToken;
      const nextRefresh = tokens?.refreshToken ?? tokens?.RefreshToken;
      if (result?.isSuccess === false || result?.IsSuccess === false || typeof access !== 'string' || !access ||
          typeof nextRefresh !== 'string' || !nextRefresh) return 'unavailable';
      if (tokenStore.get() !== currentToken || tokenStore.getRefresh() !== refreshToken) {
        return tokenStore.get() ? 'renewed' : 'rejected';
      }
      tokenStore.set(access, nextRefresh, tokenStore.isPersistent());
      return 'renewed';
    } catch { return 'unavailable'; }
  };
  if (!refreshInFlight) {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    refreshInFlight = (locks && tokenStore.isPersistent()
      ? locks.request<Promise<Renewal>>(`carnix-admin-refresh:${TOKEN_SCOPE}`, attempt).then(result => result)
      : attempt()).catch(() => 'unavailable' as const).finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight ?? Promise.resolve('unavailable');
}

/** Share the same single-flight refresh path with Axios based admin APIs. */
export function refreshAccessToken(failedToken: string): Promise<Renewal> {
  return renewAccess(failedToken);
}

export function isAuthEndpoint(url?: string): boolean {
  return /(?:^|\/)(?:api\/)?Auth\/(?:login|refresh|logout)(?:\?|$)/i.test(url || '');
}

export async function api<T=any>(path:string, options:ApiOptions = {}):Promise<T> {
  return request<T>(path, options, true);
}
async function request<T>(path:string, options:ApiOptions, allowRefresh:boolean):Promise<T> {
  const headers:Record<string,string> = { Accept:'application/json' };
  const token=tokenStore.get(); if (token) headers.Authorization=`ApiToken ${token}`;
  let body:BodyInit|undefined;
  if (options.formData) body=options.formData;
  else if (options.body !== undefined) { headers['Content-Type']='application/json'; body=JSON.stringify(options.body); }
  const url = `${API_BASE}/${path.replace(/^\//,'')}${queryString(options.query)}`;
  let res:Response;
  try { res=await fetch(url,{method:options.method||'GET',headers,body,credentials:'include',cache:'no-store',signal:options.signal}); }
  catch(e:any){ if (e?.name === 'AbortError') throw e; throw new Error(e?.message || 'ارتباط با سرور برقرار نشد.'); }
  const text=await res.text(); let data:any=null;
  if(text){ try{data=JSON.parse(text)}catch{data=text} }
  if(!res.ok){
    if (res.status === 401 && allowRefresh && token && !isAuthEndpoint(path)) {
      const refreshAtFailure = tokenStore.getRefresh();
      const renewal = await renewAccess(token);
      if (renewal === 'renewed') return request<T>(path, options, false);
      if (renewal === 'unavailable') throw new Error('تمدید نشست موقتاً ممکن نیست. دوباره تلاش کنید.');
      if (typeof window !== 'undefined' && tokenStore.get() === token && tokenStore.getRefresh() === refreshAtFailure) {
        tokenStore.clear();
        if (!location.pathname.startsWith('/login')) location.href = '/login';
      }
    }
    const validationErrors = data?.errors && typeof data.errors === 'object'
      ? Object.entries(data.errors as Record<string, unknown>)
          .flatMap(([field, value]) => (Array.isArray(value) ? value : [value])
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((message) => `${field}: ${message}`))
      : [];
    const baseMessage = data?.message || data?.Message || data?.title || (typeof data==='string'?data:null) || `خطای HTTP ${res.status}`;
    const msg = validationErrors.length
      ? `${baseMessage}: ${validationErrors.slice(0, 4).join('؛ ')}${validationErrors.length > 4 ? '؛ …' : ''}`
      : baseMessage;
    const err:any=new Error(msg); err.status=res.status; err.data=data;
    throw err;
  }
  if(data && typeof data==='object' && (data.isSuccess === false || data.IsSuccess === false)){
    throw new Error(data.message || data.Message || 'عملیات در سرور انجام نشد.');
  }
  return data as T;
}
export function unwrapList(input:any):any[]{
  if(Array.isArray(input)) return input;
  const paths=[input?.data,input?.items,input?.records,input?.result,input?.mainResults,input?.data?.items,input?.data?.records,input?.data?.data,input?.data?.mainResults,input?.mainResults?.items,input?.mainResults?.records,input?.value,input?.data?.value];
  for(const p of paths) if(Array.isArray(p)) return p;
  if(input && typeof input==='object'){
    const arr=Object.values(input).find(Array.isArray); if(Array.isArray(arr)) return arr;
  }
  return [];
}
export function unwrapData(input:any){ return input?.data ?? input?.result ?? input; }
