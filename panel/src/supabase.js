import { createClient } from '@supabase/supabase-js'
import { watchFetch } from './errlog.js'

export const SUPABASE_URL = 'https://ewsmzimfccmnxpfjyoor.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_KrFYK1NL3ZSzmRNrY9waNw_8xBSC67G'
export const APK_URL = 'https://github.com/robokeff/tabletkeff/releases/latest/download/tabletkeff.apk'
export const ADMIN_COMPONENT = 'il.co.robokeff.tabletkeff/.AdminReceiver'

// "remember me": session kept 30 days in localStorage, otherwise only until the browser closes
const remember = () => { try { return localStorage.getItem('tk_remember') !== '0' } catch { return true } }
const storage = {
  getItem: k => { try { return (remember() ? localStorage : sessionStorage).getItem(k) } catch { return null } },
  setItem: (k, v) => { try { (remember() ? localStorage : sessionStorage).setItem(k, v) } catch {} },
  removeItem: k => { try { localStorage.removeItem(k); sessionStorage.removeItem(k) } catch {} },
}
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storage, persistSession: true, autoRefreshToken: true }, global: { fetch: watchFetch((...a) => fetch(...a)) } })
export const REMEMBER_DAYS = 30
export function setRemember(on) { try { localStorage.setItem('tk_remember', on ? '1' : '0'); localStorage.setItem('tk_login_at', String(Date.now())) } catch {} }
export function loginExpired() { try { const t = +localStorage.getItem('tk_login_at'); return remember() && t && Date.now() - t > REMEMBER_DAYS * 864e5 } catch { return false } }
