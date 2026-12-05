import { createClient } from '@supabase/supabase-js'

export const SUPABASE_URL = 'https://ewsmzimfccmnxpfjyoor.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_KrFYK1NL3ZSzmRNrY9waNw_8xBSC67G'
export const APK_URL = 'https://github.com/robokeff/tabletkeff/releases/latest/download/tabletkeff.apk'
export const ADMIN_COMPONENT = 'il.co.robokeff.tabletkeff/.AdminReceiver'

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY)
