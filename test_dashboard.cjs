// Exercise the controller without a desktop display.
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const calls=[], noop=()=>{};
const ctx=new Proxy({createLinearGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]||noop});
class Element {
  children=[];style={setProperty:noop};classList={toggle:noop};
  clientWidth=400;clientHeight=100;value='';textContent='';
  constructor(tag){this.tag=tag;}
  append(...kids){this.children.push(...kids);}
  get childElementCount(){return this.children.length;}
  get lastChild(){return this.children.at(-1);}
  replaceChildren(...kids){this.children=kids;}
  querySelector(tag){return this.children.find(n=>n.tag===tag)||this.children[0].querySelector(tag);}
  getContext(){return ctx;}
  close(){this.open=false;}
  showModal(){this.open=true;}
  click(){this.onclick();}
}
const ids=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
ids.period.value='60';
const groups={};
for(const [q,n] of Object.entries({'article > canvas':4,section:4,'nav button':4,th:6,tbody:1}))
  groups[q]=Array.from({length:n},()=>new Element());
const document={getElementById:id=>ids[id],createElement:t=>new Element(t),
  querySelectorAll:q=>groups[q],querySelector:q=>groups[q][0],
  createDocumentFragment:()=>new Element(),documentElement:new Element()};
const sandbox={document,devicePixelRatio:1,getComputedStyle:()=>({getPropertyValue:()=>'#66ccff'}),
 window:{webkit:{messageHandlers:{pulse:{postMessage:s=>calls.push(JSON.parse(s))}}}}};
vm.runInNewContext(fs.readFileSync('app.js','utf8'),sandbox);
const d=JSON.parse(fs.readFileSync(0,'utf8'));
assert.equal(calls[0].action,'connect');
sandbox.update(d);
assert.equal(ids.host.textContent,d.host);
assert.equal(ids.cores.childElementCount,d.cores.length);
ids.pause.click();
sandbox.update({...d,host:'changed'});
assert.equal(ids.host.textContent,d.host);
ids.pause.click();
assert.equal(ids.host.textContent,'changed');
const tabs=groups['nav button'];
tabs[1].click();
ids.search.value='absent-check-xyz';ids.search.oninput();
assert.equal(ids.count.textContent,'0 processes');
ids.search.value='';ids.search.oninput();
const rows=()=>groups.tbody[0].lastChild.children;
const action=rows().find(r=>r.lastChild.lastChild);
action.lastChild.lastChild.click();
assert(ids.confirm.open);
ids.back.click();assert(!ids.confirm.open);
tabs[2].click();assert(ids.drives.childElementCount);
tabs[3].click();assert(ids.temps.childElementCount);
ids.hosts.click();ids.target.value='yeet';ids.connect.click();
assert.equal(calls.at(-1).host,'yeet');
sandbox.update(d);tabs[1].click();
assert(rows().every(r=>!r.lastChild.lastChild));
tabs[0].click();ids.colors.click();ids.period.value='300';ids.period.onchange();
console.log('Dashboard controls passed');
