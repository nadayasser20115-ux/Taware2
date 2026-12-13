import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { api, getToken, setToken } from './api'
import { metaForAgency } from './agencyMeta'

const AuthContext = createContext(null)

// نسخة من بيانات المستخدم عشان الموقع يفتح مسجّل دخول حتى من غير إنترنت (في نفس مكان التوكن)
const USER_KEY = 'tawari_user'
const saveUser = (u, remember) => {
  const persistent = remember ?? !!localStorage.getItem('tawari_token')
  try {
    localStorage.removeItem(USER_KEY)
    sessionStorage.removeItem(USER_KEY)
    ;(persistent ? localStorage : sessionStorage).setItem(USER_KEY, JSON.stringify(u))
  } catch { /* التخزين غير متاح */ }
}
const readUser = () => {
  try { return JSON.parse(localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY) || 'null') } catch { return null }
}
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(!!getToken())
  const [agency, setAgency] = useState(null)

  useEffect(() => {
    if (!getToken()) return
    api('/auth/me')
      .then((u) => { setUser(u); saveUser(u) })
      .catch((e) => {
        // مفيش نت: نكمّل بآخر نسخة محفوظة من المستخدم بدل ما نطلّعه من حسابه
        if (e.network) { const c = readUser(); if (c) setUser(c) } else setToken(null)
      })
      .finally(() => setLoading(false))
  }, [])

  // جهة الموظف (الاسم والأيقونة) تتحمّل لما يبقى للمستخدم agency_id
  useEffect(() => {
    if (!user?.agency_id) {
      setAgency(null)
      return
    }
    api('/agencies')
      .then((list) => {
        const a = list.find((x) => x.id === user.agency_id)
        setAgency(a ? { ...a, meta: metaForAgency(a) } : null)
      })
      .catch(() => setAgency(null))
  }, [user?.agency_id])

  const login = useCallback(async (identifier, password, opts = {}) => {
    const data = await api('/auth/login', {
      method: 'POST',
      body: { identifier, phone: identifier, password, agency_code: opts.agency_code || undefined, account_type: opts.account_type },
    })
    setToken(data.token, opts.remember !== false)
    saveUser(data.user, opts.remember !== false)
    setUser(data.user)
    return data.user
  }, [])

  const register = useCallback(
    async (fields) => {
      await api('/auth/register', { method: 'POST', body: fields })
      return login(fields.phone, fields.password)
    },
    [login],
  )

  const logout = useCallback(() => {
    setToken(null)
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ user, setUser, agency, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
