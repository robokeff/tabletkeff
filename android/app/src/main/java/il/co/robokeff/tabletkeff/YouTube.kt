package il.co.robokeff.tabletkeff

import android.net.Uri

/**
 * YouTube links open in a clean full-window player: only the chosen video (or playlist),
 * play / pause / seek / volume – no related videos, no "watch on YouTube", no way out to youtube.com.
 */
object YouTube {
    fun isYouTube(u: Uri) = Regex("(^|\\.)(youtube\\.com|youtu\\.be|youtube-nocookie\\.com)$").containsMatchIn(u.host?.lowercase().orEmpty())

    /** video id + playlist id from any YouTube link (watch, youtu.be, shorts, embed, live, playlist) */
    fun ids(url: String): Pair<String?, String?> {
        val v = Regex("(?:v=|youtu\\.be/|shorts/|embed/|live/)([\\w-]{11})(?![\\w-])").find(url)?.groupValues?.get(1)
        val l = Regex("[?&]list=([\\w-]+)").find(url)?.groupValues?.get(1)?.takeIf { !it.startsWith("RD") }
        return v to l
    }
    fun playable(url: String): Boolean { val (v, l) = ids(url); return v != null || l != null }

    const val BASE = "https://robokeff.github.io/tabletkeff/yt"

    fun html(url: String, title: String): String {
        val (v, l) = ids(url)
        val vars = buildString {
            append("{rel:0,modestbranding:1,playsinline:1,iv_load_policy:3,fs:0,disablekb:0,cc_load_policy:0,hl:'he',autoplay:1,origin:'https://robokeff.github.io'")
            if (l != null) append(",listType:'playlist',list:'$l'")
            append("}")
        }
        val vid = if (v != null) "'$v'" else "undefined"
        val esc = title.replace("&", "&amp;").replace("<", "&lt;").replace("'", "&#39;")
        return """
<!doctype html><html dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><title>$esc</title>
<style>
html,body{margin:0;height:100%;background:#000;overflow:hidden;font-family:sans-serif}
#p,#p iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
/* shields over YouTube's own links: title bar, logo, "more videos" */
.sh{position:absolute;z-index:5;background:transparent}
#top{top:0;left:0;right:0;height:64px}
#logo{bottom:0;right:0;width:150px;height:58px}
#logo2{bottom:0;left:0;width:150px;height:58px;display:none}
/* our own cover when paused / ended: no suggestions visible or clickable */
#cov{position:absolute;inset:0;z-index:6;display:none;align-items:center;justify-content:center;flex-direction:column;gap:18px;background:rgba(10,16,28,.92);color:#fff}
#cov.on{display:flex}
#cov button{font-size:26px;border:0;border-radius:40px;padding:18px 34px;background:#d85984;color:#fff;font-weight:bold}
#cov .t{font-size:20px;max-width:80%;text-align:center;opacity:.9}
#cov .row{display:flex;gap:14px}
#cov button.g{background:#ffffff26}
</style></head><body>
<div id="p"></div><div class="sh" id="top"></div><div class="sh" id="logo"></div><div class="sh" id="logo2"></div>
<div id="cov"><div class="t">$esc</div><div class="row"><button id="play">▶ המשך</button><button class="g" id="again">↻ מההתחלה</button></div></div>
<script>
var pl, cov=document.getElementById('cov');
function show(ended){cov.classList.add('on');document.getElementById('play').style.display=ended?'none':'';}
function hide(){cov.classList.remove('on')}
document.getElementById('play').onclick=function(){hide();pl&&pl.playVideo()};
document.getElementById('again').onclick=function(){hide();if(pl){pl.seekTo(0,true);pl.playVideo()}};
function onYouTubeIframeAPIReady(){
  pl=new YT.Player('p',{host:'https://www.youtube-nocookie.com',videoId:$vid,playerVars:$vars,
    events:{onStateChange:function(e){
      if(e.data===YT.PlayerState.PLAYING) hide();
      else if(e.data===YT.PlayerState.PAUSED) show(false);
      else if(e.data===YT.PlayerState.ENDED){ ${if (l != null) "" else "show(true);"} }
    }}});
}
</script><script src="https://www.youtube.com/iframe_api"></script>
</body></html>"""
    }
}
