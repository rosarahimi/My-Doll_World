const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), {webcrypto}=require('node:crypto'), {EventEmitter}=require('node:events');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
let seq=0; const registry=new Map();
class Wire extends EventEmitter{
 send(x){if(this.open)setImmediate(()=>this.other.open&&this.other.emit('data',structuredClone(x)));}
 close(){if(!this.open)return;this.open=this.other.open=false;this.emit('close');this.other.emit('close');}
}
class FakePeer extends EventEmitter{
 constructor(id='guest-'+ ++seq){super();this.id=id;this.wires=[];registry.set(id,this);setImmediate(()=>this.emit('open',id));}
 connect(id,opts){const remote=registry.get(id),a=new Wire(),b=new Wire();a.label=b.label=opts.label;a.peer=id;b.peer=this.id;a.other=b;b.other=a;a.open=b.open=false;this.wires.push(a);
  if(remote){remote.wires.push(b);setImmediate(()=>{remote.emit('connection',b);a.open=b.open=true;b.emit('open');a.emit('open');});}
  else setImmediate(()=>this.emit('error',{type:'peer-unavailable'}));
  return a;}
 destroy(){registry.delete(this.id);for(const w of this.wires)w.close();}
}
function app(hash=''){
 const nodes=new Map(), node=()=>({children:[],hidden:false,value:'',textContent:'',append(...x){this.children.push(...x);},replaceChildren(...x){this.children=x;},setAttribute(){},select(){}});
 const document={getElementById:id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);},createElement:node,createTextNode:x=>x};
 const ctx=vm.createContext({document,Peer:FakePeer,crypto:webcrypto,location:{href:'https://example.org/game/'+hash,hash},setTimeout,clearTimeout,URL,history:{replaceState(){}},navigator:{}});
 vm.runInContext(script,ctx);
 return {call:(x)=>vm.runInContext(x,ctx),nodes};
}
const wait=async cond=>{for(let i=0;i<60&&!cond();i++)await new Promise(r=>setTimeout(r,4)); assert.ok(cond());};
test('quiz generation and eight-round scoring',()=>{let a=app();assert.equal(a.call(`(()=>{const s=fresh();begin(s);for(let i=1;i<=8;i++){if(new Set(s.quiz.choices).size!==6)return false;const correct=s.quiz.choices.indexOf(s.quiz.a*s.quiz.b);if(correct<0||guess(s,0,i-1,correct)!=='skip'||guess(s,1,i,correct)!=='point'||guess(s,0,i,correct)!=='skip')return false;advance(s);}return s.phase==='end'&&s.score[1]===8;})()`),true);});
test('two simulated devices join, play, share scores and close',async()=>{let a=app();a.call("$('host').onclick()");await wait(()=>!!a.call('me'));const code=a.call('room');assert.equal(code.length,8);let b=app('#'+code);assert.equal(b.nodes.get('code').value,code);b.call("team=1; $('join').onsubmit({preventDefault(){}})");await wait(()=>b.call('state.hero.length')===2);a.call("$('start').onclick()");await wait(()=>b.call("state.phase==='round'"));b.call('choose(state.quiz.choices.indexOf(state.quiz.a*state.quiz.b))');await wait(()=>a.call('state.score[1]')===1&&b.call('state.score[1]')===1);assert.equal(a.call('state.phase'),'reveal');a.call('lobby()');await wait(()=>b.call("mode===''"));});
test('solo starts without online and accepts clicks',()=>{let a=app();a.call("delete globalThis.Peer; $('solo').onclick(); choose(state.quiz.choices.indexOf(state.quiz.a*state.quiz.b));");assert.equal(a.call("state.score[0]"),1);a.call('lobby()');});
