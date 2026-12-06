// yt-titles: replaces YouTube link titles (whitelist + every profile) with the full title from YouTube.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const isYT = (u: string) => /(^|\/\/)(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(u || "");

function canonical(u: string): string | null {
  const v = u.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})(?![\w-])/)?.[1];
  if (v) return `https://www.youtube.com/watch?v=${v}`;
  const l = u.match(/[?&]list=([\w-]+)/)?.[1];
  if (l) return `https://www.youtube.com/playlist?list=${l}`;
  return null;
}
async function title(u: string): Promise<string | null> {
  const c = canonical(u); if (!c) return null;
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(c)}`, { headers: { "Accept-Language": "he-IL,he;q=0.9" } });
    if (!r.ok) return null;
    const t = (await r.json()).title as string;
    return t?.trim() || null;
  } catch { return null }
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: isAdmin } = await sb.rpc("is_admin");
  if (!isAdmin) return json({ error: "admins only" }, 403);

  const { data: lib } = await sb.from("library").select("id,title,url").eq("kind", "link").range(0, 9999);
  const { data: profs } = await sb.from("profiles").select("id,links");
  const urls = new Set<string>();
  (lib || []).forEach((x: any) => isYT(x.url) && urls.add(x.url));
  (profs || []).forEach((p: any) => (p.links || []).forEach((l: any) => isYT(l?.url) && urls.add(l.url)));

  // fetch titles, 20 at a time
  const map = new Map<string, string>();
  const list = [...urls];
  for (let i = 0; i < list.length; i += 20) {
    const part = list.slice(i, i + 20);
    const got = await Promise.all(part.map(title));
    part.forEach((u, k) => got[k] && map.set(u, got[k]!));
  }

  let libUpd = 0, linkUpd = 0;
  for (const x of lib || []) {
    const t = map.get(x.url);
    if (t && t !== x.title) { await sb.from("library").update({ title: t }).eq("id", x.id); libUpd++ }
  }
  for (const p of profs || []) {
    let changed = false;
    const links = (p.links || []).map((l: any) => { const t = l?.url && map.get(l.url); if (t && t !== l.title) { changed = true; linkUpd++; return { ...l, title: t } } return l });
    if (changed) await sb.from("profiles").update({ links }).eq("id", p.id);
  }
  return json({ ok: true, found: urls.size, titled: map.size, library_updated: libUpd, profile_links_updated: linkUpd });
});
