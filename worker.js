const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
function json(x,s=200){return new Response(JSON.stringify(x),{status:s,headers:{...CORS,'Content-Type':'application/json'}})}
export default{async fetch(req,env){
 if(req.method==='OPTIONS')return new Response(null,{headers:CORS});
 const id=env.LEADERBOARD.idFromName('main');
 return env.LEADERBOARD.get(id).fetch(req);
}}
export class Leaderboard{
 constructor(state){this.state=state}
 async fetch(req){
  const url=new URL(req.url);
  try{
   if(req.method==='POST'&&url.pathname==='/group'){
    const b=await req.json().catch(()=>({}));
    let code;do{code=makeCode()}while(await this.state.storage.get('g:'+code));
    const group={code,name:clean(b.name,24)||'Amici',created:Date.now(),players:{}};
    await this.state.storage.put('g:'+code,group);
    return json({ok:true,code,name:group.name});
   }
   if(req.method==='POST'&&url.pathname==='/join'){
    const b=await req.json();const code=normCode(b.code),pid=clean(b.playerId,64),nick=clean(b.nickname,16);
    if(!code||!pid||!nick)return json({ok:false,error:'Dati mancanti'},400);
    const g=await this.state.storage.get('g:'+code);if(!g)return json({ok:false,error:'Codice non trovato'},404);
    g.players[pid]=g.players[pid]||{nickname:nick,chapters:{}};g.players[pid].nickname=nick;
    await this.state.storage.put('g:'+code,g);
    return json({ok:true,code,name:g.name,nickname:nick});
   }
   if(req.method==='POST'&&url.pathname==='/score'){
    const b=await req.json();const code=normCode(b.code),pid=clean(b.playerId,64),nick=clean(b.nickname,16);
    const ch=+b.chapter,time=+b.time,kos=+b.kos,level=+b.level;
    if(!code||!pid||!nick||!(ch>=1&&ch<=11)||!(time>0&&time<3600)||!(kos>=0&&kos<100000)||!(level>=1&&level<100))return json({ok:false,error:'Punteggio non valido'},400);
    const g=await this.state.storage.get('g:'+code);if(!g)return json({ok:false,error:'Codice non trovato'},404);
    const p=g.players[pid]=g.players[pid]||{nickname:nick,chapters:{}};p.nickname=nick;
    const c=p.chapters[ch]=p.chapters[ch]||{games:0,completions:0,bestTime:null,bestKos:0,bestLevel:0,bestSurvival:0};
    c.games++;c.bestKos=Math.max(c.bestKos,kos);c.bestLevel=Math.max(c.bestLevel,level);
    if(b.completed){c.completions++;c.bestTime=c.bestTime==null?time:Math.min(c.bestTime,time)}
    else c.bestSurvival=Math.max(c.bestSurvival,time);
    if(Array.isArray(b.build))c.lastBuild=b.build.slice(0,20).map(x=>({name:clean(x&&x.name,40),level:Math.min(4,Math.max(1,+((x&&x.level)||1)))})).filter(x=>x.name);
    c.lastResult={completed:!!b.completed,time,kos,level,at:Date.now()};
    g.stats=g.stats||{};const st=g.stats[ch]=g.stats[ch]||{games:0,wins:0,powerups:{}};
    st.games++;if(b.completed)st.wins++;
    if(Array.isArray(c.lastBuild))for(const x of c.lastBuild){const q=st.powerups[x.name]=st.powerups[x.name]||{picks:0,levelSum:0,winsWith:0};q.picks++;q.levelSum+=x.level;if(b.completed)q.winsWith++}
    await this.state.storage.put('g:'+code,g);
    return json({ok:true});
   }
   if(req.method==='GET'&&url.pathname==='/leaderboard'){
    const code=normCode(url.searchParams.get('code')),ch=+url.searchParams.get('chapter'),metric=url.searchParams.get('metric');
    const g=code&&await this.state.storage.get('g:'+code);if(!g)return json({ok:false,error:'Codice non trovato'},404);
    let rows=Object.entries(g.players).map(([pid,p])=>{const c=p.chapters[ch];return c?{playerId:pid,nickname:p.nickname,games:c.games,completions:c.completions,bestTime:c.bestTime,bestKos:c.bestKos,bestLevel:c.bestLevel,bestSurvival:c.bestSurvival,lastBuild:c.lastBuild||null,build:c.lastBuild||null,lastResult:c.lastResult||null,lastCompleted:c.lastResult?c.lastResult.completed:null,lastTime:c.lastResult?c.lastResult.time:null,lastKos:c.lastResult?c.lastResult.kos:null}:null}).filter(Boolean);
    if(metric==='time'){rows=rows.filter(r=>r.bestTime!=null).sort((a,b)=>a.bestTime-b.bestTime)}
    else rows.sort((a,b)=>b.bestKos-a.bestKos);
    return json({ok:true,name:g.name,rows:rows.slice(0,50)});
   }
   if(req.method==='GET'&&url.pathname==='/stats'){
    const code=normCode(url.searchParams.get('code')),ch=+url.searchParams.get('chapter');
    const g=code&&await this.state.storage.get('g:'+code);if(!g)return json({ok:false,error:'Codice non trovato'},404);
    const all=g.stats||{};let games=0,wins=0;const pu={};
    for(const [k,st] of Object.entries(all)){if(ch&&+k!==ch)continue;games+=st.games;wins+=st.wins;
     for(const [name,q] of Object.entries(st.powerups||{})){const r=pu[name]=pu[name]||{name,picks:0,levelSum:0,winsWith:0};r.picks+=q.picks;r.levelSum+=q.levelSum;r.winsWith+=q.winsWith}}
    return json({ok:true,games,wins,powerups:Object.values(pu).sort((a,b)=>b.picks-a.picks)});
   }
   return json({ok:false,error:'Non trovato'},404);
  }catch(e){return json({ok:false,error:'Errore server'},500)}
 }
}
function clean(v,n){return String(v||'').trim().replace(/[<>]/g,'').slice(0,n)}
function normCode(v){const s=String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');return s.length===8?s.slice(0,4)+'-'+s.slice(4):''}
function makeCode(){const a='ABCDEFGHJKMNPQRSTUVWXYZ23456789';let s='';for(let i=0;i<8;i++)s+=a[Math.floor(Math.random()*a.length)];return s.slice(0,4)+'-'+s.slice(4)}
