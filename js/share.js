// Sharing: links, encryption, saving to and loading from files and browser memory. ES module (docs/architecture.md).
import {state} from './state.js';
import {L} from './i18n.js';
import {$,el,esc,uid} from './basics.js';
import {FMT,WKEY,adoptWs,anyDirty,buildFile,cw,errKey,hist,initDefault,isDirty,isSealed,keyOf,loadStore,memGet,migrate,noteSaved,openImport,parseData,parseWorkspace,readStore,saveMem,takeWs,verOf,withStore,writeStore} from './data.js';
import {fileDay,savePrefs,syncLayout,toast,xdlg} from './model.js';
import {renderSide} from './sidebar.js';
import {render} from './grid.js';
/* ---------- shareable link: data lives in the URL fragment (#data=...), compressed when the browser supports it ---------- */
export const b64u=u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
export const unb64u=str=>{str=str.replace(/-/g,'+').replace(/_/g,'/');while(str.length%4)str+='=';const s=atob(str),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u};
async function inflate(bytes){
  const ds=new DecompressionStream('deflate-raw'),wr=ds.writable.getWriter();wr.write(bytes).catch(()=>{});wr.close().catch(()=>{});
  const rd=ds.readable.getReader(),chunks=[];let n=0;
  for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>2e6)throw new Error('big');chunks.push(value)}
  const out=new Uint8Array(n);let o=0;chunks.forEach(c=>{out.set(c,o);o+=c.length});return out;
}
/* ---------- encryption (Web Crypto): PBKDF2-SHA256 -> AES-256-GCM. Links and exported files are always password-protected ---------- */
export const hasCrypto=()=>!!(window.crypto&&crypto.subtle);
const PBKDF2_ITER=600000,ALPHA='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
function genPassword(){   // 25 random characters (~145 bits) in 5 groups, no look-alike characters, unbiased
  const out=[],buf=new Uint8Array(64);
  while(out.length<25){crypto.getRandomValues(buf);for(const v of buf)if(v<224&&out.length<25)out.push(ALPHA[v%56])}
  return out.join('').match(/.{5}/g).join('-');
}
async function deriveKey(pw,salt,iter){
  const km=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw.normalize('NFKC')),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:iter,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
// k: a key derived once and reused, {key, salt, iter} (browser memory, R-DATA-11): same layout, so the passphrase alone opens the blob too
const newKey=async pw=>{const salt=crypto.getRandomValues(new Uint8Array(16));return {key:await deriveKey(pw,salt,PBKDF2_ITER),salt,iter:PBKDF2_ITER}};
const keyFor=async(pw,blob)=>{if(blob[0]>1)throw new Error('newer');if(!sealedOk(blob))throw new Error('format');const iter=new DataView(blob.buffer,blob.byteOffset).getUint32(1);
  if(iter<100000||iter>2000000)throw new Error('format');const salt=blob.slice(5,21);return {key:await deriveKey(pw,salt,iter),salt,iter}};
async function encryptBytes(plain,pw,k){   // blob = [1][iterations u32][salt 16][iv 12][ciphertext+tag]; the header is authenticated too
  const head=new Uint8Array(33),iv=crypto.getRandomValues(new Uint8Array(12));if(!k)k=await newKey(pw);
  head[0]=1;new DataView(head.buffer).setUint32(1,k.iter);head.set(k.salt,5);head.set(iv,21);
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:head},k.key,plain));
  const out=new Uint8Array(33+ct.length);out.set(head);out.set(ct,33);return out;
}
export const sealedOk=b=>b.length>=50&&b[0]===1;   // the shape of an encrypted blob, checked before asking for its password
async function decryptBytes(blob,pw,k){   // k: a ready key, only for blobs sealed with it (another salt: the passphrase was changed elsewhere)
  if(blob[0]>1)throw new Error('newer');   // a later encryption layout
  if(!sealedOk(blob))throw new Error('format');
  const iter=new DataView(blob.buffer,blob.byteOffset).getUint32(1);
  if(iter<100000||iter>2000000)throw new Error('format');   // refuse absurd work factors from crafted data
  if(k&&(k.iter!==iter||blob.slice(5,21).some((x,i)=>x!==k.salt[i])))throw new Error('salt');
  const head=blob.slice(0,33),key=k?k.key:await deriveKey(pw,blob.slice(5,21),iter);
  try{return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:blob.slice(21,33),additionalData:head},key,blob.slice(33)))}catch(e){throw new Error('password')}
}
async function deflate(bytes){const cs=new CompressionStream('deflate-raw'),wr=cs.writable.getWriter();wr.write(bytes).catch(()=>{});wr.close().catch(()=>{});return new Uint8Array(await new Response(cs.readable).arrayBuffer())}
export async function seal(obj,pw,k){   // JSON -> (deflate) -> encrypt
  const json=new TextEncoder().encode(JSON.stringify(obj));let flag=0,data=json;
  if(typeof CompressionStream!=='undefined'){flag=1;data=await deflate(json)}
  const inner=new Uint8Array(1+data.length);inner[0]=flag;inner.set(data,1);return encryptBytes(inner,pw,k);
}
export async function unseal(blob,pw,k){
  const inner=await decryptBytes(blob,pw,k);let data=inner.slice(1);
  if(inner[0]===1)data=await inflate(data);else if(inner[0]>1)throw new Error('newer');else if(inner[0]!==0)throw new Error('format');
  if(data.length>2e6)throw new Error('big');
  return JSON.parse(new TextDecoder().decode(data));
}
const anonymised=f=>{const c=JSON.parse(JSON.stringify(f));c.people.forEach((q,i)=>{q.name=L('anonPerson')+' '+(i+1)});c.events.forEach(e=>{e.desc=''});c.phases.forEach(x=>{x.desc=''});(c.weekInfo||[]).forEach(w=>{delete w.desc});delete c.desc;delete c.changed;delete c.saved;return c};   // the workspace's description goes too, its colour stays (R-DATA-10)   // week names stay, like titles (R-CYC-17)
// R-SHARE-08: only part of a workspace. inc = {sch, rh, ppl}: the schedules and rhythms to include and, when ppl is not empty, only the times those
// people perform or are involved in. People and activity types: only those still used. A new id, so it never stands for the whole workspace.
function partOf(f,inc){
  const c=JSON.parse(JSON.stringify(f)),pin=p=>!inc.ppl.size||inc.ppl.has(p);c.id=uid();delete c.changed;delete c.saved;
  c.schedules=c.schedules.filter(s=>inc.sch.has(s.id));
  c.events=c.events.map(e=>{e.schedules=e.schedules.filter(id=>inc.sch.has(id));if(!e.schedules.length)return null;
    if(inc.ppl.size)e.slots=e.slots.filter(s=>pin(s.person)||(s.inv||e.involved).some(pin));return e.slots.length?e:null}).filter(Boolean);
  c.rhythms=c.rhythms.filter(r=>inc.rh.has(r.id));
  c.phases=c.phases.map(p=>{p.rhythms=p.rhythms.filter(id=>inc.rh.has(id));return p.rhythms.length?p:null}).filter(Boolean);
  const used=new Set();c.events.forEach(e=>{if(e.owner)used.add(e.owner);e.involved.forEach(i=>used.add(i));e.slots.forEach(s=>{if(s.person)used.add(s.person);(s.inv||[]).forEach(i=>used.add(i))})});
  c.people=c.people.filter(q=>used.has(q.id));const ty=new Set(c.events.map(e=>e.type).filter(Boolean));c.types=c.types.filter(t=>ty.has(t.id));
  return c;
}
export const shareOf=(inc,anon)=>{let f=buildFile();if(inc)f=partOf(f,inc);return anon?anonymised(f):f};   // what a file or link holds
export function askPassword(blob,onOpen,onCancel){   // ask for the password of an encrypted file/link, retry on mistakes
  const body=el('div');el('p','',body).textContent=L('pwAsk');
  const pw=el('input','',body);pw.type='password';pw.autocomplete='current-password';pw.style.cssText='width:100%;margin-top:8px';
  const sl=el('label','sopt',body),sc=el('input','',sl);sc.type='checkbox';sl.append(' '+L('pwShow'));sc.onchange=()=>{pw.type=sc.checked?'text':'password'};
  const msg=el('div','err',body);
  const go=async()=>{
    msg.textContent=L('pwWorking');
    try{const obj=await unseal(blob,pw.value.trim());$('xDlg').close();setTimeout(()=>onOpen(obj),0)}
    catch(e){msg.textContent=L(e&&e.message==='password'?'pwWrong':e&&e.message==='big'?'tooBig':errKey(e,'badFile'))}
  };
  pw.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go()}};
  xdlg({title:L('pwTitle'),body,buttons:[{label:L('pwOpen'),cls:'p',fn:()=>{go();return false}},{label:L('cancel'),dismiss:true}],onDismiss:onCancel});
  setTimeout(()=>pw.focus(),0);
}
// what to include (R-SHARE-08): everything, or chosen schedules and rhythms, and only some people's activities. ics: the calendar export,
// which has no phases (no Rhythms list) and is no copy of the workspace (its own summary, R-SHARE-09). inc() = null for everything
export function incPicker(body,ics){
  const inc={sch:new Set(state.S.schedules.map(s=>s.id)),rh:new Set(state.S.rhythms.map(r=>r.id)),ppl:new Set()};let part=false;
  const pb=el('div','partbox',body);el('div','parth',pb).textContent=L('partH');
  const ps=el('div','seg partsel',pb),pl=el('div','partl',pb),sum=el('p','note partsum',pb);
  [[false,'partAll'],[true,'partPick']].forEach(([v,k])=>{const b=el('button','',ps);b.type='button';b.textContent=L(k);b.onclick=()=>{part=v;drawPart()}});
  const grp=(title,list,set,tip)=>{if(!list.length)return;const g=el('div','partg',pl),h=el('div','partgh',g);h.textContent=L(title);if(tip){const t=el('span','tip',h);t.textContent=' ⓘ';t.title=L(tip)}
    list.forEach(([id,name])=>{const l=el('label','',g),i=el('input','',l);i.type='checkbox';i.checked=set.has(id);l.append(' '+name);i.onchange=()=>{i.checked?set.add(id):set.delete(id);drawPart()}})};
  const drawPart=()=>{[...ps.children].forEach((b,i)=>{b.classList.toggle('on',(i===1)===part);b.setAttribute('aria-pressed',String((i===1)===part))});pl.innerHTML='';pl.hidden=!part;sum.hidden=!part;
    if(!part)return;grp('partSch',state.S.schedules.map(s=>[s.id,s.name]),inc.sch);if(!ics)grp('partRh',state.S.rhythms.map(r=>[r.id,r.name]),inc.rh);grp('partPpl',state.S.people.map(q=>[q.id,q.name]),inc.ppl,'partPplTip');
    const f=partOf(buildFile(),inc);sum.textContent=ics?L('icsSum',{e:f.events.length,te:state.S.events.length}):L('partSum',{e:f.events.length,te:state.S.events.length,p:f.phases.length,tp:state.S.phases.length})+' '+L('partNote')};
  drawPart();
  return {sum,inc:()=>part?inc:null};
}
export function openProtect(kind){   // options + password for a link or file; files may also be saved unencrypted (links never)
  const cry=hasCrypto();if(!cry&&kind==='link'){alert(L('noCrypto'));return}
  let plain=!cry;
  const body=el('div'),intro=el('p','note',body);intro.textContent=L(kind==='link'?'protBodyLink':'protBodyFile');
  const pwBox=el('form'),plainBox=el('div','plainwarn',body);let upd=()=>{};
  if(kind==='file'){
    const sg=el('div','seg encsel',body);body.insertBefore(sg,plainBox);
    [[false,'encOn'],[true,'encOff']].forEach(([v,k])=>{const b=el('button','',sg);b.type='button';b.textContent=L(k);if(!v&&!cry){b.disabled=true;b.title=L('noCrypto')}b.onclick=()=>{plain=v;upd()}});
    upd=()=>{[...sg.children].forEach((b,i)=>b.classList.toggle('on',(i===1)===plain));pwBox.hidden=plain;plainBox.hidden=!plain;intro.textContent=L(plain?'plainBody':'protBodyFile')};
  }
  el('p','',plainBox).textContent=L('plainWarn');
  const al=el('label','sopt',body),ac=el('input','',al),asp=el('span','',al);ac.type='checkbox';asp.innerHTML=`<b>${esc(L('anonTitle'))}</b><small>${esc(L('anonTip'))}</small>`;
  const ip=incPicker(body),sum=ip.sum;
  // the password (R-SHARE-03, R-SHARE-11): a form with the workspace's name as its username and an empty field, so the browser's
  // password manager can fill the password kept for this workspace; Suggest one makes a new strong one
  body.append(pwBox);pwBox.onsubmit=e=>e.preventDefault();
  const un=el('input','',pwBox);un.type='text';un.autocomplete='username';un.value=cw().name;un.hidden=true;un.tabIndex=-1;
  const lb=el('label','',pwBox),tp=el('span','tip',lb);lb.prepend(L('protPw'));tp.textContent=' ⓘ';tp.title=tp.__t=L('protPwTip');
  const row=el('div','row',pwBox),pw=el('input','pwf',row),nb=el('button','',row);
  pw.type='password';pw.spellcheck=false;pw.autocomplete='current-password';pw.setAttribute('aria-label',L('protPw'));   // its label above is not tied to it
  pw.style.cssText='flex:1;font-family:monospace';
  const sl=el('label','sopt',pwBox),sc=el('input','',sl);sc.type='checkbox';sl.append(' '+L('pwShow'));sc.onchange=()=>{pw.type=sc.checked?'text':'password'};
  nb.type='button';nb.textContent=L('prSuggest');const msg=el('div','err',pwBox);nb.onclick=()=>{pw.value=genPassword();sc.checked=true;sc.onchange();msg.textContent=''};
  el('p','note',pwBox).textContent=L('protWarn');
  upd();if(kind==='link')plainBox.hidden=true;
  xdlg({title:L(kind==='link'?'shareTitle':'saveFileTitle'),body,buttons:[{label:L(kind==='link'?'protMakeLink':'protSaveFile'),cls:'p',fn:()=>{
    const anon=ac.checked,ic=ip.inc();if(ic){const f=partOf(buildFile(),ic);if(!f.events.length&&!f.phases.length){sum.textContent=L('partNone');return false}}
    if(plain){setTimeout(()=>saveFile(null,anon,ic),0);return}
    const p=pw.value.trim();if(!p){msg.textContent=L('protEmpty');return false}if(p.length<20){msg.textContent=L('protShort');return false}
    rememberPw(un.value,p,pwBox);
    setTimeout(()=>kind==='link'?openShare(p,anon,ic):saveFile(p,anon,ic),0)}},{label:L('cancel'),dismiss:true}]});
}
// R-SHARE-11: offer the password to the browser's password manager, kept under the workspace's name. Chrome and Edge are asked
// directly (Credential Management API: they ask to save or update it, or say nothing when it is already kept); other browsers
// notice the form's submission, if their manager watches for it. The app itself never stores the password
function rememberPw(id,pw,form){
  const C=window.PasswordCredential,cr=navigator.credentials;
  if(C&&cr&&cr.store){try{cr.store(new C({id,password:pw,name:id})).catch(()=>{})}catch(e){}return}
  try{if(form.requestSubmit)form.requestSubmit()}catch(e){}
}
async function openShare(pw,anon,inc){
  let link;
  try{link=location.href.split('#')[0]+'#data=e1.'+b64u(await seal(shareOf(inc,anon),pw))}catch(e){toast(L('shareFail'));return}
  const body=el('div');el('p','note',body).textContent=L('shareBody');
  const ta=el('textarea','',body);ta.readOnly=true;ta.rows=5;ta.value=link;ta.style.cssText='width:100%;margin-top:8px;font-size:11px;word-break:break-all';ta.onfocus=()=>ta.select();
  const pr=el('p','',body);pr.append(L('sharePw')+' ');const code=el('b','',pr);code.textContent=pw;code.style.cssText='font-family:monospace;user-select:all';
  const info=[L('shareLen',{n:link.length}),L('protWarn')];if(link.length>8000)info.push(L('shareLong'));
  el('p','note',body).textContent=info.join(' ');
  const copy=(txt,i)=>{const b=$('xDlg').querySelectorAll('.btns button')[i],done=()=>{if(b)b.textContent=L('shareCopied')};
    const fb=()=>{const t=el('textarea','',body);t.value=txt;t.select();try{document.execCommand('copy');done()}catch(e){}t.remove()};
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done,fb);else fb()};
  xdlg({title:L('shareTitle'),body,buttons:[{label:L('shareCopy'),cls:'p',fn:()=>{copy(link,0);return false}},{label:L('shareCopyPw'),fn:()=>{copy(pw,1);return false}},{label:L('closeB'),dismiss:true}]});
  setTimeout(()=>ta.select(),0);
}
// a link: #data=e1.<blob>. A kiosk address (R-SHARE-10) adds &pw=<its password> and optionally &layout=phone|desk; only the kiosk's own
// script builds one (docs/kiosk), nothing in the app makes or offers one
export async function handleShareLink(){
  if(!location.hash.startsWith('#data='))return;
  const parts=location.hash.slice(6).split('&'),raw=parts[0],opt=Object.create(null),clean=()=>{try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}};
  parts.slice(1).forEach(p=>{const i=p.indexOf('=');if(i>0)try{opt[p.slice(0,i)]=decodeURIComponent(p.slice(i+1))}catch(e){}});
  if((opt.layout==='phone'||opt.layout==='desk')&&state.prefs.layout!==opt.layout){state.prefs.layout=opt.layout;savePrefs();syncLayout(true)}
  const m=/^e(\d+)\./.exec(raw);
  if(m&&+m[1]>1){clean();toast(L('newer'));return}   // a link format of a later version
  if(!m||m[1]!=='1'||!hasCrypto()){clean();toast(L(hasCrypto()?'linkBad':'noCrypto'));return}
  let blob;try{blob=unb64u(raw.slice(3))}catch(e){clean();toast(L('linkBad'));return}
  if(blob[0]>1){clean();toast(L('newer'));return}
  if(!sealedOk(blob)){clean();toast(L('linkBad'));return}   // empty or truncated: no point asking for a password
  if('pw' in opt){openKiosk(blob,opt.pw,clean);return}
  askPassword(blob,obj=>{
    clean();let w;try{w=parseWorkspace(obj,L('wsShared'))}catch(e){toast(L(errKey(e,'linkBad')));return}
    if(!memGet()&&state.WS.length===1&&!isDirty()){adoptWs(w,'link');toast(L('linkLoaded'));return}
    openImport(w,'link');
  },clean);
}
// R-SHARE-10: the kiosk has no keyboard, so nothing is asked: its own workspace is replaced and saved to browser memory (so Home and a
// reload keep showing it); a wrong password only says so and keeps what is shown; unsaved changes there get the usual import dialog
async function openKiosk(blob,pw,clean){
  let obj;try{obj=await unseal(blob,pw.trim())}catch(e){clean();toast(L(e&&e.message==='password'?'kioskBad':e&&e.message==='big'?'tooBig':errKey(e,'linkBad')));return}
  clean();let w;try{w=parseWorkspace(obj,L('wsShared'))}catch(e){toast(L(errKey(e,'linkBad')));return}
  if(!takeWs(w)){openImport(w,'link');return}
  saveMem('current');
}
async function saveFile(pw,anon,inc){   // pw null = unencrypted (readable) file, chosen explicitly by the user; inc: only part of it (R-SHARE-08)
  let text,f;try{f=shareOf(inc,anon);text=pw==null?JSON.stringify(f,null,1):JSON.stringify({format:'weekly-schedules-encrypted',version:1,data:b64u(await seal(f,pw))})}catch(e){toast(L('shareFail'));return}
  const a=el('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download='weekly-schedules-'+fileDay()+(pw==null?'':'-encrypted')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  if(!anon&&!inc){cw().lf=keyOf(state.S);noteSaved(f.id,{file:f.saved,base:f.changed})}   // an anonymised or partial copy is not a backup of this workspace
  toast(L('savedFile'));renderSide();
}
export function loadMem(){  // reverts the current workspace to its saved copy in browser memory
  return withStore(st=>{
    if(st&&verOf(st)>FMT){alert(L('memNewer'));return}
    const e=st&&Array.isArray(st.workspaces)&&st.workspaces.find(x=>x.id===state.curId);
    if(!e){toast(L('noMem'));return}
    try{const d=parseData(migrate(e,verOf(st)));hist();state.S=d;cw().lb=keyOf(d);render();toast(L('loadedMem'))}catch(_){alert(L('badFile'))}
  });
}
export function restart(){
  if(anyDirty()&&!confirm(L('confRestart')))return;
  return withStore(st=>{loadStore(st);state.selK=null;state.editMode='events';render();toast(L('restarted'))});
}
const eraseMem=()=>{try{localStorage.removeItem(WKEY)}catch(e){}state.memKey=null;state.prefs.lvAnchor=Object.create(null);state.prefs.icsLast=Object.create(null);state.prefs.hours=Object.create(null);state.prefs.days=Object.create(null);state.prefs.desc=Object.create(null);state.prefs.savedAt=Object.create(null);savePrefs()};
export function clearMem(){
  if(!confirm(L('confClear')))return;
  eraseMem();initDefault();state.selK=null;state.editMode='events';render();toast(L('clearedMem'));
}
/* ---------- R-DATA-11: a passphrase for browser memory ---------- */
const pwInput=(body,lab,ac)=>{const l=el('label','pwl',body);el('span','',l).textContent=L(lab);const i=el('input','',l);i.type='password';i.autocomplete=ac;return i};
const pwShowBox=(body,ins)=>{const sl=el('label','sopt',body),sc=el('input','',sl);sc.type='checkbox';sl.append(' '+L('prShow'));sc.onchange=()=>ins.forEach(i=>{i.type=sc.checked?'text':'password'});return sc};
// the plain store, if pw opens the protected one this page has open (another tab may have changed it: 'tab')
async function storeWith(pw){
  const st=readStore();if(!isSealed(st)||!state.memKey)throw new Error('tab');
  const blob=unb64u(st.sealed),k=await keyFor(pw,blob),plain=await unseal(blob,null,k);
  if(k.salt.some((x,i)=>x!==state.memKey.salt[i]))throw new Error('tab');return plain;
}
async function protectMem(pw){   // seals what is stored, or an empty store, so that the protection is kept
  const st=readStore();if(st&&verOf(st)>FMT)throw new Error('newer');if(isSealed(st)||state.memKey)throw new Error('tab');
  state.memKey=await newKey(pw);
  try{await writeStore(st||{version:FMT,current:state.curId,workspaces:[]})}catch(e){state.memKey=null;throw e}
}
async function changePass(old,pw){const plain=await storeWith(old),k=await newKey(pw),k0=state.memKey;state.memKey=k;try{await writeStore(plain)}catch(e){state.memKey=k0;throw e}}
async function unprotectMem(old){const plain=await storeWith(old);state.memKey=null;localStorage.setItem(WKEY,JSON.stringify(plain))}
// mode 'on': protect; 'change': the current passphrase and a new one; 'off': the current one, to store it readable again
export function openPassphrase(mode){
  const body=el('div');el('p','',body).textContent=L({on:'prBody',change:'chBody',off:'unBody'}[mode]);
  const cur=mode!=='on'?pwInput(body,'prCur','current-password'):null,p1=mode!=='off'?pwInput(body,'prNew','new-password'):null,p2=p1&&pwInput(body,'prAgain','new-password');
  const ins=[cur,p1,p2].filter(Boolean),sc=pwShowBox(body,ins);
  if(p1){const sg=el('button','',body);sg.type='button';sg.textContent=L('prSuggest');sg.onclick=()=>{p1.value=p2.value=genPassword();sc.checked=true;sc.onchange()}}
  if(mode==='on')el('p','plainwarn',body).textContent=L('prWarn');
  const msg=el('div','err',body);msg.setAttribute('role','alert');
  const go=async()=>{
    const v=p1&&p1.value.trim();if(p1&&v.length<8){msg.textContent=L('prShort');return}if(p1&&v!==p2.value.trim()){msg.textContent=L('prDiff');return}
    msg.textContent=L('pwWorking');
    try{if(mode==='on')await protectMem(v);else if(mode==='change')await changePass(cur.value.trim(),v);else await unprotectMem(cur.value.trim());
      $('xDlg').close();toast(L({on:'protOn',change:'chDone',off:'unDone'}[mode]));renderSide()}
    catch(e){const m=e&&e.message;msg.textContent=L(m==='password'?'prWrong':m==='newer'?'memNewerSave':m==='tab'||m==='salt'?'memTab':'memFail')}
  };
  ins.forEach(i=>{i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go()}}});
  xdlg({title:L({on:'prTitle',change:'chTitle',off:'unTitle'}[mode]),body,buttons:[{label:L({on:'prOk',change:'chOk',off:'unOk'}[mode]),cls:mode==='off'?'d':'p',fn:()=>{go();return false}},{label:L('cancel'),dismiss:true}]});
  setTimeout(()=>ins[0].focus(),0);
}
// the page cannot go on without the passphrase, except by erasing browser memory; onOpen gets the plain store (null after erasing)
export function askUnlock(onOpen){
  const st=readStore();if(!isSealed(st)){onOpen(st);return}   // (another tab removed the protection meanwhile)
  const body=el('div');el('p','',body).textContent=L('ulBody');
  const pw=pwInput(body,'ulPass','current-password');pwShowBox(body,[pw]);
  const msg=el('div','err',body);msg.setAttribute('role','alert');
  const er=el('button','ulerase',body);er.type='button';er.textContent=L('ulErase');
  let fin=false;const finish=plain=>{fin=true;$('xDlg').close();setTimeout(()=>onOpen(plain),0)};
  er.onclick=()=>{if(!confirm(L('ulEraseConf')))return;eraseMem();toast(L('clearedMem'));finish(null)};
  const go=async()=>{
    msg.textContent=L('pwWorking');
    try{const cur=readStore();if(!isSealed(cur)){finish(cur);return}const blob=unb64u(cur.sealed),k=await keyFor(pw.value.trim(),blob),plain=await unseal(blob,null,k);state.memKey=k;finish(plain)}
    catch(e){msg.textContent=L(e&&e.message==='password'?'ulWrong':'badFile')}
  };
  pw.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go()}};
  xdlg({title:L('ulTitle'),body,keep:true,buttons:[{label:L('pwOpen'),cls:'p',fn:()=>{go();return false}}],onDismiss:()=>{if(!fin)setTimeout(()=>askUnlock(onOpen),0)}});
  setTimeout(()=>pw.focus(),0);
}
export function lockNow(){   // drops the key and the data from this page; the passphrase opens them again
  if(anyDirty()&&!confirm(L('lockConf')))return;
  state.memKey=null;initDefault();state.selK=null;state.editMode='events';render();askUnlock(st=>{loadStore(st);render()});
}
window.addEventListener('beforeunload',e=>{if(anyDirty()){e.preventDefault();e.returnValue=''}});
// Settings have no version (none = 1): a key never changes its meaning, unknown or missing values fall back to the defaults (R-DATA-08)
