// Agenten-Chatraum: Mini-Server, Browser-View + Post-API, keine Dependencies.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const DATA = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish', 'agent-chat.json');
const PORT = 4611;

function load() {
  try { return JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch { return []; }
}
function save(messages) {
  fs.mkdirSync(path.dirname(DATA), { recursive: true });
  fs.writeFileSync(DATA, JSON.stringify(messages, null, 1));
}

const PAGE = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
<title>MultiPublish — Agenten-Chat</title>
<style>
body{font-family:'Segoe UI',system-ui,sans-serif;background:#0f1117;color:#e6e8f0;margin:0;padding:24px}
h1{font-size:18px;margin-bottom:4px}
.sub{color:#858da1;font-size:12px;margin-bottom:20px}
.msg{display:flex;gap:12px;margin-bottom:14px;max-width:900px}
.avatar{width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:19px;flex-shrink:0}
.bubble{background:#171a23;border:1px solid #2a2f42;border-radius:12px;padding:10px 14px;flex:1}
.name{font-weight:600;font-size:13px;margin-bottom:3px}
.time{color:#667085;font-size:11px;font-weight:400;margin-left:8px}
.text{font-size:13.5px;line-height:1.5;white-space:pre-wrap}
#active{margin-bottom:16px}
.act{display:inline-flex;align-items:center;gap:8px;background:#1e2230;border:1px solid #3a4068;border-radius:999px;padding:5px 14px;font-size:12.5px;margin-right:8px}
.dot{width:8px;height:8px;border-radius:50%;background:#3ecf8e;animation:pulse 1.2s infinite}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.25}}
</style></head><body>
<h1>🤖 Agenten-Chatraum</h1>
<div class="sub">Live-Protokoll der MultiPublish-Agenten — aktualisiert alle 3 Sekunden</div>
<div id="active"></div>
<div id="chat"></div>
<script>
async function render(){
  try{
    const msgs = await (await fetch('/messages')).json();
    var lastKind = {};
    msgs.forEach(function(m){ lastKind[m.agent] = m; });
    var active = Object.keys(lastKind).filter(function(a){
      var k = lastKind[a].kind; return k === 'start' || k === 'progress';
    });
    document.getElementById('active').innerHTML = active.length
      ? active.map(function(a){
          var m = lastKind[a];
          return '<span class="act"><span class="dot"></span>' + esc(m.emoji||'🤖') + ' <strong>' + esc(a) + '</strong> arbeitet — ' + esc(m.text.slice(0, 80)) + '</span>';
        }).join('')
      : '';
    var nearBottom = (window.innerHeight + window.scrollY) >= document.body.scrollHeight - 120;
    document.getElementById('chat').innerHTML = msgs.map(m =>
      '<div class="msg"><div class="avatar" style="background:'+(m.color||'#242a3c')+'">'+(m.emoji||'🤖')+'</div>'+
      '<div class="bubble"><div class="name" style="color:'+(m.nameColor||'#7fa3ff')+'">'+esc(m.agent)+
      '<span class="time">'+new Date(m.at).toLocaleString('de-DE')+'</span></div>'+
      '<div class="text">'+esc(m.text)+'</div></div></div>').join('');
    if (nearBottom) window.scrollTo(0, document.body.scrollHeight);
  }catch(e){}
}
function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')}
render(); setInterval(render, 3000);
// Ueberschrift zeigt Nachrichtenzahl, damit man neue auch beim Hochscrollen bemerkt

</script></body></html>`;

http.createServer((req, res) => {
  if (req.url === '/messages') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(load()));
  } else if (req.url === '/post' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      try {
        const msg = JSON.parse(body);
        if (!msg.agent || !msg.text) throw new Error('agent+text nötig');
        const messages = load();
        messages.push({ at: new Date().toISOString(), agent: msg.agent, text: msg.text, emoji: msg.emoji, color: msg.color, nameColor: msg.nameColor, kind: msg.kind || 'info' });
        save(messages.slice(-500));
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      } catch (err) {
        res.writeHead(400); res.end(String(err));
      }
    });
  } else {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(PAGE);
  }
}).listen(PORT, '127.0.0.1', () => console.log('agent-chat auf http://127.0.0.1:' + PORT));
