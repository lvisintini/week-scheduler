// The sidebar. ES module (docs/architecture.md).
import {state} from './state.js';
import {DAY2,DAYS,L} from './i18n.js';
import {$,FAV,ICON_AGENDA,ICON_CAL,ICON_CD,ICON_CHECK,ICON_CL,ICON_CR,ICON_EXT,ICON_EYE,ICON_EYE_OFF,ICON_FOLDER,ICON_GEAR,ICON_GRIP,ICON_HELP,ICON_LOCK,ICON_MORE,ICON_NOW,ICON_OPAC,ICON_PLUS,ICON_RESET,ICON_PRINT,ICON_REDO,ICON_RHYTHM,ICON_SAVE,ICON_STATS,ICON_UNDO,ICON_UNLOCK,ICON_USER,ICON_WS,PAL,TICONS,el,esc,iconName,iconPicker,pickColor,tIcon,uid} from './basics.js';
import {anyDirty,cw,hist,isDirty,openPeopleCopy,openTransfer,redo,saveTo,undo,updUR,wkCol,wkLabel,wsMenu,wsTimes} from './data.js';
import {loadMem} from './share.js';
import {DAYS0,FH,FWK,HRS0,RH,WK,applyPrefs,cyc,daysOf,descOn,fmtLen,hourLabel,hrsOf,liveBack,openHelp,openSettings,ourPeople,phone,savePrefs,setLive,toggleFull,updLive,vrhythm,xdlg} from './model.js';
import {dayPage,doPrint,metaLine,openRhythmAgenda,openStats,printDay} from './stats.js';
import {fitted,render,updZoomUI,withPrintScale,zoomRender} from './grid.js';
import {openDlg} from './dialog.js';
/* ---------- sidebar ---------- */
function eyeBtn(parent,vis,toggle){const b=el('button','eye'+(vis?'':' off'),parent);b.innerHTML=vis?ICON_EYE:ICON_EYE_OFF;b.title=L('eyeTip');b.onclick=toggle;return b}
// a dialog row's grip (drag it, or focus it and use the arrow keys): rows() = the rows that can be reordered, move(from,to) reorders and redraws
export function rowGrip(r,k,rows,move,tip,lbl){
  const g=el('button','grip',r);g.type='button';g.innerHTML=ICON_GRIP;g.title=g.__t=tip;g.setAttribute('aria-label',lbl);
  g.onkeydown=ev=>{const d=ev.key==='ArrowUp'?-1:ev.key==='ArrowDown'?1:0;if(!d)return;ev.preventDefault();move(k,k+d)};
  g.onpointerdown=ev=>{if(ev.button)return;ev.preventDefault();const rs=rows();let to=k;r.classList.add('dragging');
    const clear=()=>rs.forEach(x=>x.classList.remove('dropb','dropa'));
    const mv=e=>{let i=rs.findIndex(x=>{const b=x.getBoundingClientRect();return e.clientY<b.top+b.height/2});if(i<0)i=rs.length;to=i>k?i-1:i;clear();if(to!==k)(rs[i]||rs.at(-1)).classList.add(rs[i]?'dropb':'dropa')};
    const up=()=>{document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);clear();r.classList.remove('dragging');move(k,to)};
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up)};
  return g;
}
export function rowMenu(anchor,build){
  document.querySelectorAll('.omenu').forEach(x=>x.remove());
  const m=el('div','omenu',document.body);
  const close=()=>{m.remove();document.removeEventListener('pointerdown',out,true);document.removeEventListener('keydown',key,true);renderSide()};
  const out=e=>{if(!m.contains(e.target))close()},key=e=>{if(e.key==='Escape')close()};
  const mi=(html,label,fn,cls)=>{const b=el('button','oi '+(cls||''),m);b.innerHTML=html+`<span>${esc(label)}</span>`;b.onclick=()=>{close();fn()}};
  build(m,mi,close);
  const r=anchor.getBoundingClientRect();
  m.style.left=Math.max(6,Math.min(r.right-m.offsetWidth,innerWidth-m.offsetWidth-6))+'px';
  m.style.top=Math.max(6,Math.min(r.bottom+4,innerHeight-m.offsetHeight-6))+'px';
  setTimeout(()=>{document.addEventListener('pointerdown',out,true);document.addEventListener('keydown',key,true)});
}
export const chip=c=>`<i style="background:${esc(c)}"></i>`;
function schMenu(anchor,s){rowMenu(anchor,(m,mi)=>{
  mi(chip(s.color),L('mColor'),()=>pickColor(anchor,s.color,v=>{hist();s.color=v;render()}));
  const ow=el('div','oi opw',m);ow.title=L('opTip');ow.innerHTML=ICON_OPAC;
  const sl=el('input','',ow);sl.type='range';sl.min=.1;sl.max=1;sl.step=.05;sl.value=s.opacity??1;
  sl.oninput=()=>{s.opacity=+sl.value;state.skipSide=true;render();state.skipSide=false};
  mi(s.locked?ICON_UNLOCK:ICON_LOCK,L(s.locked?'mUnlock':'mLock'),()=>{hist();s.locked=!s.locked;render()});
  mi(ICON_EYE,L('mSolo'),()=>{const only=state.S.schedules.every(x=>x===s?x.visible:!x.visible);state.S.schedules.forEach(x=>x.visible=only?true:x===s);render()});
  mi(ICON_WS,L('mTransfer'),()=>openTransfer('schedule',s));
  mi('<span class="ic" style="margin:0">'+ICON_CAL+'</span>',L('mDelete'),()=>delSchedule(s),'d');
})}
function perMenu(anchor,q){rowMenu(anchor,(m,mi)=>{
  mi(chip(q.color),L('mColor'),()=>pickColor(anchor,q.color,v=>{hist();q.color=v;render()}));
  if(!q.external)mi(ICON_STATS,L('stMenu'),()=>openStats(q.id));
  mi(q.external?ICON_CHECK:'<span class="ic" style="margin:0"></span>',L('mExt'),()=>{hist();if(q.external)delete q.external;else q.external=true;render()});m.lastChild.title=L('extTip');
  mi(ICON_WS,L('pcMenu'),()=>openPeopleCopy(q));   // R-DATA-04
  mi('<span class="ic" style="margin:0">'+ICON_USER+'</span>',L('mDelete'),()=>delPerson(q),'d');
})}
function iconMenu(anchor,t){rowMenu(anchor,(m,mi,close)=>{
  el('div','oh',m).textContent=L('iconTitle');
  const g=el('div','igrid',m);
  Object.keys(TICONS).forEach(k=>{const b=el('button',k===t.icon?'on':'',g);b.type='button';b.innerHTML=tIcon(k);b.title=iconName(k);b.setAttribute('aria-label',iconName(k));
    b.onclick=()=>{close();if(k!==t.icon){hist();t.icon=k;render()}}});
})}
function tyMenu(anchor,t){rowMenu(anchor,(m,mi)=>{
  mi(chip(t.color),L('mStatColor'),()=>pickColor(anchor,t.color,v=>{hist();t.color=v;render()}));
  mi(tIcon(t.icon),L('mIcon'),()=>iconMenu([...document.querySelectorAll('.tysec .pick')].find(x=>x._ty===t.id)||anchor,t));   // the menu closed and the sidebar was redrawn: anchor on the new row
  mi(t.soft?ICON_CHECK:'<span class="ic" style="margin:0"></span>',L('mSoft'),()=>{hist();if(t.soft)delete t.soft;else t.soft=true;render()});m.lastChild.title=L('softTip');
  mi(tIcon(t.icon),L('mDelete'),()=>delType(t),'d');
})}
function delType(t){
  const lost=state.S.events.filter(e=>e.type===t.id).length;
  if(!confirm(L('confTy',{n:t.name})+(lost?L('confTyLost',{k:lost}):'')))return;hist();
  state.S.types=state.S.types.filter(x=>x!==t);state.S.events.forEach(e=>{if(e.type===t.id)delete e.type});render();
}
function gripFor(row,list,item,grp=list,tip='gripTip'){   // reorder a sidebar list by dragging the grip (or with the arrow keys while it has focus); grp = the rows shown together (a sub-group of list)
  const g=el('button','grip',row);g.type='button';g.innerHTML=ICON_GRIP;g.title=L(tip);g.setAttribute('aria-label',L('gripLbl',{n:item.name}));g._item=item;
  const move=to=>{const i=grp.indexOf(item);if(to===i||to<0||to>=grp.length)return false;const tg=grp[to];hist();
    list.splice(list.indexOf(item),1);list.splice(list.indexOf(tg)+(to>i?1:0),0,item);render();return true};   // lands just before/after the group neighbour it replaces
  g.onkeydown=ev=>{const d=ev.key==='ArrowUp'?-1:ev.key==='ArrowDown'?1:0;if(!d)return;ev.preventDefault();
    if(move(grp.indexOf(item)+d)){const b=[...document.querySelectorAll('#sbin .grip')].find(x=>x._item===item);if(b)b.focus()}};
  g.onpointerdown=ev=>{if(ev.button)return;ev.preventDefault();ev.stopPropagation();
    const rows=[...row.parentNode.children].filter(r=>r.classList.contains('sch')&&r.querySelector('.grip')),from=rows.indexOf(row);let to=from;row.classList.add('dragging');
    const clear=()=>rows.forEach(r=>r.classList.remove('dropb','dropa'));
    const mv=e=>{let k=rows.findIndex(r=>{const b=r.getBoundingClientRect();return e.clientY<b.top+b.height/2});if(k<0)k=rows.length;to=k>from?k-1:k;clear();
      if(to!==from)(rows[k]||rows[rows.length-1]).classList.add(rows[k]?'dropb':'dropa')};
    const up=()=>{document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);clear();row.classList.remove('dragging');if(to!==from)move(to)};
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up)};
  return g;
}
function secHead(parent,key,count,tipKey,ck,actFn,actTip,icon=ICON_PLUS){   // act: the section's own button on its header line (+, or View's reset)
  const h=el('div','sech',parent);
  const b=el('button','shbtn',h);b.innerHTML=(state.prefs[ck]?ICON_CR:ICON_CD)+`<span>${esc(L(key))}</span>`+(count==null?'':`<em>${count}</em>`);
  b.onclick=()=>{state.prefs[ck]=!state.prefs[ck];savePrefs();renderSide()};
  const tp=el('span','tip',h);tp.textContent='ⓘ';tp.title=L(tipKey);
  if(actFn){const a=el('button','eye',h);a.innerHTML=icon;a.title=L(actTip);a.onclick=actFn;return a}
}
export function renderSide(){
  const sb=$('sbin'),st=sb.scrollTop;sb.innerHTML='';
  const top=el('div','sbtop',sb);
  const fav=el('img','fav',top);fav.src=FAV;fav.alt='';
  const ttl=el('span','ttl',top);ttl.textContent=L('appTitle');
  const hb=el('button','eye help',top);hb.innerHTML=ICON_HELP;hb.title=L('helpTip');hb.onclick=openHelp;
  const gb=el('button','eye gear',top);gb.innerHTML=ICON_GEAR;gb.title=L('settings');gb.onclick=openSettings;
  const cl=el('button','eye xpand',top);cl.innerHTML=state.prefs.collapsed?ICON_CR:ICON_CL;cl.title=L(state.prefs.collapsed?'expandTip':'collapseTip');
  cl.onclick=()=>{state.prefs.collapsed=!state.prefs.collapsed;savePrefs();applyPrefs();renderSide()};
  {const lb=el('button','eye lvr',top);lb.id='lvR';lb.type='button';lb.onclick=()=>setLive(!state.live);
   const nb=el('button','eye lvnow',top);nb.id='lvF';nb.type='button';nb.innerHTML=ICON_NOW;nb.onclick=liveBack;
   const fb=el('button','eye lvfs',top);fb.id='lvFS';fb.type='button';fb.onclick=toggleFull;updLive()}   // full screen, above the stop button (R-GRID-15)   // a phone: Live View and its Now float (R-GRID-12)   // Live View one tap away on the collapsed rail (R-GRID-12)
  const body=el('div','sbbody',sb);
  const wb=el('button','wsbtn',body);wb.innerHTML=`<span class="ic">${ICON_WS}</span><span class="wsn"></span><i class="udot"></i><span class="chev">${ICON_CD}</span>`;
  wb.querySelector('.wsn').textContent=cw().name;const wd=isDirty();if(wd){const d=wb.querySelector('.udot');d.classList.add('on');d.setAttribute('role','img');d.setAttribute('aria-label',L('unsaved'))}   // its room is always kept (R-UI-02)
  wb.title=L('wsMenuTip')+(state.S.desc?'\n'+state.S.desc:'')+'\n'+wsTimes(cw()).join('\n')+(wd?'\n• '+L('unsaved'):'');wb.onclick=()=>wsMenu(wb);
  if(state.S.color){wb.classList.add('wscol');wb.style.setProperty('--wsc',state.S.color)}   // the workspace's colour (R-DATA-10)
  const sg=el('div','seg',body);
  [['events','modeEv'],['phases','modePh']].forEach(([m,k])=>{const b=el('button',state.editMode===m?'on':'',sg);b.textContent=L(k);b.title=L('modeTip');
    b.onclick=()=>{if(state.editMode===m)return;state.editMode=m;state.selK=null;if(m==='phases'&&state.S.rhythms.length&&!vrhythm())state.S.rhythms[0].visible=true;render()}});
  const tb=el('div','tbar',body);
  const tbtn=(icon,tip,fn,id,cls)=>{const b=el('button',cls||'',tb);b.innerHTML=icon;b.title=tip;b.setAttribute('aria-label',tip);b.onclick=fn;if(id)b.id=id;return b};
  tbtn(ICON_PLUS,L(state.editMode==='phases'?'addPhT':'addEvT'),()=>openDlg(null),null,'p');
  tbtn(ICON_UNDO,L('undoTip'),undo,'undoB');tbtn(ICON_REDO,L('redoTip'),redo,'redoB');updUR();
  const ad=anyDirty(),sv=tbtn(ICON_SAVE,L('saveTip')+(ad?'\n• '+L('unsaved'):''),()=>xdlg({title:L('saveTitle'),body:`<p>${esc(L('saveBody'))}</p>`,stack:true,buttons:[{label:L(state.memKey?'toMemP':'toMem'),cls:'p',fn:()=>saveTo('mem')},{label:L('toFile'),fn:()=>saveTo('file')},{label:L('toLink'),fn:()=>saveTo('link')},{label:L('toIcs'),fn:()=>saveTo('ics')},{label:L('cancel'),dismiss:true}]}));
  sv.id='saveB';if(ad)el('i','udot on',sv);   // any workspace, not only this one (R-UI-02)
  tbtn(ICON_FOLDER,L('loadTip'),()=>xdlg({title:L('loadTitle'),body:`<p>${esc(L('loadBody'))}</p>`,stack:true,buttons:[{label:L(state.memKey?'toMemP':'toMem'),cls:'p',fn:loadMem},{label:L('toFile'),fn:()=>$('file').click()},{label:L('cancel'),dismiss:true}]}));
  tbtn(ICON_PRINT,L('printTip'),ev=>{const one=()=>state.focusD!=null?printDay(state.focusD):printSchedule();   // prints what is on screen
    if(cyc()<2)return one();rowMenu(ev.currentTarget,(m,mi)=>{mi(ICON_PRINT,state.allWk?L('prView'):L('prThis',{n:state.curWk}),one);mi(ICON_PRINT,L('prAll'),printAll)})});   // with a cycle: this week or every week (R-CYC-12)
  tbtn(ICON_STATS,L('stTip'),()=>openStats());
  // schedules
  const s1=el('div','sec',body);
  secHead(s1,'schH',state.S.schedules.length,'schHTip','secSch',()=>{const n=prompt(L('pSch'));if(!n)return;hist();state.S.schedules.push({id:uid(),name:n,color:PAL[state.S.schedules.length%PAL.length],opacity:1,locked:false,visible:true});render()},'addSchTip');
  if(!state.prefs.secSch)state.S.schedules.forEach(s=>{
    const r=el('div','sch'+(s.visible?'':' off'),s1);gripFor(r,state.S.schedules,s,state.S.schedules,'gripSchTip');   // the order: a new event's schedule, lists and printouts (R-SCH-05)
    eyeBtn(r,s.visible,()=>{s.visible=!s.visible;render()});
    iconPicker(r,ICON_CAL,s.color,v=>{hist();s.color=v;render()}).style.opacity=Math.max(.35,s.opacity??1);
    const n=el('input','',r);n.type='text';n.value=s.name;n.setAttribute('aria-label',L('nmSch'));n.onchange=()=>{const v=n.value.trim().slice(0,200)||s.name;if(v!==s.name){hist();s.name=v}render()};
    if(s.locked){const lk=el('span','ic',r);lk.innerHTML=ICON_LOCK;lk.style.color='#e8912d';lk.title=L('lockTip')}
    const mb=el('button','eye',r);mb.innerHTML=ICON_MORE;mb.title=L('moreTip');mb.onclick=()=>schMenu(mb,s);
  });
  // people
  const s2=el('div','sec',body);
  secHead(s2,'pplH',state.S.people.length,'pplTip','secPpl',()=>{const n=prompt(L('pPer'));if(!n)return;hist();state.S.people.push({id:uid(),name:n.trim(),color:PAL[state.S.people.length%PAL.length],visible:true});render()},'addPerTip');
  // external people (R-PPL-04) sit in their own sub-group, collapsed by default (prefs.secExt !== false)
  const ours=ourPeople(),exts=state.S.people.filter(q=>q.external);
  const pRow=(q,box,grp)=>{
    const r=el('div','sch'+(q.visible?'':' off'),box);gripFor(r,state.S.people,q,grp);
    eyeBtn(r,q.visible,()=>{q.visible=!q.visible;render()});
    iconPicker(r,ICON_USER,q.color,v=>{hist();q.color=v;render()});
    const n=el('input','',r);n.type='text';n.value=q.name;n.setAttribute('aria-label',L('nmPpl'));n.onchange=()=>{const v=n.value.trim().slice(0,200)||q.name;if(v!==q.name){hist();q.name=v}render()};
    if(q.external){const x=el('span','ic extb',r);x.innerHTML=ICON_EXT;x.title=L('mExt');x.setAttribute('aria-label',L('mExt'))}
    const mb=el('button','eye',r);mb.innerHTML=ICON_MORE;mb.title=L('moreTip');mb.onclick=()=>perMenu(mb,q);
  };
  if(!state.prefs.secPpl){
    ours.forEach(q=>pRow(q,s2,ours));
    if(exts.length){
      const shut=state.prefs.secExt!==false,h=el('div','subh',s2),b=el('button','shbtn',h),off=exts.filter(q=>!q.visible).length;
      b.innerHTML=(shut?ICON_CR:ICON_CD)+`<span>${esc(L('extGrp'))}</span><em>${exts.length}</em>`+(shut&&off?`<small>${esc(L('extHid',{n:off}))}</small>`:'');
      b.setAttribute('aria-expanded',String(!shut));b.onclick=()=>{state.prefs.secExt=!shut;savePrefs();renderSide()};
      const tp=el('span','tip',h);tp.textContent='ⓘ';tp.title=L('extGrpTip');
      if(!shut){const g=el('div','extg',s2);exts.forEach(q=>pRow(q,g,exts))}
    }
  }
  // activity types
  const s5=el('div','sec tysec',body);
  secHead(s5,'tyH',state.S.types.length,'tyTip','secTyp',()=>{const n=prompt(L('pTy'));if(!n||!n.trim())return;hist();state.S.types.push({id:uid(),name:n.trim().slice(0,200),color:PAL[state.S.types.length%PAL.length],icon:'dot',visible:true});render()},'addTyTip');
  if(!state.prefs.secTyp)state.S.types.forEach(t=>{
    const r=el('div','sch'+(t.visible!==false?'':' off'),s5);gripFor(r,state.S.types,t,state.S.types,'gripTyTip');   // the order is the order of statistics and of the dialog's list (R-TYP-05)
    eyeBtn(r,t.visible!==false,()=>{t.visible=t.visible===false;render()});   // view state: not undoable, not an unsaved change (R-TYP-04)
    const ib=el('span','ic pick',r);ib.style.color=t.color;ib.innerHTML=tIcon(t.icon);ib.title=L('iconTip');ib._ty=t.id;ib.onclick=()=>iconMenu(ib,t);
    const n=el('input','',r);n.type='text';n.value=t.name;n.setAttribute('aria-label',L('tyH'));n.onchange=()=>{const v=n.value.trim().slice(0,200)||t.name;if(v!==t.name){hist();t.name=v}render()};
    const mb=el('button','eye',r);mb.innerHTML=ICON_MORE;mb.title=L('moreTip');mb.onclick=()=>tyMenu(mb,t);
  });
  const s3=el('div','sec',body);
  secHead(s3,'rhH',state.S.rhythms.length,'rhTip','secRh',()=>{const n=prompt(L('pRh'),L('rhDefault'));if(!n)return;hist();state.S.rhythms.forEach(x=>x.visible=false);state.S.rhythms.push({id:uid(),name:n.trim(),visible:true});render()},'addRhTip');
  if(!state.prefs.secRh){
    state.S.rhythms.forEach(rh=>{
      const r=el('div','sch'+(rh.visible?'':' off'),s3);gripFor(r,state.S.rhythms,rh,state.S.rhythms,'gripRhTip');   // the order: the rhythm Phases mode shows first, lists (R-PHS-09)
      const eb=eyeBtn(r,rh.visible,()=>{if(rh.visible)rh.visible=false;else state.S.rhythms.forEach(x=>x.visible=x===rh);render()});eb.title=L('rhEye');
      const ic=el('span','ic',r);ic.innerHTML=ICON_RHYTHM;
      const n=el('input','',r);n.type='text';n.value=rh.name;n.setAttribute('aria-label',L('nmRh'));n.onchange=()=>{const v=n.value.trim().slice(0,200)||rh.name;if(v!==rh.name){hist();rh.name=v}render()};
      const ag=el('button','eye',r);ag.innerHTML=ICON_AGENDA;ag.title=L('rhAgTip');ag.onclick=()=>openRhythmAgenda(rh);
      const mb=el('button','eye',r);mb.innerHTML=ICON_MORE;mb.title=L('moreTip');mb.onclick=()=>rowMenu(mb,(m,mi)=>{mi(ICON_WS,L('mTransfer'),()=>openTransfer('rhythm',rh));mi('<span class="ic" style="margin:0">'+ICON_RHYTHM+'</span>',L('mDelete'),()=>delRhythm(rh),'d')});
    });
    const orow=el('div','sch',s3),oi=el('span','ic',orow);oi.innerHTML=ICON_OPAC;oi.title=L('phOp');
    const sl=el('input','op',orow);sl.type='range';sl.min=.05;sl.max=1;sl.step=.05;sl.value=state.S.phaseOpacity;sl.title=L('phOp');
    sl.oninput=()=>{state.S.phaseOpacity=+sl.value;state.skipSide=true;render();state.skipSide=false};
  }
  // tools (R-UI-11): Live View and temporary ways of looking at the week; per-browser view state
  const s6=el('div','sec tsec',body);
  secHead(s6,'toolsH',null,'toolsTip','secTools');
  if(!state.prefs.secTools){
    {const r=el('div','lvrow',s6),b=el('button','',r),c=el('button','',r);b.id='lvB';b.type='button';b.onclick=()=>setLive(!state.live);   // live view (R-GRID-12)
     c.id='lvC';c.type='button';c.innerHTML=ICON_NOW+'<span></span>';c.querySelector('span').textContent=L('lvNow');c.title=L('lvNowTip');c.onclick=liveBack;
     const f=el('button','',r);f.id='lvFC';f.type='button';f.onclick=toggleFull;updLive()}   // full screen, after Stop and Now (R-GRID-15)
    const tck=(label,tip,get,set)=>{const l=el('label','zck',s6),c=el('input','',l);c.type='checkbox';c.setAttribute('role','switch');c.checked=get();el('span','',l).textContent=L(label);l.title=L(tip);
      c.onchange=()=>{set(c.checked);savePrefs();render()};return c};
    tck('nowLine','nowLineTip',()=>state.prefs.nowLine,v=>{state.prefs.nowLine=v});   // R-GRID-04
    tck('hlNoTy','hlNoTyTip',()=>state.prefs.hlNoType,v=>{state.prefs.hlNoType=v});
    tck('hlOpen','hlOpenTip',()=>state.prefs.hlOpen,v=>{state.prefs.hlOpen=v});   // open time (R-UI-19): while on, its level under it
    if(state.prefs.hlOpen){const sg=el('div','seg oplv',s6);sg.setAttribute('role','group');sg.setAttribute('aria-label',L('opLv'));
      [[1,'opLv1','opLv1Tip'],[2,'opLv2','opLv2Tip'],[3,'opLv3','opLv3Tip']].forEach(([v,k,tp])=>{const b=el('button',state.prefs.openLv===v?'on':'',sg);b.type='button';b.textContent=L(k);b.title=L(tp);b.setAttribute('aria-pressed',String(state.prefs.openLv===v));
        b.onclick=()=>{state.prefs.openLv=v;savePrefs();render()}});
      const mr=el('div','opmin',s6),ml=el('span','',mr),ms=el('div','seg opmn',mr);ml.textContent=L('opMin');mr.title=L('opMinTip');ms.setAttribute('role','group');ms.setAttribute('aria-label',L('opMinA'));   // the shortest stretch shown
      [0,30,60,120].forEach(v=>{const b=el('button',state.prefs.openMin===v?'on':'',ms);b.type='button';b.textContent=v?fmtLen(v):L('opMin0');b.setAttribute('aria-pressed',String(state.prefs.openMin===v));
        b.onclick=()=>{state.prefs.openMin=v;savePrefs();render()}})}
    tck('colByT','colByTTip',()=>state.prefs.colBy==='t',v=>{state.prefs.colBy=v?'t':''});   // the two colour modes exclude each other
    tck('colByP','colByPTip',()=>state.prefs.colBy==='p',v=>{state.prefs.colBy=v?'p':''});
    tck('lanesFix','lanesFixTip',()=>state.prefs.lanesFix,v=>{state.prefs.lanesFix=v});   // R-EVT-23
  }
  // view (R-GRID-07): the size of the grid, the days and hours it shows (R-GRID-13, R-GRID-02) and its text size; per-browser view state
  const s4=el('div','sec zsec',body);
  // Reset view acts on the whole section, so it is the section's header button, like the + of the others (R-GRID-07)
  const resetView=()=>{if(phone()){state.prefs.rowHP=100;state.prefs.fitHP=false;state.prefs.colWP=110;state.prefs.fitWP=true}else{state.prefs.rowH=48;state.prefs.fitH=true;state.prefs.colW=110;state.prefs.fitW=true}state.prefs.txt=100;delete state.prefs.hours[state.curId];delete state.prefs.days[state.curId];savePrefs();zoomRender();renderSide()};
  {const rb=secHead(s4,'zoomH',null,'zoomNote','secZoom',resetView,phone()?'zoomResetTipP':'zoomResetTip',ICON_RESET);rb.className='zreset';rb.type='button';el('span','',rb).textContent=L('zoomReset')}   // a small button with its name, not an icon alone
  if(!state.prefs.secZoom){
    // a slider under its label line; a size has its Fit switch on that line, and while it is on the slider is disabled and shows the fitted size (updZoomUI)
    const zsl=(label,key,min,max,step,unit,fit,fitL,fitTip)=>{const r=el('div','zrow',s4);el('span','',r).textContent=L(label);
      if(fit){const l=el('label','zck',r),c=el('input','',l);c.type='checkbox';c.setAttribute('role','switch');c.checked=state.prefs[fit];c.setAttribute('aria-label',L(fitL));el('span','',l).textContent=L('zoomFit');l.title=L(fitTip);
        c.onchange=()=>{if(!c.checked)state.prefs[key]=fitted(key);state.prefs[fit]=c.checked;savePrefs();zoomRender();renderSide()}}   // unticking keeps the fitted size, so nothing jumps
      const i=el('input','',r);i.type='range';i.min=min;i.max=max;i.step=step;i.value=state.prefs[key];i.dataset.z=key;i.disabled=!!fit&&state.prefs[fit];i.setAttribute('aria-label',L(label));i.title=L(i.disabled?(fit.startsWith('fitW')?'zoomOffW':'zoomOffH'):key==='txt'?'zoomTxtTip':label);
      const v=el('span','zv',r);v.textContent=state.prefs[key]+unit;i.oninput=()=>{state.prefs[key]=+i.value;v.textContent=i.value+unit;savePrefs();zoomRender()}};
    zsl('zoomCol',WK(),70,1000,10,' px',FWK(),'zoomFitW','zoomFitWTip');
    zsl('zoomRow',RH(),24,120,4,' px/h',FH(),'zoomFitH','zoomFitHTip');
    el('div','zsep',s4);
    const ab=d=>DAYS[d].slice(0,3);
    rangeRow(s4,{cls:'zdays',label:'zoomDays',tip:'zoomDaysTip',knobs:['daysFrom','daysTo'],min:0,max:6,gap:0,ticks:DAY2[state.lang],get:()=>daysOf(state.curId),
      set:(a,b)=>{if(a===DAYS0[0]&&b===DAYS0[1])delete state.prefs.days[state.curId];else state.prefs.days[state.curId]=[a,b]},vt:d=>DAYS[d],txt:(a,b)=>a===b?ab(a):ab(a)+'–'+ab(b)});
    rangeRow(s4,{cls:'zhrs',label:'zoomHrs',tip:'zoomHrsTip',knobs:['hrsFrom','hrsTo'],min:0,max:24,gap:1,get:()=>hrsOf(state.curId),
      set:(a,b)=>{if(a===HRS0[0]&&b===HRS0[1])delete state.prefs.hours[state.curId];else state.prefs.hours[state.curId]=[a,b]},vt:h=>hourLabel(h%24),txt:(a,b)=>hourLabel(a)+'–'+hourLabel(b%24)});
    el('div','zsep',s4);zsl('zoomTxt','txt',80,160,10,' %');
    {const l=el('label','zck dsw',s4),c=el('input','',l);c.type='checkbox';c.setAttribute('role','switch');c.checked=descOn(state.curId);el('span','',l).textContent=L('descSw');l.title=L('descSwTip');   // with the text size: both are about the text in the boxes (R-EVT-25)
     c.onchange=()=>{if(c.checked)state.prefs.desc[state.curId]=true;else delete state.prefs.desc[state.curId];savePrefs();render()}}
    updZoomUI();
  }
  sb.scrollTop=st;
}
// Days shown (R-GRID-13) and Hours shown (R-GRID-02): two knobs on one track for this workspace's first and last day, or its first hour and the
// hour the grid ends; they cannot cross (o.gap apart: days may meet, hours stay an hour apart); per-browser view state, never undoable
function rangeRow(parent,o){
  const r=el('div','zrow '+o.cls,parent);el('span','',r).textContent=L(o.label);r.title=L(o.tip);
  const t=el('div','hrs2',r),fill=el('div','fill',t),v=el('span','zv',r),ins=o.knobs.map(k=>{const i=el('input','',t);i.type='range';i.min=o.min;i.max=o.max;i.step=1;i.setAttribute('aria-label',L(k));i.title=L(o.tip);return i});
  if(o.ticks){const tk=el('div','zticks',t);tk.setAttribute('aria-hidden','true');o.ticks.forEach((x,k)=>{const n=el('span','',tk);n.textContent=x;n.style.setProperty('--k',k/(o.ticks.length-1))})}   // the day names under the knobs' places
  const f=x=>(x-o.min)/(o.max-o.min);
  const show=()=>{const [a,b]=o.get();ins[0].value=a;ins[1].value=b;ins.forEach(i=>i.setAttribute('aria-valuetext',o.vt(+i.value)));v.textContent=o.txt(a,b);
    t.style.setProperty('--a',f(a));t.style.setProperty('--b',f(b));t.classList.toggle('lo',f(a)>.5)};   // the start knob lies on top in the right half, so two close knobs can still be parted
  const set=(a,b)=>{o.set(a,b);savePrefs();show();zoomRender()};
  ins[0].oninput=()=>{const b=o.get()[1];set(Math.min(+ins[0].value,b-o.gap),b)};
  ins[1].oninput=()=>{const a=o.get()[0];set(a,Math.max(+ins[1].value,a+o.gap))};
  show();fill.setAttribute('aria-hidden','true');
}
// the "N hidden" pill (R-GRID-09): opens the sidebar on View and focuses the start knob of the hours shown, or of the days shown when only days hide something
export function goView(days){
  state.prefs.collapsed=false;state.prefs.secZoom=false;savePrefs();applyPrefs();renderSide();
  const i=document.querySelector(days?'#sbin .zdays input':'#sbin .zhrs input');if(i){if(i.scrollIntoView)i.scrollIntoView({block:'nearest'});i.focus()}
}
function delRhythm(rh){
  const lost=state.S.phases.filter(p=>p.rhythms.length===1&&p.rhythms[0]===rh.id).length;
  if(!confirm(L('confRh',{n:rh.name})+(lost?L('confRhLost',{k:lost}):'')))return;hist();
  state.S.rhythms=state.S.rhythms.filter(x=>x!==rh);
  state.S.phases.forEach(p=>p.rhythms=p.rhythms.filter(i=>i!==rh.id));
  state.S.phases=state.S.phases.filter(p=>p.rhythms.length);
  render();
}
export const wkSuf=()=>cyc()>1?' — '+(state.allWk?L('wkAllT'):wkLabel(state.curWk)):'';
export const wkH1=txt=>{const c=!state.allWk&&wkCol(state.curWk);return c?`<h1 class="wkh" style="--wkc:${esc(c)}">${esc(txt)}</h1>`:'<h1>'+esc(txt)+'</h1>'};   // printed titles carry the week's colour (R-CYC-17)   // printed titles name the week of a cycle (R-CYC-12)
function schedPage(){
  const c=withPrintScale(()=>$('grid').cloneNode(true));c.removeAttribute('id');c.querySelectorAll('.now').forEach(n=>n.remove());
  const w=el('div');w.innerHTML=wkH1(L('printTitle')+wkSuf())+metaLine();w.append(c);return w;
}
export function printSchedule(){doPrint(schedPage(),state.allWk)}   // every week side by side prints across the page (R-CYC-19)
// fn drawn with one week shown (w), as when every week is side by side a page or day view is printed (R-CYC-19)
export function oneWeek(w,fn){const a=state.allWk,c=state.curWk;state.allWk=false;state.curWk=w;try{return fn()}finally{state.allWk=a;state.curWk=c;render()}}
function printAll(){   // every week of the cycle, one page each (the focused day of each week while focused)
  const w0=state.curWk,a0=state.allWk,out=el('div');state.allWk=false;
  try{for(let w=1;w<=cyc();w++){state.curWk=w;const pg=state.focusD!=null?dayPage(state.focusD):schedPage();if(w>1)pg.className='pgb';out.append(pg)}}finally{state.curWk=w0;state.allWk=a0;render()}
  doPrint(out,false);
}
function delPerson(q){
  if(!confirm(L('confPer',{n:q.name})))return;hist();
  state.S.people=state.S.people.filter(x=>x!==q);
  state.S.events.forEach(e=>{e.involved=e.involved.filter(i=>i!==q.id);if(e.owner===q.id)delete e.owner;e.slots.forEach(s=>{if(s.person===q.id)s.person='';if(s.inv)s.inv=s.inv.filter(i=>i!==q.id)})});
  render();
}
function delSchedule(s){
  const lost=state.S.events.filter(e=>e.schedules.length===1&&e.schedules[0]===s.id).length;
  if(!confirm(L('confSch',{n:s.name})+(lost?L('confLost',{k:lost}):'')))return;hist();
  state.S.schedules=state.S.schedules.filter(x=>x!==s);
  state.S.events.forEach(e=>e.schedules=e.schedules.filter(i=>i!==s.id));
  state.S.events=state.S.events.filter(e=>e.schedules.length);
  render();
}
