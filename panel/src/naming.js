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
 * A name the admin typed is kept. Only these get an automatic name:
 * the tablet's own first name ("<model> <first 4 of its id>"), an empty name, or an earlier automatic name ("<some group> <n>").
 */
export function isAutoName(d, groupNames = []) {
  const n = clean(d.name)
  if (!n) return true
  if (n === clean(`${d.model || ''} ${String(d.id).slice(0, 4).toUpperCase()}`)) return true
  return groupNames.some(g => autoNumber(g, n))
}

/**
 * Puts tablets in a group and makes them active. Tablets with an automatic name get "<group> <n>";
 * a name the admin typed stays. Tablets already in that group keep their name. Returns { error, names }.
 */
export async function assignToGroup(ids, group) {
  if (!group) {
    const { error } = await sb.from('devices').update({ group_id: null }).in('id', ids)
    return { error, names: [] }
  }
  const { data: inGroup, error: e1 } = await sb.from('devices').select('id,name').eq('group_id', group.id)
  if (e1) return { error: e1, names: [] }
  const { data: rows, error: e2 } = await sb.from('devices').select('id,name,model,enrolled_at').in('id', ids)
  if (e2) return { error: e2, names: [] }
  const { data: gs } = await sb.from('groups').select('name')
  const groupNames = (gs || []).map(g => g.name)
  const joining = (rows || []).filter(d => !(inGroup || []).some(x => x.id === d.id))
    .sort((a, b) => String(a.enrolled_at || '').localeCompare(String(b.enrolled_at || '')))
  const auto = joining.filter(d => isAutoName(d, groupNames))
  const plan = planNames(group.name, inGroup || [], auto)
  const names = []
  for (const d of joining) {
    const p = plan.find(x => x.id === d.id)
    const { error } = await sb.from('devices').update(p ? { group_id: group.id, status: 'active', name: p.to } : { group_id: group.id, status: 'active' }).eq('id', d.id)
    if (error) return { error, names }
    if (p) names.push(p)
  }
  return { error: null, names }
}

/** Preview for "automatic names for this group": tablets with an automatic name that is not "<group> <n>" get the free numbers.
 *  Names the admin typed stay as they are. */
export function planGroupRename(group, devicesInGroup, groupNames = []) {
  const ok = devicesInGroup.filter(d => autoNumber(group.name, d.name))
  const rest = devicesInGroup.filter(d => !autoNumber(group.name, d.name) && isAutoName(d, groupNames))
    .sort((a, b) => String(a.enrolled_at || '').localeCompare(String(b.enrolled_at || '')))
  return planNames(group.name, ok, rest)
}
