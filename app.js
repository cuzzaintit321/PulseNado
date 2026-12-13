'use strict';
const $ = id => document.getElementById(id);
const all = q => Array.from(document.querySelectorAll(q));
const send = msg => window.webkit.messageHandlers.pulse.postMessage(JSON.stringify(msg));
const text = (id,v) => $(id).textContent=v;
function node(tag,content=''){
  const n=document.createElement(tag);
  n.textContent=content;
  return n;
}
function bytes(v){
  let i=0;
  while(v>=1024 && i<5){i++;v/=1024;}
  return v.toFixed(i?1:0)+' '+['B','KiB','MiB','GiB','TiB','PiB'][i];
}
const pct=v=>v.toFixed(1)+'%';
let samples=[], pausedHistory, latest, frozen, page=0, remote='', sort=3, dir=-1, selected;
const charts=all('article > canvas');
function chart(c,series,limit=100,mini=false){
  const ratio=devicePixelRatio, w=c.clientWidth, h=c.clientHeight;
  if(!w||!h)return;
  c.width=w*ratio;c.height=h*ratio;
  const ctx=c.getContext('2d');
  ctx.scale(ratio,ratio);
  const color=getComputedStyle(c).getPropertyValue('--ink').trim();
  if(!mini){
    ctx.strokeStyle='#303643';ctx.lineWidth=1;
    for(let y=1;y<=4;y++)ctx.fillStyle='#303643',ctx.fillRect(0,Math.floor((h-1)*y/4),w,1);
  }
  const span=Number($('period').value)*1000;
  const history=frozen?pausedHistory:samples;
  const last=history.at(-1).time;
  const points=history.filter(s=>s.time>=last-span);
  if(!limit)limit=points.reduce((v,p)=>Math.max(v,...series.map(f=>f(p))),1)*1.12;
  series.forEach((f,i)=>{
    const ink=i?'#e0e5f0':color;
    const coords=points.map(p=>[w*(1-(last-p.time)/span),h-2-(h-4)*f(p)/limit]);
    ctx.beginPath();ctx.moveTo(...coords[0]);
    for(let j=1;j<coords.length;j++){
      const [x,y]=coords[j], [a,b]=coords[j-1];
      ctx.bezierCurveTo((x+a)/2,b,(x+a)/2,y,x,y);
    }
    ctx.strokeStyle=ink;ctx.lineWidth=mini?1.4:2;ctx.stroke();
    if(!i){
      ctx.lineTo(w,h);ctx.lineTo(coords[0][0],h);ctx.closePath();
      const g=ctx.createLinearGradient(0,0,0,h);
      g.addColorStop(0,ink+'55');g.addColorStop(1,ink+'05');
      ctx.fillStyle=g;ctx.fill();
    }
    ctx.beginPath();ctx.arc(w-2,coords.at(-1)[1],mini?1.5:3,0,2*Math.PI);
    ctx.fillStyle=ink;ctx.fill();
  });
}
function meter(parent,title,value,n){
  const box=node('div'),row=node('small'),bar=node('div'),fill=node('div');
  row.className='row';row.append(node('span',title),node('span',value));
  bar.className='track';fill.style.width=n+'%';bar.append(fill);
  box.append(row,bar);parent.append(box);
}
function big(id,v,sub){
  text(id,v);$(id).append(node('small',sub));
}
function overview(d){
  big('cpu',pct(d.cpu),'utilization');
  const temp=d.temps.find(t=>/coretemp|k10temp|cpu/i.test(t[0]));
  text('cpuinfo',d.cores.length+' threads'+(temp?'  ·  '+temp[2]+' °C':''));
  big('ram',bytes(d.ram[0]),pct(d.ram[2])+' used');
  text('total',bytes(d.ram[1])+' total');
  $('mem').replaceChildren();
  meter($('mem'),'Physical memory',bytes(d.ram[1]-d.ram[0])+' available',d.ram[2]);
  meter($('mem'),'Swap',d.swap[1]?bytes(d.swap[0])+' / '+bytes(d.swap[1]):'Off',d.swap[2]);
  $('mem').append(node('small','Cached   '+bytes(d.cache)));
  for(const i of [0,2]){
    big(i?'disk':'net','↓ '+bytes(d.speed[i])+'/s','↑ '+bytes(d.speed[i+1])+'/s');
    text(i?'io':'traffic',bytes(d.totals[i])+(i?' read   ·   ':' received   ·   ')+bytes(d.totals[i+1])+(i?' written':' sent'));
  }
  chart(charts[0],[s=>s.cpu]);chart(charts[1],[s=>s.ram]);
  for(const i of [0,2])chart(charts[2+i/2],[s=>s.speed[i],s=>s.speed[i+1]],0);
  const grid=$('cores');
  if(grid.childElementCount!==d.cores.length){
    grid.replaceChildren();
    d.cores.forEach((_,i)=>{
      const box=node('div'),title=node('small','CPU '+(i+1));
      title.append(node('span'));box.append(title,node('canvas'));grid.append(box);
    });
  }
  d.cores.forEach((v,i)=>{
    const box=grid.children[i];
    box.querySelector('span').textContent=Math.round(v)+'%';
    chart(box.lastChild,[s=>s.cores[i]||0],100,true);
  });
}
function processes(d){
  const query=$('search').value.toLowerCase();
  const rows=d.procs.filter(r=>r.slice(0,3).join(' ').toLowerCase().includes(query));
  rows.sort((a,b)=>dir*(typeof a[sort]==='string'?a[sort].localeCompare(b[sort]):a[sort]-b[sort]));
  text('count',rows.length+' processes');
  const fragment=document.createDocumentFragment();
  for(const r of rows){
    const tr=node('tr');
    for(const val of [r[1],r[0],r[2],pct(r[3]),bytes(r[4])]){
      const cell=node('td',val);cell.title=val;tr.append(cell);
    }
    const cell=node('td');
    if(!remote&&r[5]&&r[0]>1){
      const btn=node('button','End…');
      btn.onclick=()=>{
        selected=r;
        text('question','End '+r[1]+' (PID '+r[0]+')?');
        $('confirm').showModal();
      };
      cell.append(btn);
    }
    tr.append(cell);fragment.append(tr);
  }
  document.querySelector('tbody').replaceChildren(fragment);
}
function render(){
  const d=frozen||latest;if(!d)return;
  text('host',d.host);
  text('os',d.os+'   ·   Up '+Math.floor(d.uptime/86400)+'d '+Math.floor(d.uptime/3600)%24+'h '+Math.floor(d.uptime/60)%60+'m');
  text('model',d.model+'   ·   Linux '+d.kernel);
  if(!page)return overview(d);
  if(page===1)return processes(d);
  const grid=$(page===2?'drives':'temps');grid.replaceChildren();
  if(page===2){
    for(const [path,dev,fs,used,total,n,free] of d.drives){
      const card=node('article');card.append(node('b',path),node('p',dev+'  '+fs));
      meter(card,bytes(used)+' of '+bytes(total),pct(n),n);
      card.append(node('small',bytes(free)+' free'));grid.append(card);
    }
  }else{
    for(const [chip,name,t] of d.temps){
      const card=node('article');card.append(node('b',name+'  ·  '+chip));
      const value=node('div',t.toFixed(1)+' °C');value.className='big';card.append(value);grid.append(card);
    }
  }
  if(!grid.childElementCount)grid.append(node('p',page===2?'No mounted disks reported.':'No temperature sensors reported by Linux.'));
}
function update(d){
  const first=!latest; latest=d;
  samples.push({time:Date.now(),cpu:d.cpu,ram:d.ram[2],cores:d.cores,speed:d.speed});
  if(samples.length>901)samples.shift();
  if(!frozen){
    text('live','Live');
    if(first){
      show(page);
      send({action:'ready'});
    } else render();
  }
}
function notice(msg){
  $('notice').hidden=false;text('notice',msg);
  if(msg!=='Signal sent' && (remote || !latest))text('live','Offline');
}
function connect(host){
  $('switcher').close();$('notice').hidden=true;
  remote=host;latest=frozen=null;samples=[];
  text('pause','Ⅱ　Pause');text('hosts',(host||'Local')+' ▾');
  text('live','Waiting');text('host','Connecting…');text('os','');text('model','');
  all('section').forEach(s=>s.hidden=true);
  send({action:'connect',host});
}
const tabs=all('nav button');
function show(i){
  page=i;tabs.forEach((b,j)=>b.classList.toggle('on',i===j));
  all('section').forEach((s,j)=>s.hidden=i!==j||!latest);render();
}
tabs.forEach((b,i)=>b.onclick=()=>show(i));
$('pause').onclick=()=>{
  if(!latest)return;
  frozen=frozen?null:latest;
  pausedHistory=frozen?samples.slice():null;
  text('pause',frozen?'▶　Resume':'Ⅱ　Pause');text('live',frozen?'Paused':'Live');
  render();
};
$('search').oninput=render;
$('period').onchange=render;
all('th').slice(0,5).forEach((th,i)=>{
  const key=[1,0,2,3,4][i];th.tabIndex=0;
  th.onclick=()=>{dir=sort===key?-dir:(i<3?1:-1);sort=key;render();};
  th.onkeydown=e=>{if(e.key==='Enter')th.click();};
});
$('hosts').onclick=()=>$('switcher').showModal();
$('cancel').onclick=()=>$('switcher').close();
$('local').onclick=()=>connect('');
$('connect').onclick=()=>connect($('target').value.trim());
$('target').onkeydown=e=>{if(e.key==='Enter')$('connect').click();};
$('back').onclick=()=>$('confirm').close();
for(const id of ['end','force'])$(id).onclick=()=>{
  $('confirm').close();
  send({action:'end',pid:selected[0],created:selected[5],force:id==='force'});
};
let accent=0;
$('colors').onclick=()=>{
  document.documentElement.style.setProperty('--accent',['#63e5bc','#88acff','#f499ce','#ffd076'][++accent%4]);
  render();
};
window.onresize=render;
connect('');
