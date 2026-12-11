import {canonicalPageIndex} from './catalog_from_html_v20.js?v=unit-cache';
import {drawNumberText} from './number_layout_v25.js';
import {openCorrection} from './correction_v25.js?v=recovery-after-save';
import {classicTargets} from './targets_v20.js';
import * as R from '../review/core_v12.js';
import {emptyData,applyNative,revision,pixels,nativeItems} from './model_v19.js';
import {markerColors,markerChannel,markerLabel,textAt} from '../materials/editor_model_v16.js?v=marker-toggles';
const make=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
export async function initClassicEditor(){
 const A=window.KopuriReviewAdapter,stage=document.getElementById('stage');if(!A?.pages||!stage)return;
 const link=make('link');link.rel='stylesheet';link.href=new URL('./editor_v21.css?v=save-recovery',import.meta.url);document.head.append(link);
 const source=new Map(A.pages().map(p=>[p.key,structuredClone(p)])),canvas=make('canvas');canvas.className='kc-canvas';stage.append(canvas);
 const launch=make('button','古プリを編集');launch.className='kc-edit-button';launch.hidden=true;const pageLine=make('div');pageLine.className='kc-page-line';const pageInfo=document.getElementById('pageInfo');pageInfo.before(pageLine);pageLine.append(pageInfo,launch);
 const tools=make('div');tools.className='kc-tools';tools.hidden=true;const status=make('output');status.setAttribute('role','status');
 const dialog=make('dialog');dialog.className='kc-editor';dialog.setAttribute('aria-label','古プリの編集');document.body.append(dialog);document.querySelector('.controls').append(tools);
 const greenToggle=document.getElementById('greenToggle');
 const yellowLabel=make('label');yellowLabel.className='switchWrap greenControl yellowControl';
 const yellowSwitch=make('span');yellowSwitch.className='switch yellow';
 const yellowToggle=make('input');yellowToggle.type='checkbox';yellowToggle.id='yellowToggle';
 const yellowSlider=make('span');yellowSlider.className='slider';
 yellowSwitch.append(yellowToggle,yellowSlider);yellowLabel.append(yellowSwitch,'黄色マーカー');
 greenToggle.closest('label').after(yellowLabel);
 const switches=['orangeToggle','greenToggle','yellowToggle'].map(id=>document.getElementById(id));
 const originals=[...source.values()],revisions=new Map();
 function originalRevision(key){
  if(!revisions.has(key))revisions.set(key,revision(source.get(key),originals));
  return revisions.get(key);
 }
 let documents=new Map(),unitRequest=null,unitExpires=0,correctionDraft=null,reopen=false,watchStatus=()=>{};let page=null,doc=null,published=null,version=0,editing=false,preview=false,uid=null,selected=null,pending=null,loaded=0,localTail=Promise.resolve(),drawLayer=null,dirty=false,undo=[],redo=[],working=false;
 let starting=false,restoreOwner=null,hasServerDraft=false;
 const recovery=make('section');recovery.className='kc-draft-recovery';recovery.hidden=true;
 recovery.setAttribute('aria-label','端末の下書き');tools.before(recovery);
 let oldSwitches=null,composer=null,compatible=true,placementClick=null;
 const editURL=new URL(location.href);
 let openRequested=editURL.searchParams.get('edit')==='1'&&editURL.searchParams.get('page')===A.page()?.key;
 let ready=false;
 async function openFromLink(){
  const {auth,sessionExpired,account}=R.state();
  if(!openRequested||!ready||!compatible||!auth||sessionExpired||!account.shared_notes_admin)return;
  openRequested=false;
  const destination=new URL(location.href);
  destination.searchParams.delete('edit');
  history.replaceState(history.state,'',destination);
  if(page.key===editURL.searchParams.get('page'))await openEditorButton();
 }
 document.addEventListener('click',e=>{if(placementClick&&Date.now()-placementClick.at<500&&Math.hypot(e.clientX-placementClick.x,e.clientY-placementClick.y)<8){placementClick=null;e.preventDefault();e.stopImmediatePropagation()}},{capture:true});
 const key=()=>`classic:draft:${uid}:${page.key}`;
 function message(s){status.textContent=s;watchStatus(s);status.classList.toggle('kc-warning',/失敗|未確認|競合|更新|保持|設定/.test(s))}
 function api(path,options={}){return R.api('/classic-edits/'+path,options)}
 function unitDocuments(){
  if(!unitRequest||Date.now()>=unitExpires){
   unitExpires=Infinity;
   unitRequest=R.api('/classic-edits/_unit?pages='+[...source.keys()].join(','),{},null).then(response=>{
    unitExpires=Date.now()+60000;
    return new Map(response.pages.filter(n=>source.has(n.page_key)&&n.data.fingerprint===originalRevision(n.page_key)).map(n=>[n.page_key,n.data]));
   }).catch(error=>{unitRequest=null;throw error});
  }
  return unitRequest;
 }
 function local(){if(!uid||!page||!editing)return Promise.resolve();const k=key(),value=dirty||pending||composer||correctionDraft?{correction:correctionDraft&&structuredClone(correctionDraft),composer:composer&&structuredClone(composer),data:structuredClone(doc),version,pending:pending&&structuredClone(pending)}:undefined;localTail=localTail.catch(()=>{}).then(()=>R.change(k,()=>value));return localTail}
 function enabled(){if(!editing||working||pending)throw Error('未完了の保存を再送するか、編集状態を確認してください')}
 const safe=fn=>async e=>{try{await fn(e)}catch(e){if(!pending)message(e.message);if(dialog.open){let n=dialog.querySelector('.kc-warning');if(!n){n=make('p');n.className='kc-warning';dialog.prepend(n)}n.textContent=e.message}}};
 function btn(text,fn){const b=make('button',text);b.type='button';b.onclick=safe(fn);return b}
 const reconcile=btn('競合・保存内容を確認',()=>{dialog.replaceChildren(make('h2','未完了の保存を確認'),make('p','まず再送を試してください。別端末との競合が続く場合は、編集を書き出したうえで最新の内容を確認できます。'),btn('編集を書き出す',backup),btn('入力を残して最新版に合わせる',async()=>{if(!confirm('サーバーの最新内容を取得し、この端末の入力を次の保存に使いますか？次に保存するとサーバーの下書きを置き換えます。'))return;const r=await api(page.key+'?edit=1');version=r.version;published=r.published;pending=null;dirty=true;await local();paint();show()}),btn('端末の変更を破棄して最新を読む',async()=>{if(!confirm('端末の未保存入力と未完了操作を破棄しますか？必要なら先に書き出してください。'))return;const r=await api(page.key+'?edit=1');doc=r.draft||emptyData(source.get(page.key),[...source.values()]);version=r.version;published=r.published;pending=null;composer=null;dirty=false;await local();paint();show()}),btn('閉じる',()=>dialog.close()));if(!dialog.open)dialog.showModal()}),backupButton=btn('編集を書き出す',backup);
 const openButton=btn('編集メニュー',()=>show()),testButton=btn('表示を試す',()=>{preview=!preview;testButton.textContent=preview?'編集表示に戻す':'表示を試す';paint()}),saveButton=btn('下書きを保存',()=>operation('save')),pubButton=btn('公開する',publishDraft),retry=btn('未完了の操作を再送',()=>{if(pending)return operation(pending.action)}),cancelDraw=btn('配置を中止',()=>stopDraw()),closeButton=btn('編集を終了',()=>end());
 for(const b of [openButton,closeButton,retry,reconcile])b.classList.add('kc-main-action');retry.hidden=true;cancelDraw.hidden=true;const canonicalLink=make('a','正規のNo.ページを開く');canonicalLink.hidden=true;
 tools.append(openButton,testButton,saveButton,pubButton,retry,reconcile,backupButton,cancelDraw,closeButton,canonicalLink,status);
 function lock(){for(const b of [openButton,testButton,saveButton,pubButton,closeButton])b.hidden=!editing;for(const b of [openButton,testButton,saveButton,pubButton])b.disabled=working||!!pending;retry.hidden=!editing||!pending||working;reconcile.hidden=!editing||!pending||working;backupButton.hidden=!editing;launch.disabled=starting;launch.hidden=!navigator.onLine||!compatible||!page||R.state().sessionExpired||!R.state().account.shared_notes_admin||editing;watchStatus(status.textContent)}
 function stopDraw(){drawLayer?.remove();drawLayer=null;cancelDraw.hidden=true}
 function notify(){stage.classList.toggle('kc-editing',editing);const result=classicTargets(page,editing?doc:published,source);window.KopuriClassicTargets=window.KopuriClassicTargets||{};window.KopuriClassicSuppressed=window.KopuriClassicSuppressed||{};window.KopuriClassicSuppressed[page.key]=result.suppressed;window.KopuriClassicTargets[page.key]=result.targets;document.dispatchEvent(new Event('kopuri:classic-edits'))}
 function editedNumber(n){const original=nativeItems(source.get(page.key),[...source.values()]).find(o=>o.ref===n.ref);return !original||n.text!==original.text||n.font_size!==original.font_size||n.rect.some((v,i)=>Math.abs(v-original.rect[i])>.000001)}
 let appliedPage,appliedData,appliedDocuments,notifiedPage,notifiedData,wasEditing,yellowMasks=[];
 function finishPaint(data){
  if(editing||wasEditing||notifiedPage!==page||notifiedData!==data){
   notifiedPage=page;notifiedData=data;wasEditing=editing;
   notify();
  }
  lock();
 }
 function paint(){if(!page)return;stage.classList.toggle('kc-editing',editing);const data=editing?doc:published;
  if(editing||wasEditing||appliedPage!==page||appliedData!==data||appliedDocuments!==documents){
   applyNative(page,A.pages(),source,data,documents);
   yellowMasks=(page.greenHide||[]).filter(r=>markerChannel(r.color)==='yellow');
   if(yellowMasks.length)page.greenHide=page.greenHide.filter(r=>markerChannel(r.color)==='green');
   appliedPage=page;appliedData=data;appliedDocuments=documents;
  }
  A.redraw();if(!yellowMasks.length&&!editing&&!data?.annotations?.length&&!data?.native?.some(n=>n.kind==='orange'&&n.enabled&&editedNumber(n))&&![...documents.values(),data].some(d=>d?.pairs?.some(n=>n.enabled))){if(canvas.width!==1)canvas.width=1;if(canvas.height!==1)canvas.height=1;finishPaint(data);return}const ctx=canvas.getContext('2d');if(canvas.width!==page.width)canvas.width=page.width;if(canvas.height!==page.height)canvas.height=page.height;ctx.clearRect(0,0,canvas.width,canvas.height);
  stage.classList.toggle('kc-editing',editing);const view=A.view(),active=view.mode==='range'&&!view.drawing?view.ranges:[],ed=editing&&!preview;
  const draw=(shown)=>{if(!shown.yellow){ctx.fillStyle=markerColors.yellow;for(const {x,y,width,height} of yellowMasks)ctx.fillRect(x,y,width,height)}for(const [key,d]of new Map([...documents,[page.key,data]]))for(const pair of d?.pairs||[]){if(!pair.enabled)continue;if(pair.answer_page===page.key){ctx.fillStyle='#fff';ctx.fillRect(...pixels(pair.answer_rect,page))}if(key===page.key&&(ed||shown.orange)){drawNumberText(ctx,pixels(pair.body_rect,page),pair.text,pair.font_size)}}if(ed||shown.orange)for(const n of data?.native||[]){if(n.kind==='orange'&&n.enabled&&n.text&&(ed||editedNumber(n)))drawNumberText(ctx,pixels(n.rect,page),n.text,n.font_size)}for(const a of data?.annotations||[]){const [x,y,w,h]=pixels(a.rect,page);if(a.kind==='white-cover'||a.kind==='text'&&a.cover){ctx.fillStyle='#fff';ctx.fillRect(x,y,w,h)}
   if(a.kind==='text'){if(!ed&&a.color!=='black'&&!shown[a.color])continue;ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.fillStyle={orange:'#e6812b',red:'#d12424',green:'#168245',black:'#20252b'}[a.color];ctx.font=`700 ${a.font_size}px sans-serif`;ctx.textBaseline='top';a.text.split('\n').forEach((s,i)=>ctx.fillText(s,x+2,y+2+i*a.font_size*1.15));ctx.restore()}
   else if(a.kind==='green-mask'){ctx.fillStyle=ed||shown[markerChannel(a.color)]?(a.color||markerColors.green)+'44':a.color||markerColors.green;ctx.fillRect(x,y,w,h)}else if(a.kind==='red-mask'&&(ed||!shown.red)){ctx.fillStyle=ed?'#ff5f5f44':'#fff';ctx.fillRect(x,y,w,h)}
   if(ed){ctx.strokeStyle='#1785c2';ctx.lineWidth=2;ctx.strokeRect(x,y,w,h)}
  }};
  const shown={orange:view.orange,red:view.orange,green:view.green,yellow:yellowToggle.checked,black:true};if(active.length&&!ed){draw({orange:false,red:false,green:false,yellow:false,black:true});ctx.save();ctx.beginPath();active.forEach(r=>{const q=pixels(r,page);ctx.rect(...q)});ctx.clip();ctx.clearRect(0,0,page.width,page.height);draw(shown);ctx.restore()}else draw(shown);
  if(ed)for(const n of doc.native){if(!n.enabled)continue;ctx.strokeStyle=n.kind==='green'?'#16866f':'#de6f3c';ctx.lineWidth=2;ctx.strokeRect(...pixels(n.rect,page))}finishPaint(data);
 }
 function update(fn){enabled();undo.push(structuredClone(doc));if(undo.length>50)undo.shift();redo=[];fn();dirty=true;local().catch(e=>message('端末への退避に失敗：'+e.message));paint();message('未保存の編集があります（この端末に保持）')}
 async function publishDraft(){
  if(working||pending||!confirm('このページの編集を全員に公開しますか？'))return;
  if(dirty||!hasServerDraft)await operation('save',true);
  await operation('publish');
 }
 async function operation(action,forceSave=false){
  if(working)return;if(correctionDraft&&!pending)throw Error('番号対応の選択が残っています。「対応を登録」または「選択を解除」を押してください');if(composer&&!pending)throw Error('配置・更新前の文字があります。先に反映するか入力をクリアしてください');if(!editing||uid!==R.state().auth?.user_id)throw Error('管理者としてログインしてください');stopDraw();if(pending&&pending.action!==action)throw Error('先に未完了の操作を再送してください');
  if(action==='save'&&!dirty&&!pending&&!forceSave)return;
  if(!pending)pending={action,op_id:R.random(),expected:version,...(action==='save'?{data:structuredClone(doc)}:{})};
  const owner=uid,k=page.key;working=true;lock();message('サーバーに保存中…');
  try{await local();if(owner!==R.state().auth?.user_id||page?.key!==k)throw Error('ログイン状態が変わりました');const r=await api(k+'/operations',{method:'POST',body:JSON.stringify(pending)});if(owner!==R.state().auth?.user_id||page.key!==k)throw Error('ログイン状態が変わりました');version=r.version;published=r.published;documents.set(page.key,published);hasServerDraft=!!r.draft;if(action==='save')dirty=false;pending=null;await local();message(action==='publish'?'公開しました':action==='unpublish'?'公開を取り消しました':'サーバーに下書き保存済み');paint()}
  catch(e){
   if(action==='publish'&&pending?.action==='publish'&&e.status===409&&e.message==='先に下書きを保存してください'&&owner===R.state().auth?.user_id&&page?.key===k){
    hasServerDraft=false;dirty=true;pending=null;
    try{await local()}catch{message('端末の下書きを更新できませんでした。');throw Error('この画面で下書きを保存し直してください')}
    message('公開には下書きが必要です。「下書きを保存」を押してください。');
    return;
   }
   message(pending?'保存結果を確認できませんでした。未完了の操作を再送できます。':'サーバーへの保存は完了しましたが、端末の下書きを更新できませんでした。');throw e}finally{working=false;lock()}
 }
 function place(kind,value=null){enabled();if(composer&&kind!=='text')throw Error('文字の入力が残っています。先に配置・更新するか入力をクリアしてください');stopDraw();dialog.close();preview=false;drawLayer=make('div');drawLayer.className='kc-capture';stage.append(drawLayer);cancelDraw.hidden=false;message(kind==='move'?'新しい位置・大きさを囲んでください':'置く場所をタップ、または範囲を囲んでください');let start=null,pointer=null,box=null;
  const point=e=>{const r=stage.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]};
  drawLayer.onpointerdown=e=>{e.stopPropagation();e.preventDefault();if(pointer!==null){stopDraw();return}pointer=e.pointerId;start=point(e);drawLayer.setPointerCapture(e.pointerId);box=make('div');box.className='kc-rect';drawLayer.append(box)};
  const rect=e=>{const b=point(e);return [Math.min(start[0],b[0]),Math.min(start[1],b[1]),Math.abs(start[0]-b[0]),Math.abs(start[1]-b[1])]};
  drawLayer.onpointermove=e=>{if(!start||e.pointerId!==pointer)return;e.stopPropagation();const r=rect(e);Object.assign(box.style,{left:r[0]*100+'%',top:r[1]*100+'%',width:r[2]*100+'%',height:r[3]*100+'%'})};drawLayer.onpointercancel=stopDraw;
  drawLayer.onpointerup=safe(e=>{if(!start||e.pointerId!==pointer)return;e.stopPropagation();e.preventDefault();let r=rect(e);if(r[2]<.005||r[3]<.005){if(kind!=='text'){stopDraw();return}r=textAt(point(e),value.text,value.font_size,page.width,page.height)}r=r.map(v=>Math.round(v*1e6)/1e6);placementClick={x:e.clientX,y:e.clientY,at:Date.now()};stopDraw();if(kind==='text')composer=null;update(()=>{if(kind==='move')selected.rect=r;else doc.annotations.push({id:crypto.randomUUID().replaceAll('-',''),page:1,kind,rect:r,...value})});show()});
 }
 function backup(){const b=new Blob([JSON.stringify({page:page.key,version,data:doc,pending,composer},null,2)],{type:'application/json'}),a=make('a'),u=URL.createObjectURL(b);a.href=u;a.download=page.key+'_編集_v19.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),10000)}
 function show(){if(!editing)return;openCorrection({dialog,source,page:()=>source.get(page.key),doc:()=>doc,update,locked:()=>working||!!pending,pendingOperation:()=>!!pending,busy:()=>working,retry:()=>{if(pending)return operation(pending.action)},backup,watch:fn=>{watchStatus=fn;fn(status.textContent)},draft:()=>correctionDraft,setDraft:value=>{correctionDraft=value;local()},save:()=>operation('save'),publish:publishDraft,end,legacy:legacyShow,undo:()=>{enabled();if(undo.length){redo.push(doc);doc=undo.pop();dirty=true;local();paint()}},redo:()=>{enabled();if(redo.length){undo.push(doc);doc=redo.pop();dirty=true;local();paint()}},goto:async direction=>{if(dirty||correctionDraft||composer||pending)await operation('save');const index=A.pages().findIndex(p=>p.key===page.key),next=(index+direction+A.pages().length)%A.pages().length;await end();reopen=true;const select=document.getElementById('pageSelect');select.value=String(next);select.dispatchEvent(new Event('change'))}})}
 function legacyShow(){dialog.classList.remove('kc-correction');
  if(!editing)return;dialog.replaceChildren(make('h2',page.label+' を編集'),btn('閉じる',()=>dialog.close()),make('p','原本画像は変更せず、文字・マーカーを重ねて保存します。下書き保存後、「公開する」で全員に反映します。'));
  if(composer){dialog.append(make('p','配置・更新前の文字の入力をこの端末に保持しています。'),btn('文字の入力を続ける',()=>textForm(doc.annotations.find(a=>a.id===composer.id)||null)),btn('入力をクリア',()=>{if(confirm('配置・更新前の文字を破棄しますか？')){composer=null;local();show()}}))}
  const row=make('div');row.className='kc-row';row.append(btn('文字を追加',()=>textForm()),btn('緑マーカーを追加',()=>place('green-mask')),btn('黄色マーカーを追加',()=>place('green-mask',{color:markerColors.yellow})),btn('赤文字を隠す範囲',()=>place('red-mask')),btn('原文を白く覆う',()=>place('white-cover')));dialog.append(row);
  const list=make('div');list.className='kc-list';for(const a of doc.annotations)list.append(btn(a.kind==='text'?a.text:a.kind==='green-mask'?markerLabel(a.color):({'red-mask':'追加した赤の範囲','white-cover':'白く覆う範囲'}[a.kind]),()=>selectItem(a,false)));
  dialog.append(make('h3','追加した項目'),list,make('h3','既存の緑マーカー・オレンジ文字'));
  const ns=make('div');ns.className='kc-list';doc.native.forEach((n,i)=>ns.append(btn((n.enabled?'':'非表示：')+(n.kind==='orange'?'オレンジ：'+n.text:markerLabel(n.color)+' '+(i+1)),()=>selectItem(n,true))));dialog.append(ns,make('p','既存の緑マーカーと、データとして登録されたオレンジ文字を変更できます。画像に焼き込まれた文字は「原文を白く覆う」と文字追加を使って修正します。元の赤文字を隠す設定は維持し、追加の範囲で調整できます。'));
  const actions=make('div');actions.className='kc-row';actions.append(btn('元に戻す',()=>{enabled();if(undo.length){redo.push(doc);doc=undo.pop();dirty=true;local();paint();show()}}),btn('やり直す',()=>{enabled();if(redo.length){undo.push(doc);doc=redo.pop();dirty=true;local();paint();show()}}),btn('下書きを保存',async()=>{await operation('save');dialog.close()}),btn('編集を書き出す',backup),btn('保存・公開履歴',history),btn('最新の下書きを読み直す',async()=>{enabled();if(!confirm('未保存の編集を破棄して最新を読みますか？必要なら先に書き出してください。'))return;const r=await api(page.key+'?edit=1');version=r.version;doc=r.draft||emptyData(source.get(page.key),[...source.values()]);published=r.published;dirty=false;pending=null;undo=[];redo=[];await local();paint();show()}),btn('公開を取り消す',async()=>{if(confirm('このページの公開編集を取り消しますか？原本・下書き・学習記録は残ります。')){await operation('unpublish');dialog.close()}}));dialog.append(actions);if(!dialog.open)dialog.showModal();
 }
 function textForm(a=null){dialog.replaceChildren(make('h2',a?'文字を変更':'文字を追加'));const text=make('textarea');const recovered=composer&&(!a||composer.id===a.id)?composer:null;text.value=recovered?.text??a?.text??'';text.maxLength=500;text.setAttribute('aria-label','追加する文字');const color=make('select');color.setAttribute('aria-label','文字の色');for(const [v,t]of Object.entries({orange:'オレンジ',red:'赤',green:'緑',black:'黒'})){const o=make('option',t);o.value=v;color.append(o)}color.value=recovered?.color??a?.color??'orange';const font=make('input');font.type='number';font.min=4;font.max=144;font.value=recovered?.font_size??a?.font_size??32;font.setAttribute('aria-label','文字の大きさ');const cover=make('input');cover.type='checkbox';cover.checked=(recovered?.cover??a?.cover)===true;for(const n of [text,color,font,cover])n.oninput=()=>{composer={id:a?.id||null,text:text.value,color:color.value,font_size:Number(font.value),cover:cover.checked};local().catch(e=>message('入力の退避に失敗：'+e.message))};const lab=make('label','文字の背後を白く覆う（OFF時も覆う）');lab.prepend(cover);dialog.append(text,color,font,lab,btn(a?'文字を更新':'配置する',()=>{const v={text:text.value.trim(),color:color.value,font_size:Number(font.value),cover:cover.checked};if(!v.text||v.font_size<4||v.font_size>144)throw Error('文字と大きさ（4〜144）を確認してください');if(a){composer=null;update(()=>Object.assign(a,v));show()}else place('text',v)}),btn('戻る',show))}
 function selectItem(a,native){selected=a;dialog.replaceChildren(make('h2',native?'既存の項目を変更':'追加した項目を変更'));if(!native&&a.kind==='text')dialog.append(btn('文字・色・大きさを変更',()=>textForm(a)));if(native&&a.kind==='orange'){const text=make('textarea'),font=make('input');text.value=a.text;text.maxLength=500;font.type='number';font.min=4;font.max=512;font.value=a.font_size;dialog.append(text,font,btn('文字を更新',()=>{if(!text.value.trim()||Number(font.value)<4||Number(font.value)>512)throw Error('文字と大きさを確認してください');update(()=>Object.assign(a,{text:text.value.trim(),font_size:Number(font.value)}));show()}))}
  dialog.append(btn('位置・大きさを変更',()=>place('move')),btn(native?(a.enabled?'この項目を非表示にする':'この項目を戻す'):'この項目を削除',()=>{update(()=>{if(native)a.enabled=!a.enabled;else doc.annotations=doc.annotations.filter(n=>n.id!==a.id)});show()}),btn('戻る',show))}
 async function history(){const r=await api(page.key+'/history');dialog.replaceChildren(make('h2','保存・公開履歴'),btn('戻る',show));const list=make('div');dialog.append(list);const append=rows=>rows.forEach(h=>list.append(make('p',`第${h.version}版・${{save:'下書き保存',publish:'公開',unpublish:'公開取り消し'}[h.action]}・${R.formatDate(h.at)}`)));append(r.history);let before=r.next_before;const more=btn('さらに表示',async()=>{const next=await api(page.key+'/history?before='+before);append(next.history);before=next.next_before;more.hidden=!before});more.hidden=!before;dialog.append(more)}
 function closeRecovery(){
  restoreOwner=null;recovery.hidden=true;recovery.replaceChildren();
 }
 // Object property order can differ between the server response and the local record.
 function draftJSON(data){
  return JSON.stringify(data,(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)
   ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
 }
 function recoveryState(record,serverDraft,hasDraft){
  if(!record)return null;
  const baseline=draftJSON(serverDraft);
  const differs=data=>!!data&&draftJSON(data)!==baseline;
  const operation=record.pending;
  const pendingSave=operation?.action==='save';
  const savedInput=pendingSave&&differs(operation.data);
  const changed=differs(record.data)||savedInput;
  const hasEdits=changed||!!record.composer||!!record.correction;
  const pendingOperation=pendingSave
   ?(savedInput?operation:null)
   :(operation?.action==='publish'&&!hasDraft&&!changed?null:operation);
  if(!hasEdits&&!pendingOperation)return null;
  return {...record,data:record.data??(savedInput?operation.data:serverDraft),pending:pendingOperation,changed,hasEdits};
 }
 function editPage(auth,p,response,serverDraft,localDraft){
  if(R.state().auth?.user_id!==auth.user_id||A.page()?.key!==p.key||page?.key!==p.key)return;
  closeRecovery();
  if(serverDraft.fingerprint!==originalRevision(p.key))throw Error('古プリ本体が更新されています。編集を書き出して内容を確認する必要があります');
  uid=auth.user_id;version=localDraft?.version??response.version;published=response.published;hasServerDraft=!!response.draft;
  doc=localDraft?.data??serverDraft;
  pending=localDraft?.pending??null;composer=localDraft?.composer??null;
  correctionDraft=localDraft?.correction??null;dirty=!!localDraft?.changed;
  editing=true;oldSwitches=switches.map(n=>n.checked);
  for(const n of switches){n.checked=true;n.dispatchEvent(new Event('change'))}
  tools.hidden=false;
  message(pending?'保存結果が未確認です。再送するか、編集を終了して操作を端末に残せます。':localDraft?'端末の下書きを復元しました':'編集中。原本は変更しません');
  paint();show();
 }
 async function begin(){
  if(editing||starting)return;
  if(!recovery.hidden){recovery.querySelector('button')?.focus();return}
  const auth=R.state().auth,p=page;
  if(!auth||!R.state().account.shared_notes_admin)throw Error('管理者としてログインしてください');
  starting=true;lock();
  try{
   const [response,localDraft]=await Promise.all([api(p.key+'?edit=1'),R.read(`classic:draft:${auth.user_id}:${p.key}`)]);
   if(R.state().auth?.user_id!==auth.user_id||A.page()?.key!==p.key||page?.key!==p.key)return;
   const serverDraft=response.draft||emptyData(source.get(p.key),originals);
   const recoveryDraft=recoveryState(localDraft,serverDraft,!!response.draft);
   if(!recoveryDraft){editPage(auth,p,response,serverDraft,null);return}
   const restore=btn(recoveryDraft.hasEdits?'復元して編集':'操作を確認',()=>editPage(auth,p,response,serverDraft,recoveryDraft));
   const close=btn('閉じる',()=>{closeRecovery();launch.focus()});
   recovery.replaceChildren(make('p',p.label+(recoveryDraft.hasEdits?' に端末の未保存の編集があります。':' に結果が未確認の公開操作があります。')),restore,close);
   restoreOwner=auth.user_id;recovery.hidden=false;restore.focus();
  }finally{starting=false;lock()}
 }
 async function end(){if(working)throw Error('保存が終わるまでお待ちください');await local();stopDraw();dialog.close();editing=false;preview=false;composer=null;correctionDraft=null;if(oldSwitches){switches.forEach((n,i)=>{n.checked=oldSwitches[i];n.dispatchEvent(new Event('change'))});oldSwitches=null}doc=null;pending=null;dirty=false;undo=[];redo=[];tools.hidden=true;paint()}
 async function verifyPage(p){
  const index=await canonicalPageIndex(p,R.rootURL);
  if(page?.key!==p.key||A.page()?.key!==p.key)return false;
  compatible=index[p.key]?.fingerprint===originalRevision(p.key);
  ready=compatible;
  if(!compatible){
   const url=new URL(index[p.key].href,R.rootURL);
   url.searchParams.set('page',p.key);
   canonicalLink.href=url.href;canonicalLink.hidden=false;tools.hidden=false;
   message('この複製ページは原本情報が異なるため、正規ページで編集してください');
  }
  lock();
  return compatible;
 }
 async function load(){
  const p=A.page();
  if(!p||page?.key===p.key)return;
  closeRecovery();ready=false;
  const token=++loaded;
  if(editing)await end();
  if(token!==loaded||A.page()?.key!==p.key)return;
  page=p;compatible=true;canonicalLink.hidden=true;lock();
  published=documents.get(p.key)||null;paint();
  try{
   if(await verifyPage(p)){
    if(reopen){reopen=false;await begin()}
    await openFromLink();
   }
  }catch(e){
   if(token===loaded&&!editing){message('編集ページを確認できませんでした：'+e.message);tools.hidden=false}
  }
  const previousPublished=published;
  try{
   const fresh=await unitDocuments();
   if(token!==loaded||editing||starting||published!==previousPublished)return;
   documents=fresh;published=documents.get(p.key)||null;paint();
  }catch(e){console.error('公開編集の取得に失敗しました',e)}
 }
 const openEditorButton=safe(async()=>{
  if(!page||starting||editing)return;
  try{
   if(!ready&&!await verifyPage(page))return;
   await begin();
  }catch(error){tools.hidden=false;throw error}
 });
 let paintScheduled=false;
 function schedulePaint(){
  if(paintScheduled)return;
  paintScheduled=true;
  requestAnimationFrame(()=>{paintScheduled=false;if(page)paint()});
 }
 launch.onclick=openEditorButton;document.addEventListener('kopuri:page',()=>safe(load)());for(const name of ['change','click'])document.addEventListener(name,e=>{if(['orangeToggle','greenToggle','yellowToggle','allMode','rangeMode','addRange','clearRanges'].includes(e.target.id)||e.target.closest?.('#ranges'))schedulePaint()});document.getElementById('drawCanvas')?.addEventListener('pointerup',schedulePaint);document.getElementById('baseImg')?.addEventListener('load',schedulePaint);
 addEventListener('online',lock);addEventListener('offline',lock);
 R.subscribe(()=>{const who=R.state().auth?.user_id;if(restoreOwner&&restoreOwner!==who)closeRecovery();if(editing&&who!==uid){stopDraw();dialog.close();editing=false;doc=null;pending=null;dirty=false;tools.hidden=true;paint()}lock();openFromLink()});window.addEventListener('beforeunload',e=>{if(editing&&(dirty||pending||working||composer||correctionDraft)){e.preventDefault();e.returnValue=''}});await load();lock();
}
