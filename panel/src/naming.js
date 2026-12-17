// Automatic tablet names: "<group name> <number>", using the lowest number that is free in the group.
import { sb } from './supabase.js'

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const clean = s => String(s || '').replace(/\s+/g, ' ').trim()
export const autoNumber = (groupName, name) => {
  const m = clean(name).match(new RegExp('^' + esc(clean(groupName)) + ' (\\d+)$'))
  return m ? +m[1] : null
}
const nextFree = used => { let n = 1; while (used.has(n)) n++; used.add(n); return n }

/** Names for tablets joining a group: keeps the numbers already taken there and fills the gaps first. */
export function planNames(groupName, inGroup, joining) {
  const used = new Set(inGroup.map(d => autoNumber(groupName, d.name)).filter(Boolean))
  return joining.map(d => ({ id: d.id, from: d.name, to: `${clean(groupName)} ${nextFree(used)}` }))
}

/**
 * Puts tablets in a group, makes them active and names them "<group> <n>".
 * Tablets already in that group keep their name. Returns { error, names }.
 */
export async function assignToGroup(ids, group) {
  if (!group) {
    const { error } = await sb.from('devices').update({ group_id: null }).in('id', ids)
    return { error, names: [] }
  }
  const { data: inGroup, error: e1 } = await sb.from('devices').select('id,name').eq('group_id', group.id)
  if (e1) return { error: e1, names: [] }
  const { data: rows, error: e2 } = await sb.from('devices').select('id,name,enrolled_at').in('id', ids)
  if (e2) return { error: e2, names: [] }
  const joining = (rows || []).filter(d => !(inGroup || []).some(x => x.id === d.id))
    .sort((a, b) => String(a.enrolled_at || '').localeCompare(String(b.enrolled_at || '')))
  const plan = planNames(group.name, inGroup || [], joining)
  const names = []
  for (const p of plan) {
    const { error } = await sb.from('devices').update({ group_id: group.id, status: 'active', name: p.to }).eq('id', p.id)
    if (error) return { error, names }
    names.push(p)
  }
  return { error: null, names }
}

/** Preview for "automatic names for this group": tablets whose name is not "<group> <n>" get the free numbers. */
export function planGroupRename(group, devicesInGroup) {
  const ok = devicesInGroup.filter(d => autoNumber(group.name, d.name))
  const rest = devicesInGroup.filter(d => !autoNumber(group.name, d.name))
    .sort((a, b) => String(a.enrolled_at || '').localeCompare(String(b.enrolled_at || '')))
  return planNames(group.name, ok, rest)
}
