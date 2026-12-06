// yt-sync: resolves YouTube links (video / playlist / channel / @handle) and pulls their videos
// into the "videos" table. Runs with the admin's own JWT, so RLS still applies.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const H = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept-Language": "he-IL,he;q=0.9,en;q=0.8", "Cookie": "CONSENT=YES+cb; SOCS=CAI" };
const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

type Ref = { kind: "video" | "playlist" | "channel"; ref: string };
function parse(input: string): Ref | { handle: string } | null {
  const s = input.trim();
  let m = s.match(/[?&]list=([\w-]+)/); if (m && !/^(RD|WL|LL)/.test(m[1])) return { kind: "playlist", ref: m[1] };
  m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})(?![\w-])/); if (m) return { kind: "video", ref: m[1] };
  m = s.match(/channel\/(UC[\w-]{22})/) || s.match(/^(UC[\w-]{22})$/); if (m) return { kind: "channel", ref: m[1] };
  m = s.match(/^(PL[\w-]{10,}|UU[\w-]{20,}|OL[\w-]{20,})$/); if (m) return { kind: "playlist", ref: m[1] };
  m = s.match(/(@[^/?#\s]+)/) || s.match(/youtube\.com\/(?:c|user)\/([^/?#\s]+)/); if (m) return { handle: decodeURIComponent(m[1]) };
  m = s.match(/^([\w-]{11})$/); if (m) return { kind: "video", ref: m[1] };
  return null;
}

async function page(url: string) { const r = await fetch(url, { headers: H }); return await r.text(); }
function initialData(html: string): any {
  const m = html.match(/var ytInitialData\s*=\s*(\{.+?\});<\/script>/s) || html.match(/ytInitialData"\]\s*=\s*(\{.+?\});/s);
  try { return m ? JSON.parse(m[1]) : null } catch { return null }
}
function walk(o: any, f: (x: any) => void) { if (!o || typeof o !== "object") return; f(o); for (const k in o) walk(o[k], f); }
const txt = (t: any) => t?.simpleText ?? t?.runs?.map((r: any) => r.text).join("") ?? t?.content ?? "";

async function resolveHandle(h: string): Promise<{ ref: string; title?: string } | null> {
  const path = h.startsWith("@") || h.startsWith("channel/") ? h : `c/${h}`;
  const html = await page(`https://www.youtube.com/${encodeURI(path)}`);
  const id = html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] || html.match(/"channelId":"(UC[\w-]{22})"/)?.[1] || html.match(/channel\/(UC[\w-]{22})/)?.[1];
  const title = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1];
  return id ? { ref: id, title } : null;
}

// videos kids can't play in the embed: members-only, private, deleted
const locked = (o: any) => { const j = JSON.stringify(o); return /MEMBERS_ONLY|membersOnly|"isPlayable":false|SPONSORS_ONLY/.test(j) }
const BLOCKED = new Set<string>();
async function playlistVideos(list: string): Promise<{ id: string; title: string }[]> {
  const out = new Map<string, string>();
  try {
    const d = initialData(await page(`https://www.youtube.com/playlist?list=${list}&hl=he`));
    walk(d, x => {
      const r = x.playlistVideoRenderer
      if (r?.videoId) { if (locked(r)) BLOCKED.add(r.videoId); else out.set(r.videoId, txt(r.title)); }
      const l = x.lockupViewModel
      if (l?.contentId && l.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") { if (locked(l)) BLOCKED.add(l.contentId); else out.set(l.contentId, txt(l.metadata?.lockupMetadataViewModel?.title)); }
    });
  } catch (_) { /* fall back to RSS */ }
  if (out.size === 0) {
    const xml = await page(`https://www.youtube.com/feeds/videos.xml?playlist_id=${list}`);
    for (const m of xml.matchAll(/<yt:videoId>([\w-]{11})<\/yt:videoId>\s*<yt:channelId>[^<]*<\/yt:channelId>\s*<title>([^<]*)<\/title>/g)) out.set(m[1], m[2]);
  }
  return [...out].map(([id, title]) => ({ id, title }));
}

async function playlistTitle(list: string) {
  const html = await page(`https://www.youtube.com/playlist?list=${list}`);
  return html.match(/<meta property="og:title" content="([^"]+)"/)?.[1];
}
async function videoTitle(id: string) {
  try { const r = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`); if (r.ok) return (await r.json()).title as string } catch (_) { }
  return undefined;
}

async function fetchSource(kind: string, ref: string) {
  if (kind === "video") return [{ id: ref, title: (await videoTitle(ref)) || "" }];
  if (kind === "channel") return await playlistVideos("UU" + ref.slice(2));
  return await playlistVideos(ref);
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: isAdmin } = await sb.rpc("is_admin");
  if (!isAdmin) return json({ error: "admins only" }, 403);
  const body = await req.json().catch(() => ({}));

  // 0a) search YouTube → list of videos to choose from (nothing is saved)
  if (body.search) {
    const q = String(body.search).slice(0, 120);
    const html = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D&hl=he`, { headers: { ...H, Cookie: H.Cookie + "; PREF=f2=8000000" } }).then(r => r.text());
    const d = initialData(html); const out: any[] = []; const seen = new Set<string>();
    walk(d, x => {
      const v = x.videoRenderer;
      if (v?.videoId && !seen.has(v.videoId) && !locked(v)) {
        seen.add(v.videoId);
        out.push({ id: v.videoId, title: txt(v.title), channel: txt(v.ownerText || v.longBylineText), duration: txt(v.lengthText), views: txt(v.shortViewCountText) });
      }
    });
    return json({ ok: true, videos: out.slice(0, 40) });
  }
  // 0b) preview a playlist / channel / video link → its videos (nothing is saved)
  if (body.preview) {
    const p = parse(body.preview);
    if (!p) return json({ error: "לא זוהה קישור יוטיוב" }, 400);
    let r: Ref;
    if ("handle" in p) { const h = await resolveHandle(p.handle); if (!h) return json({ error: "הערוץ לא נמצא" }, 404); r = { kind: "channel", ref: h.ref }; }
    else r = p;
    const vids = await fetchSource(r.kind, r.ref);
    const title = r.kind === "playlist" ? await playlistTitle(r.ref) : undefined;
    return json({ ok: true, kind: r.kind, ref: r.ref, title, videos: vids });
  }
  // 0c) add chosen videos to a category
  if (body.addVideos) {
    const { group_id, videos } = body.addVideos;
    const { data: have } = await sb.from("videos").select("yt_id").eq("group_id", group_id).range(0, 9999);
    const known = new Set((have || []).map((x: any) => x.yt_id));
    const rows = (videos || []).filter((v: any) => v?.id && !known.has(v.id)).map((v: any, i: number) => ({ group_id, yt_id: v.id, title: v.title || null, thumb: thumb(v.id), hidden: false, sort: i }));
    if (rows.length) { const { error } = await sb.from("videos").insert(rows); if (error) return json({ error: error.message }, 400); }
    return json({ ok: true, added: rows.length, skipped: (videos || []).length - rows.length });
  }

  // 1) add a new source from a link
  if (body.add) {
    const p = parse(body.add.url || "");
    if (!p) return json({ error: "לא זוהה קישור יוטיוב" }, 400);
    let r: Ref; let title: string | undefined;
    if ("handle" in p) { const h = await resolveHandle(p.handle); if (!h) return json({ error: "הערוץ לא נמצא" }, 404); r = { kind: "channel", ref: h.ref }; title = h.title; }
    else { r = p; title = r.kind === "video" ? await videoTitle(r.ref) : r.kind === "playlist" ? await playlistTitle(r.ref) : (await resolveHandle("channel/" + r.ref).catch(() => null))?.title; }
    const { data: src, error } = await sb.from("video_sources").insert({ group_id: body.add.group_id, kind: r.kind, ref: r.ref, title: title || r.ref, auto_show: body.add.auto_show ?? true, thumb: r.kind === "video" ? thumb(r.ref) : null }).select().single();
    if (error) return json({ error: error.message }, 400);
    body.sources = [src.id];
  }

  // 2) sync sources (given ids, a group, or all)
  let q = sb.from("video_sources").select("*");
  if (body.sources) q = q.in("id", body.sources); else if (body.group_id) q = q.eq("group_id", body.group_id);
  const { data: sources } = await q;
  const report: any[] = [];
  for (const s of sources || []) {
    try {
      const vids = await fetchSource(s.kind, s.ref);
      // name the source (imported sources only have their id)
      if (!s.title || s.title === s.ref) {
        const t = s.kind === "video" ? vids[0]?.title : s.kind === "playlist" ? await playlistTitle(s.ref) : (await resolveHandle("channel/" + s.ref).catch(() => null))?.title;
        if (t) await sb.from("video_sources").update({ title: t }).eq("id", s.id);
      }
      const { data: have } = await sb.from("videos").select("id,yt_id,title").eq("group_id", s.group_id).range(0, 9999);
      const known = new Set((have || []).map((x: any) => x.yt_id));
      // fill missing titles of videos we already have
      const byId = new Map(vids.map(v => [v.id, v.title]));
      for (const h of (have || []).filter((x: any) => !x.title && byId.get(x.yt_id))) await sb.from("videos").update({ title: byId.get(h.yt_id) }).eq("id", h.id);
      const fresh = vids.filter(v => !known.has(v.id)).map((v, i) => ({ group_id: s.group_id, source_id: s.id, yt_id: v.id, title: v.title, thumb: thumb(v.id), hidden: !s.auto_show, sort: 1000 + i }));
      // members-only / unplayable videos that slipped in earlier: hide them
      const bad = (have || []).filter((x: any) => BLOCKED.has(x.yt_id)).map((x: any) => x.id);
      if (bad.length) await sb.from("videos").update({ hidden: true }).in("id", bad);
      if (fresh.length) await sb.from("videos").upsert(fresh, { onConflict: "group_id,yt_id", ignoreDuplicates: true });
      await sb.from("video_sources").update({ synced_at: new Date().toISOString(), error: vids.length ? null : "לא נמצאו סרטונים", thumb: s.thumb || (vids[0] ? thumb(vids[0].id) : null) }).eq("id", s.id);
      report.push({ id: s.id, found: vids.length, added: fresh.length });
    } catch (e) {
      await sb.from("video_sources").update({ error: String(e).slice(0, 200) }).eq("id", s.id);
      report.push({ id: s.id, error: String(e) });
    }
  }
  return json({ ok: true, report });
});
