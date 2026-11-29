import {materialCorrectionEditor} from './correction_editor_v19.js?v=marker-toggles';
import {paintCorrections} from './correction_render_v20.js';
import {initSequence,startReview} from '../review/sequence_v18.js?v=shared-row';
import * as R from '../review/core_v12.js';
import * as N from '../review/notes_core_v14.js';
import {openEditor} from '../review/note_editor_v15.js';
import {fillAccount} from '../review/account_controls_v12.js';
import * as M from './core_v16.js';
import {target,snapshot,colors,rectBetween} from './model_v15.js';
import {clampZoom,pageBaseWidth,outsideRects,cleanRanges} from './display_model_v17.js';
import {layerOf,layerLabel,annotationLabel,markerColors,presentation,textAt} from './editor_model_v16.js?v=marker-toggles';
const $=s=>document.getElementById(s),el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n},params=new URLSearchParams(location.search),id=params.get('id'),wantEdit=params.get('edit')==='1';
const uncertainButton=el('button','△ 不安にする');
uncertainButton.type='button';
$('review').after(uncertainButton);

let mat=null,data=null,saved='',pdf=null,original=null,editing=false,page=1,zoom=100,baseWidth=600,viewport=null,selected=null,learningTarget=null,targetID=null,owner,loadGeneration=0,renderGeneration=0,renderTask=null,busy=false,pending=null,recoverable=null,historyBack=[],historyForward=[],drawing=null,startPoint=null,dragBox=null,persistTail=Promise.resolve(),localFailed=false,ready=false,previewing=false,composerDirty=false,viewMode='all',viewRanges={},zoomRenderTimer=0,toastTimer=0;
let materialEditor=null,correctionDrafts={};
const stable=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const on=()=>({red:$('red').checked,green:$('green').checked,yellow:$('yellow').checked,orange:$('orange').checked}),dirty=()=>!!data&&stable(data)!==saved;
const safe=fn=>async event=>{try{$('notice').textContent='';if($('editNotice'))$('editNotice').textContent='';await fn(event)}catch(e){$('notice').textContent=e.message;toast(e.message);if(editing){$('editNotice').textContent=e.message;guide('操作を確認してください',e.message)}}};
function setRect(n,r){Object.assign(n.style,{left:r[0]*100+'%',top:r[1]*100+'%',width:r[2]*100+'%',height:r[3]*100+'%'})}
function localValue(){return {version:mat.version,data:structuredClone(data),pending:pending?structuredClone(pending):null,at:new Date().toISOString(),correctionDrafts:structuredClone(correctionDrafts),composer:composerDirty?{text:$('text').value,color:$('color').value,font:$('font').value,selectedId:selected?.id||null}:null}}
function persist(){if(!editing||!owner||!data||recoverable)return persistTail;const uid=owner,value=dirty()||pending||composerDirty||Object.keys(correctionDrafts).length?localValue():undefined;persistTail=persistTail.catch(()=>{}).then(()=>M.writeDraft(uid,id,value)).then(()=>{localFailed=false}).catch(e=>{localFailed=true;$('notice').textContent='端末への下書き保存に失敗しました。画面を閉じる前に編集データを書き出してください。'+e.message});return persistTail}
function checkpoint(){if(!editing||busy||pending||recoverable)throw Error('未完了の保存・復元を確認してください');historyBack.push(JSON.stringify(data));if(historyBack.length>50)historyBack.shift();historyForward=[]}
function changed(){selected=selected&&data.annotations.find(a=>a.id===selected.id)||null;persist();paint();editorStatus()}
function editorStatus(){if(!editing||!mat)return;materialEditor?.notify();const locked=busy||!!pending||!!recoverable;$('saveStatus').textContent=(mat.archived?'アーカイブ中 ／ ':'')+(pending?'保存結果を確認できていません。再送してください':dirty()?'未保存の編集があります（この端末に保持）':'サーバーの下書き保存済み')+` ／ 第${mat.version}版${mat.published?' ／ 公開済みの版あり':' ／ 非公開'}`;for(const key of ['title','subject','folder','tool','text','color','font','applyText','deleteAnnotation','undo','redo','save','publish','unpublish','archive','restore'])$(key).disabled=locked||mat.archived&&key!=='restore';$('retry').hidden=!pending;$('retry').disabled=busy||!!recoverable;$('rebase').disabled=busy||!!recoverable;$('reloadDraft').disabled=busy;$('restore').hidden=!mat.archived;$('archive').hidden=mat.archived;$('unpublish').hidden=!mat.published;$('publish').hidden=mat.archived;$('undo').disabled=locked||!historyBack.length||mat.archived||previewing;$('redo').disabled=locked||!historyForward.length||mat.archived||previewing;$('selectedLabel').textContent=selected?annotationLabel(selected):'項目を選ぶと位置や内容を変更できます';for(const key of ['addOrange','addGreenMarker','addYellowMarker','addRedMask','addRedText','addGreenText','addBlackText','placeText','clearComposer','moveAnnotation','stopEditingTool'])$(key).disabled=locked||previewing||mat.archived;$('applyText').disabled=locked||previewing||!selected||mat.archived;$('deleteAnnotation').disabled=locked||previewing||!selected||mat.archived;$('moveAnnotation').disabled=locked||previewing||!selected||mat.archived;for(const key of ['title','subject','folder','text','color','font'])$(key).disabled=locked||previewing||mat.archived;$('quickSave').disabled=locked||mat.archived;$('togglePreview').disabled=locked;$('quickPreview').disabled=locked;$('previewSwitches').hidden=!previewing;$('togglePreview').textContent=previewing?'編集に戻る':'この下書きで表示を試す';$('quickPreview').textContent=previewing?'編集に戻る':'表示を試す';$('stage').classList.toggle('preview',previewing);for(const c of ['orange','red','green','yellow'])$(c).disabled=!previewing;$('topPreview').hidden=false;$('topPreview').disabled=locked;$('topPreview').textContent=previewing?'編集に戻る':'この下書きで表示を試す';for(const b of $('annotationList').querySelectorAll('button'))b.disabled=locked||previewing||mat.archived;updateViewControls();$('displayHelp').textContent=previewing?'ON／OFFで隠れ方を確認できます。下書きは公開するまで他の人に反映されません。':'編集中は追加したものをすべて表示します。隠れ方は「この下書きで表示を試す」で確認してください。'}
function syncInputs(){for(const k of ['title','subject','folder'])$(k).value=data[k]}
function updateHeading(){$('heading').textContent=`${data.title} ｜ ${data.subject}${editing?'（編集）':''}`;document.title=data.title+'｜教材ライブラリ'}
function setSelected(a){
 if(!editing||busy||pending||recoverable||previewing)return;
 if(composerDirty)throw Error('入力中の文字があります。先に配置・更新するか、「入力をクリア」を押してください');
 setDrawing(null);$('tool').value='select';selected=a;
 $('textSetup').hidden=a?.kind!=='text';$('applyText').hidden=a?.kind!=='text';$('placeText').hidden=a?.kind==='text';
 if(a?.kind==='text'){$('text').value=a.text;$('color').value=a.color;$('font').value=a.font_size;$('composerTitle').textContent='選択した文字を編集'}
 if(a){guide('選択中：'+annotationLabel(a),'位置や大きさは「選択項目の位置・大きさを変更」で直せます。');}
 paint();editorStatus();
}
function guide(title,help){if(!editing)return;$('drawGuide').hidden=false;$('drawTitle').textContent=title;$('drawHelp').textContent=help}
function scrollToPaper(){$('paperColumn').scrollIntoView?.({block:'start',behavior:'smooth'})}
function resetToolButtons(){for(const id of ['addOrange','addGreenMarker','addYellowMarker','addRedMask','addRedText','addGreenText','addBlackText'])$(id).setAttribute('aria-pressed','false')}
function setDrawing(tool){
 startPoint=null;dragBox?.remove();dragBox=null;drawing=tool;if(tool==='range')$('actions').open=false;$('stage').classList.toggle('drawing',!!tool);$('cancelDraw').hidden=!tool;resetToolButtons();$('rangeDrawingHelp').hidden=tool!=='display-range';$('addDisplayRange').textContent=tool==='display-range'?'範囲をドラッグ':'＋ 範囲を追加';
 if(tool){const labels={text:'文字を置く場所をタップ、または範囲を囲んでください','green-mask':'② 隠したい原文を囲んで緑マーカーを追加','yellow-mask':'② 隠したい原文を囲んで黄色マーカーを追加','red-mask':'② 原本の赤文字を隠す範囲を囲んでください',move:'新しい位置・大きさを囲んでください',range:'復習・メモに登録する範囲を囲んでください','display-range':'表示を切り替える範囲を囲んでください'};$('targetLabel').textContent=labels[tool];guide(labels[tool],tool==='text'?'タップで文字に合う広さを作れます。ドラッグすると配置範囲を自分で決められます。':'指やマウスで左上から右下まで囲みます。画面を動かすときは「選択・スクロールへ戻る」。2本指で拡大もできます。');const key=tool==='green-mask'?'addGreenMarker':tool==='yellow-mask'?'addYellowMarker':tool==='red-mask'?'addRedMask':null;if(key)$(key).setAttribute('aria-pressed','true')}
}
function beginText(color){
 if(busy||pending||recoverable||mat.archived||previewing)return;
 if(!composerDirty)$('text').value='';selected=null;setDrawing(null);$('tool').value='select';$('color').value=color;$('textSetup').hidden=false;$('placeText').hidden=false;$('applyText').hidden=true;$('composerTitle').textContent='② '+{orange:'オレンジ',red:'赤',green:'緑',black:'黒'}[color]+'文字を入力';
 const id={orange:'addOrange',red:'addRedText',green:'addGreenText',black:'addBlackText'}[color];$(id).setAttribute('aria-pressed','true');guide('② 文字を入力してください','入力後に「PDFに配置する」を押して、置きたい場所をタップします。');$('text').focus();if(composerDirty)persist();paint();editorStatus();
}
function beginMask(kind){if(busy||pending||recoverable||mat.archived||previewing)return;if(composerDirty)throw Error('文字の入力が残っています。先に配置・更新するか「入力をクリア」を押してください');selected=null;$('textSetup').hidden=true;$('tool').value=kind;setDrawing(kind);paint();editorStatus();scrollToPaper()}
function restoreComposer(c){composerDirty=!!c;if(!c)return;$('text').value=c.text;$('color').value=c.color;$('font').value=c.font;selected=data.annotations.find(a=>a.id===c.selectedId)||null;$('textSetup').hidden=false;$('placeText').hidden=!!selected;$('applyText').hidden=!selected;$('composerTitle').textContent='復元した入力（まだ配置・更新されていません）'}
async function togglePreview(){if(!editing||busy||pending||recoverable)return;if(composerDirty)throw Error('文字がまだ配置・更新されていません。先に反映するか「入力をクリア」を押してください');previewing=!previewing;setDrawing(null);$('tool').value='select';guide(previewing?'下書きの表示を確認中':'編集に戻りました',previewing?'この端末の下書きを表示しています。下のON／OFFで隠れ方を確認できます。公開画面にはまだ反映されません。':'追加ボタン、または配置済みの項目を選んで編集できます。');for(const c of ['orange','red','green','yellow'])$('preview'+c).checked=$(c).checked;updateViewControls();paint();editorStatus();scrollToPaper()}
async function choose(t){learningTarget=t;targetID=await R.targetId(R.canonical(t));$('targetLabel').textContent=t.kind==='page'?`${page}ページ全体`:t.kind==='range'?'選択した範囲':t.text;learningUI()}
function learningUI(){if(!mat||!owner||!learningTarget)return;const entry=R.state().entries.find(e=>e.id===targetID&&!e.deleted);$('review').textContent=entry?entry.state==='done'?'要復習に戻す':R.isUncertain(entry)?'要復習に切り替え':'要復習に登録済み':'要復習にする';$('review').disabled=!!entry?.pending;uncertainButton.disabled=!!entry?.pending||R.isUncertain(entry);uncertainButton.textContent=R.isUncertain(entry)?'△ 不安に登録済み':'△ 不安にする';$('learningStatus').textContent=R.state().status;updateLearningSummary();paintMarks()}
function paintMarks(){const layer=$('overlays');layer.querySelectorAll('.ml-hit').forEach(n=>n.remove());if(!mat||!owner||!$('marks').checked||editing)return;
 const pageID=`mat_${id}_${page}`,notes=N.state().notes.filter(n=>!n.deleted&&n.target.page===pageID),entries=R.state().entries.filter(e=>!e.deleted&&e.state==='todo'&&e.target.page===pageID);
 const seen=new Set();for(const [type,items]of [['note',notes],['review',entries]])for(const item of items){if(item.target.kind==='page')continue;const key=type+item.id;if(seen.has(key))continue;seen.add(key);const b=el('button');b.className='ml-hit'+(type==='review'?' review':'');setRect(b,item.target.rect);b.title=type==='note'?'メモの位置':R.reviewLabel(item)+'の位置';if(type==='review'&&R.isUncertain(item)){b.classList.add('ml-uncertain');b.append(el('span','△'));}b.setAttribute('aria-label',b.title);b.onclick=safe(async e=>{e.stopPropagation();await choose(item.target);if(type==='note')await openEditor(item.target,item.scope)});layer.append(b)}
 if(learningTarget?.kind!=='page'){const n=el('div');n.className='ml-hit focus';setRect(n,learningTarget.rect);layer.append(n)}
}
function notesList(){if(!mat||!owner)return;const notes=N.state().notes.filter(n=>!n.deleted&&n.target.page===`mat_${id}_${page}`);$('notePanel').hidden=editing||!notes.length;$('noteSummary').textContent=`このページのメモ ${notes.length}件`;$('notesList').replaceChildren();for(const n of notes){const b=el('button',`${n.scope==='shared'?'共通':'個人'}：${n.body.slice(0,100)}`);b.onclick=safe(async()=>{await choose(n.target);await openEditor(n.target,n.scope)});$('notesList').append(b)}if(!notes.length)$('notesList').append(el('p','このページにはメモがありません'));updateLearningSummary()}
function toast(message){const n=$('viewToast');n.textContent=message;n.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.classList.remove('show'),4500)}
const currentViewRanges=()=>viewRanges[page]||[];
function scopedRanges(){return viewMode==='range'&&!drawing&&(!editing||previewing)?currentViewRanges().filter(r=>r.enabled).map(r=>r.rect):[]}
function rangeKey(uid){return `materials:view-ranges:${uid}:${id}`}
async function loadViewRanges(uid){const value=await R.read(rangeKey(uid));if(M.session()?.user_id===uid){viewRanges=cleanRanges(value);renderViewRanges()}}
async function mutateViewRanges(fn){
 const uid=owner,p=page;
 if(uid){
  const next=await R.change(rangeKey(uid),d=>{d=cleanRanges(d);d[p]=fn(d[p]||[]);return d});
  if(M.session()?.user_id!==uid)return;
  viewRanges=cleanRanges(next);
 }else{
  viewRanges[p]=fn(viewRanges[p]||[]);
 }
 renderViewRanges();paint();
}
function renderViewRanges(){const list=$('displayRangesList');list.replaceChildren();for(const [index,r] of currentViewRanges().entries()){const label=`指定範囲 ${index+1}`;const row=el('div');row.className='ml-display-range-row';const c=el('input');c.type='checkbox';c.checked=r.enabled;c.setAttribute('aria-label',label+'を表示');c.onchange=safe(()=>mutateViewRanges(rows=>rows.map(n=>n.id===r.id?{...n,enabled:c.checked}:n)));const del=el('button','×');del.setAttribute('aria-label',label+'を削除');del.onclick=safe(()=>mutateViewRanges(rows=>rows.filter(n=>n.id!==r.id)));row.append(c,del);list.append(row)}if(!list.children.length)list.append(el('p','まだ範囲はありません。「＋ 範囲を追加」で囲んでください。'))}
function updateViewControls(){const locked=editing&&!previewing||busy||!!pending||!!recoverable;for(const k of ['viewAll','viewRange','addDisplayRange','clearDisplayRanges'])$(k).disabled=!!locked;for(const [k,mode]of [['viewAll','all'],['viewRange','range']]){$(k).classList.toggle('active',viewMode===mode);$(k).setAttribute('aria-pressed',String(viewMode===mode))}$('displayRangesPanel').hidden=viewMode!=='range';$('pageInfo').textContent=mat?`${data.title} ${page}/${mat.page_count}`:''}
function updateLearningSummary(){if(!mat)return;const pageID=`mat_${id}_${page}`,count=R.state().entries.filter(e=>!e.deleted&&e.state==='todo'&&e.target.page===pageID).length,notes=N.state().notes.filter(n=>!n.deleted&&n.target.page===pageID).length;$('learningSummary').textContent=`復習 ${count}件${notes?'・メモ '+notes+'件':''}`}
function scopeSheets(layer,ranges){if(!ranges.length)return [{host:layer,shown:on(),editing:editing&&!previewing}];const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),defs=document.createElementNS(ns,'defs');svg.setAttribute('width','0');svg.setAttribute('height','0');svg.style.position='absolute';svg.setAttribute('aria-hidden','true');for(const [id,rects]of [['mlScopeInside',ranges],['mlScopeOutside',outsideRects(ranges)]]){const clip=document.createElementNS(ns,'clipPath');clip.id=id;clip.setAttribute('clipPathUnits','objectBoundingBox');for(const [x,y,w,h]of rects){const r=document.createElementNS(ns,'rect');for(const [k,v]of Object.entries({x,y,width:w,height:h}))r.setAttribute(k,String(v));clip.append(r)}defs.append(clip)}svg.append(defs);layer.append(svg);return [['mlScopeOutside',{orange:false,red:false,green:false,yellow:false,black:true}],['mlScopeInside',on()]].map(([id,shown])=>{const host=el('div');host.className='ml-scope-sheet';host.style.clipPath=`url(#${id})`;host.style.webkitClipPath=`url(#${id})`;layer.append(host);return {host,shown,editing:false}})}
function paintViewRanges(){if(viewMode!=='range'||editing&&!previewing)return;for(const r of currentViewRanges()){const n=el('div');n.className='ml-range-outline'+(!r.enabled?' disabled':'');setRect(n,r.rect);$('overlays').append(n)}}
function paint(){
 const layer=$('overlays');layer.replaceChildren();if(!data||!viewport)return;const shown=on(),editView=editing&&!previewing,list=$('annotationList'),items=data.annotations.filter(a=>a.page===page);if(editing){list.replaceChildren();const counts={orange:0,'green-marker':0,'yellow-marker':0,'red-mask':0,other:0};for(const a of items)counts[layerOf(a)]++;$('layerCounts').textContent=Object.entries(counts).map(([k,n])=>`${layerLabel[k]} ${n}`).join(' ／ ');
 for(const a of items.filter(a=>$('layerFilter').value==='all'||layerOf(a)===$('layerFilter').value)){
  const row=el('div');row.className='ml-item-row';const b=el('button',annotationLabel(a));b.setAttribute('aria-pressed',String(selected?.id===a.id));b.onclick=safe(()=>setSelected(a));b.disabled=busy||!!pending||!!recoverable||previewing||mat.archived;const del=el('button','削除');del.className='ml-item-delete';del.setAttribute('aria-label',annotationLabel(a)+'を削除');del.disabled=b.disabled;del.onclick=safe(()=>{if(!confirm(annotationLabel(a)+'を削除しますか？'))return;checkpoint();data.annotations=data.annotations.filter(v=>v.id!==a.id);if(selected?.id===a.id)selected=null;changed()});row.append(b,del);list.append(row)
 }if(!list.children.length)list.append(el('p','このページの該当する項目はありません'));}
 for(const pass of scopeSheets(layer,scopedRanges())){paintCorrections(pass.host,data,page,viewport,pass.shown,pass.editing,owner?p=>safe(async()=>{await choose(target(mat,page,'word',p.body_rect,p.text,'orange'));await targetDialog()})():null);for(const a of [...items].sort((a,b)=>(a.kind!=='text')-(b.kind!=='text'))){
  const p=presentation(a,pass.shown,pass.editing);if(!p.show)continue;
  const n=el('div',a.kind==='text'?a.text:'');n.className='ml-annotation'+(a.kind!=='text'?' mask '+p.mode:'')+(selected?.id===a.id&&editView?' selected':'');setRect(n,a.rect);n.dataset.layer=layerOf(a);n.dataset.annotationId=a.id;
  if(a.kind==='green-mask'&&a.color&&p.mode==='green-closed')n.style.background=a.color;
  if(a.kind==='text'){n.style.color=colors[a.color];n.style.fontSize=`calc(${a.font_size}px * var(--ml-pdf-scale,1))`;if(editView||owner){n.setAttribute('role','button');n.tabIndex=0;n.setAttribute('aria-label',editView?'文字を編集：'+a.text:'復習・メモ：'+a.text)}}
  else if(editView){n.setAttribute('role','button');n.tabIndex=0;n.setAttribute('aria-label',annotationLabel(a))}
  else{n.style.pointerEvents='none';n.setAttribute('aria-hidden','true')}
  n.onclick=safe(async e=>{e.stopPropagation();if(previewing)return;if(editing)setSelected(a);else if(owner&&a.kind==='text'){await choose(target(mat,page,'word',a.rect,a.text,a.color));await targetDialog()}});n.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();n.click()}};pass.host.append(n);
 }}paintMarks();paintViewRanges();
}
async function targetDialog(){if(!owner)return;const d=el('dialog');d.className='ml-dialog';d.append(el('h2','この箇所に登録'),el('p',learningTarget.text));const t=structuredClone(learningTarget);for(const [label,fn]of [['要復習にする',()=>reviewAction(t)],['△ 不安にする',()=>reviewAction(t,'uncertain')],['メモを追加・編集',()=>openEditor(t)],['閉じる',()=>{}]]){const b=el('button',label);b.onclick=safe(async()=>{await fn();d.close()});d.append(b)}document.body.append(d);d.onclose=()=>d.remove();d.showModal()}
async function reviewAction(t=learningTarget,mark='review'){
 const id=await R.targetId(R.canonical(t)),entry=R.state().entries.find(e=>e.id===id&&!e.deleted);
 if(mark==='uncertain')await R.act('uncertain',t);
 else if(entry?.state!=='todo'||R.isUncertain(entry))await R.act(entry?'reopen':'register',t);
 learningUI();
}
function layoutZoom(anchor=null){
 zoom=clampZoom(zoom);$('zoomLabel').textContent=zoom+'%';if(![...$('zoom').options].some(o=>Number(o.value)===zoom)){const o=el('option',zoom);o.value=zoom;$('zoom').append(o)}$('zoom').value=zoom;
 if(!viewport)return;const host=$('scroll'),stage=$('stage');baseWidth=pageBaseWidth(host.clientWidth,window.innerWidth<=760);const width=Math.round(baseWidth*zoom/100),height=width*viewport.height/viewport.width;stage.style.width=width+'px';stage.style.height=height+'px';stage.style.setProperty('--ml-pdf-scale',String(width/viewport.width));
 if(anchor){const box=stage.getBoundingClientRect();host.scrollLeft+=box.left+anchor.x*width-anchor.clientX;host.scrollTop+=box.top+anchor.y*height-anchor.clientY;}
}
function zoomAnchor(clientX,clientY){const b=$('stage').getBoundingClientRect();return {x:(clientX-b.left)/(b.width||1),y:(clientY-b.top)/(b.height||1),clientX,clientY}}
function schedulePDFRender(){clearTimeout(zoomRenderTimer);zoomRenderTimer=setTimeout(()=>safe(renderPage)(),180)}
async function renderPage(){
 if(!pdf)return;const generation=++renderGeneration;const prior=renderTask;prior?.cancel();if(prior)await prior.promise.catch(()=>{});if(generation!==renderGeneration||!pdf)return;const p=await pdf.getPage(page);if(generation!==renderGeneration)return;viewport=p.getViewport({scale:1});layoutZoom();const width=parseFloat($('stage').style.width),height=parseFloat($('stage').style.height);
 const ratio=Math.min(window.devicePixelRatio||1,2,Math.sqrt(12_000_000/(width*height))),canvas=$('canvas');canvas.width=Math.ceil(width*ratio);canvas.height=Math.ceil(height*ratio);$('stage').hidden=false;
 const renderViewport=p.getViewport({scale:canvas.width/viewport.width});renderTask=p.render({canvasContext:canvas.getContext('2d'),viewport:renderViewport});paint();
 try{await renderTask.promise;if(generation!==renderGeneration)return;$('loading').hidden=true}catch(e){if(e.name!=='RenderingCancelledException')throw e}
}
async function goPage(value){const n=Math.max(1,Math.min(mat.page_count,Number(value)));if(!Number.isInteger(n))return;page=n;selected=null;setDrawing(null);$('tool').value='select';$('pageNumber').value=n;$('pageSelect').value=String(n);const u=new URL(location.href);u.searchParams.set('page',n);window.history.replaceState(null,'',u);updateViewControls();renderViewRanges();await choose(target(mat,n));await renderPage();notesList()}
function point(e){const r=$('stage').getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]}
const pointers=new Map();let pinch=null,pinchFrame=0,pendingPinch=null;
function flushPinch(){pinchFrame=0;if(!pendingPinch)return;zoom=pendingPinch.z;layoutZoom(pendingPinch.anchor);pendingPinch=null}
$('scroll').addEventListener('pointerdown',e=>{
 if(!ready)return;pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pointers.size===2){startPoint=null;dragBox?.remove();dragBox=null;const [a,b]=[...pointers.values()],x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;pinch={distance:Math.hypot(a[0]-b[0],a[1]-b[1]),zoom,anchor:zoomAnchor(x,y)};$('stage').classList.add('pinching');e.preventDefault();$('scroll').setPointerCapture(e.pointerId);return}
 if(!drawing||pointers.size!==1||!e.target.closest?.('#stage'))return;if(editing&&(busy||pending||recoverable||mat.archived))return;e.preventDefault();startPoint=point(e);dragBox=el('div');dragBox.className='ml-selection';$('overlays').append(dragBox);$('scroll').setPointerCapture(e.pointerId);
});
$('scroll').addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pinch&&pointers.size===2){e.preventDefault();const [a,b]=[...pointers.values()];pendingPinch={z:clampZoom(pinch.zoom*Math.hypot(a[0]-b[0],a[1]-b[1])/(pinch.distance||1)),anchor:{...pinch.anchor,clientX:(a[0]+b[0])/2,clientY:(a[1]+b[1])/2}};if(!pinchFrame)pinchFrame=requestAnimationFrame(flushPinch);return}if(startPoint&&dragBox)setRect(dragBox,rectBetween(startPoint,point(e)))});
function finishPinch(){if(pinchFrame){cancelAnimationFrame(pinchFrame);pinchFrame=0}flushPinch();pinch=null;pointers.clear();$('stage').classList.remove('pinching');schedulePDFRender()}
$('scroll').addEventListener('pointercancel',()=>{if(pinch)finishPinch();pointers.clear();startPoint=null;dragBox?.remove();dragBox=null;});
$('scroll').addEventListener('pointerup',safe(async e=>{
 pointers.delete(e.pointerId);if(pinch){if(pointers.size<2)finishPinch();return}
 if(!startPoint)return;const rect=rectBetween(startPoint,point(e));startPoint=null;dragBox?.remove();dragBox=null;const tool=drawing;if(!['text','move','red-mask','green-mask','yellow-mask','range','display-range'].includes(tool))return;if(tool==='text'&&(!$('text').value.trim()||!Number.isFinite(Number($('font').value))||Number($('font').value)<4||Number($('font').value)>512))throw Error('追加する文字と大きさ（4〜512）を確認してください');let placedRect=rect;if(rect[2]<.005||rect[3]<.005){if(tool!=='text')return;placedRect=textAt(point(e),$('text').value,Number($('font').value),viewport.width,viewport.height)}
 if(tool==='display-range'){if(rect[2]<.015||rect[3]<.015)return;setDrawing(null);await mutateViewRanges(rows=>{if(rows.length>=50)throw Error('指定範囲は1ページ50個までです');return [...rows,{id:M.id(),rect,enabled:true}]});toast('表示用の範囲を保存しました');return}
 if(tool==='range'){setDrawing(null);await choose(target(mat,page,'range',rect,'指定した範囲'));$('actions').open=true;return}
 checkpoint();if(tool==='move'){if(!selected)throw Error('先に動かす項目を選択してください');selected.rect=placedRect}
 else{const a={id:M.id(),page,kind:tool==='yellow-mask'?'green-mask':tool,rect:placedRect,...(tool==='yellow-mask'?{color:markerColors.yellow}:{})};if(tool==='text'){const text=$('text').value.trim(),font=Number($('font').value);if(!text)throw Error('追加する文字を入力してください');if(!Number.isFinite(font)||font<4||font>512)throw Error('文字サイズは4〜512で指定してください');Object.assign(a,{text,color:$('color').value,font_size:font})}data.annotations.push(a);selected=a}
 composerDirty=false;changed();setDrawing(null);$('tool').value='select';if(selected?.kind==='text'){$('placeText').hidden=true;$('applyText').hidden=false;$('composerTitle').textContent='選択した文字を編集'}guide('追加・変更しました：'+annotationLabel(selected),'別の項目を追加するには編集メニューへ。続けて「下書きを保存」し、「表示を試す」でON／OFFを確認できます。');
}));
async function setZoom(z,anchor=null){zoom=clampZoom(z);layoutZoom(anchor);schedulePDFRender()}
let pan=null;
$('scroll').addEventListener('pointerdown',e=>{if(!ready||drawing||e.pointerType==='touch'||e.button!==0||e.target.closest?.('button,a,input,select,textarea,[role=button]'))return;const host=$('scroll');if(host.scrollWidth<=host.clientWidth&&host.scrollHeight<=host.clientHeight)return;pan={id:e.pointerId,x:e.clientX,y:e.clientY,left:host.scrollLeft,top:host.scrollTop};host.classList.add('dragPanning');host.setPointerCapture?.(e.pointerId);e.preventDefault()});
$('scroll').addEventListener('pointermove',e=>{if(!pan||e.pointerId!==pan.id)return;const host=$('scroll');host.scrollLeft=pan.left-(e.clientX-pan.x);host.scrollTop=pan.top-(e.clientY-pan.y);e.preventDefault()});
for(const type of ['pointerup','pointercancel'])$('scroll').addEventListener(type,e=>{if(!pan||e.pointerId!==pan.id)return;pan=null;$('scroll').classList.remove('dragPanning');try{$('scroll').releasePointerCapture(e.pointerId)}catch{}});
$('scroll').addEventListener('wheel',e=>{if(!ready||drawing)return;const host=$('scroll');if(e.ctrlKey){e.preventDefault();setZoom(zoom*Math.exp(-e.deltaY*.005),zoomAnchor(e.clientX,e.clientY));return}const canY=host.scrollHeight>host.clientHeight+1,canX=host.scrollWidth>host.clientWidth+1;if(!canY&&!canX)return;if(canY&&Math.abs(e.deltaY)>=Math.abs(e.deltaX)&&!e.shiftKey)host.scrollTop+=e.deltaY;else if(canX)host.scrollLeft+=(e.deltaX||e.deltaY);e.preventDefault()},{passive:false});
async function runOperation(action){
 if(busy||recoverable)return;if(composerDirty)throw Error(selected?'入力した文字を「選択した文字を更新」で反映してください':'入力した文字を先に「PDFに配置する」で置いてください');const operationOwner=owner;if(pending&&pending.action!==action)throw Error('先に未完了の保存を再送してください');
 if(action==='save'&&!pending&&!dirty())return;
 if(!pending)pending={op_id:R.random(),expected:mat.version,action,...(action==='save'?{data:structuredClone(data)}:{})};await persist();if(localFailed)throw Error('未完了操作を端末に保存できません。編集データを書き出してください');
 busy=true;editorStatus();$('saveStatus').textContent='サーバーに保存中…';
 try{if(R.state().auth?.user_id!==operationOwner)throw Error('ログイン状態が変わりました');const result=await M.operation(id,pending);if(R.state().auth?.user_id!==operationOwner)throw Error('ログイン状態が変わりました');mat=result.material;saved=stable(mat.draft);pending=null;await persist();editorStatus();$('status').textContent='サーバー保存成功：'+({save:'下書き保存',publish:'公開',unpublish:'公開取り消し',archive:'アーカイブ',restore:'アーカイブ解除'}[action]);if(action!=='save'){data=structuredClone(mat.draft);syncInputs();await persist();paint()}}
 catch(e){$('saveStatus').textContent='保存失敗・結果未確認：'+e.message+'。入力と操作IDはこの端末に保持しています。';throw e}
 finally{busy=false;editorStatus()}
}
function backup(){M.download(new Blob([JSON.stringify({material_id:id,...localValue()},null,2)],{type:'application/json'}),`教材編集_${id}_v17.json`)}
async function refreshDraft(keep){if(!editing)return;if(!confirm(keep?'サーバーの最新内容を確認したうえで、この端末の入力を次の保存に使いますか？次に保存すると最新の下書きを置き換えます。':'この端末の未保存の編集・未完了操作を破棄して最新の下書きを読み込みますか？必要なら先に書き出してください。'))return;const uid=owner,result=await M.get(id,true);if(R.state().auth?.user_id!==uid)throw Error('ログイン状態が変わりました');mat=result.material;saved=stable(mat.draft);if(!keep){data=structuredClone(mat.draft);composerDirty=false;$('text').value=''}pending=null;recoverable=null;$('recovery').hidden=true;historyBack=[];historyForward=[];syncInputs();await persist();changed();updateHeading()}
async function load(){
 const uid=owner,generation=++loadGeneration;$('loading').hidden=false;$('loading').textContent='PDFを読み込み中…';
 const result=await M.get(id,wantEdit);if(generation!==loadGeneration||owner!==uid)return;mat=result.material;editing=wantEdit&&mat.is_admin;if(wantEdit&&!editing)throw Error('教材の編集は管理者のみです');data=editing?structuredClone(mat.draft):snapshot(mat);saved=stable(data);
 if(editing){recoverable=await M.readDraft(uid,id);if(generation!==loadGeneration||owner!==uid)return;if(recoverable?.data){$('recovery').hidden=false}else recoverable=null;syncInputs()}
 if(uid)await loadViewRanges(uid);if(generation!==loadGeneration||owner!==uid)return;document.body.classList.toggle('ml-editing',editing);$('pageSelect').replaceChildren();for(let n=1;n<=mat.page_count;n++){const o=el('option',`${n}/${mat.page_count} ページ`);o.value=String(n);$('pageSelect').append(o)}updateViewControls();updateHeading();$('editor').hidden=!editing;$('work').classList.toggle('editing',editing);$('actions').hidden=editing||!uid;$('marksLabel').hidden=!uid;$('controls').hidden=false;$('editLink').hidden=!mat.is_admin||editing;$('editLink').href=`material.html?id=${id}&edit=1&page=${params.get('page')||1}`;$('previewLink').hidden=!editing;$('previewLink').href=`material.html?id=${id}`;$('previewLink').target='_blank';$('previewLink').rel='noopener';$('notePanel').hidden=editing||!uid;$('pages').textContent=`/ ${mat.page_count}`;$('pageNumber').max=mat.page_count;editorStatus();
 if(!mat.uploaded)throw Error('PDFのアップロードが未完了です。教材ライブラリから同じPDFを再送してください');
 const bytes=await M.pdfBytes(id);if(generation!==loadGeneration||owner!==uid)return;original=new Blob([bytes],{type:'application/pdf'});const {openPDF}=await import('./pdf_support_v15.js');const doc=await openPDF(bytes);if(generation!==loadGeneration||owner!==uid){await doc.destroy();return}pdf=doc;ready=true;if(editing)guide('① 追加するものを選んでください','オレンジ文字・緑マーカー・赤文字の範囲を、左のメニュー（スマホでは上）から別々に追加できます。');await goPage(Number(params.get('page'))||1);if(generation!==loadGeneration)return;if(uid)await N.init();if(generation!==loadGeneration)return;if(editing&&!mat.archived){$('classicMaterialEdit').hidden=false;if(!recoverable){await materialEditor.open();$('editor').hidden=true;$('work').classList.remove('editing')}}
 const note=params.get('note'),review=params.get('review'),entry=uid&&note?N.state().allNotes.find(n=>n.id===note&&n.scope===(params.get('noteScope')||'shared')&&!n.deleted):uid&&review?R.state().entries.find(e=>e.id===review&&!e.deleted):null;if(entry?.target.page===`mat_${id}_${page}`){await choose(entry.target);const r=entry.target.rect;$('scroll').scrollTop=Math.max(0,(r[1]-.15)*$('stage').offsetHeight);$('scroll').scrollLeft=Math.max(0,(r[0]-.1)*$('stage').offsetWidth)}$('status').textContent=editing?'管理者の下書きを表示しています':mat.published?'公開中の教材を表示しています':'管理者向けの下書きプレビューです';
}
function account(){fillAccount($('account'),async()=>{await R.refresh();await N.sync();learningUI();notesList()});const uid=M.session()?.user_id??null;if(owner!==undefined&&owner!==uid){loadGeneration++;renderGeneration++;renderTask?.cancel();pdf?.destroy();materialEditor?.close();$('classicMaterialEdit').hidden=true;pdf=null;data=null;original=null;ready=false;editing=false;previewing=false;composerDirty=false;$('text').value='';$('textSetup').hidden=true;mat=null;selected=null;pending=null;recoverable=null;learningTarget=null;targetID=null;correctionDrafts={};$('canvas').width=0;$('overlays').replaceChildren();$('stage').hidden=true;$('controls').hidden=true;$('editor').hidden=true;$('actions').hidden=true;$('loading').hidden=false;$('loading').textContent='教材を読み込み中…';$('editLink').hidden=true;$('notePanel').hidden=true;$('status').textContent='';viewRanges={};renderViewRanges();viewMode='all';document.body.classList.remove('ml-editing');clearTimeout(zoomRenderTimer);$('heading').textContent='教材ライブラリ';$('topPreview').hidden=true;$('drawGuide').hidden=true}if(owner!==uid){
 owner=uid;
 if(wantEdit&&!uid){
  $('loading').textContent='教材を編集するには管理者でログインしてください。';
 }else{
  const nextGeneration=loadGeneration+1;
  load().catch(error=>{
   if(nextGeneration!==loadGeneration)return;
   $('loading').hidden=true;
   $('notice').textContent=error.message;
  });
 }
}learningUI()}
for(const k of ['title','subject','folder'])$(k).oninput=safe(()=>{if(busy||pending||recoverable)return;data[k]=$(k).value;persist();updateHeading();editorStatus()});
$('tool').onchange=safe(()=>{if($('tool').value==='move'&&!selected){$('tool').value='select';throw Error('先に編集する項目をタップしてください')}setDrawing($('tool').value==='select'?null:$('tool').value)});
$('applyText').onclick=safe(()=>{if(!selected||selected.kind!=='text')throw Error('先に文字の項目を選択してください');const text=$('text').value.trim(),font=Number($('font').value);if(!text||!Number.isFinite(font)||font<4||font>512)throw Error('文字とサイズを確認してください');checkpoint();Object.assign(selected,{text,color:$('color').value,font_size:font});composerDirty=false;changed()});
$('deleteAnnotation').onclick=safe(()=>{if(!selected)return;checkpoint();data.annotations=data.annotations.filter(a=>a.id!==selected.id);selected=null;changed()});
$('undo').onclick=safe(()=>{if(!historyBack.length)return;historyForward.push(JSON.stringify(data));data=JSON.parse(historyBack.pop());syncInputs();changed()});$('redo').onclick=safe(()=>{if(!historyForward.length)return;historyBack.push(JSON.stringify(data));data=JSON.parse(historyForward.pop());syncInputs();changed()});
$('save').onclick=safe(()=>runOperation('save'));$('retry').onclick=safe(()=>pending&&runOperation(pending.action));
for(const action of ['publish','unpublish','archive','restore'])$(action).onclick=safe(async()=>{if(!confirm({publish:'保存した下書きを全員に公開しますか？',unpublish:'教材を非公開にしますか？メモ・復習と原本は残ります。',archive:'教材を一覧から外しますか？原本・編集・学習記録は残ります。',restore:'アーカイブを解除しますか？以前に公開していた教材は再び全員に表示されます。'}[action]))return;if(dirty())await runOperation('save');await runOperation(action)});
$('backup').onclick=safe(backup);$('reloadDraft').onclick=safe(()=>refreshDraft(false));$('rebase').onclick=safe(()=>refreshDraft(true));
$('recover').onclick=safe(async()=>{if(!recoverable)return;data=structuredClone(recoverable.data);pending=recoverable.pending||null;mat.version=recoverable.version;restoreComposer(recoverable.composer);correctionDrafts=recoverable.correctionDrafts||{};recoverable=null;$('recovery').hidden=true;syncInputs();await persist();changed();updateHeading();if(!pending&&!composerDirty&&!mat.archived)await materialEditor.open()});$('ignoreRecovery').onclick=safe(async()=>{if(confirm('端末の未保存の編集を破棄して、サーバーの下書きを使いますか？')){recoverable=null;$('recovery').hidden=true;await persist();editorStatus();if(!pending&&!composerDirty&&!mat.archived)await materialEditor.open()}});
$('history').onclick=safe(async()=>{const d=el('dialog');d.className='ml-dialog';d.append(el('h2','保存・公開履歴'));const close=el('button','閉じる');close.onclick=()=>d.close();d.append(close);const content=el('div'),more=el('button','さらに表示');d.append(content,more);let before=null;const load=async()=>{more.disabled=true;try{const r=await R.api(`/materials/${id}/history${before?'?before='+before:''}`);for(const h of r.history)content.append(el('p',`第${h.version}版・${{save:'下書き保存',publish:'公開',unpublish:'非公開',archive:'アーカイブ',restore:'アーカイブ解除'}[h.action]}・${R.formatDate(h.at)}`));before=r.next_before;more.hidden=!r.has_more}finally{more.disabled=false}};more.onclick=safe(load);d.onclose=()=>d.remove();document.body.append(d);d.showModal();await load()});
$('prev').onclick=safe(()=>goPage(page===1?mat.page_count:page-1));$('next').onclick=safe(()=>goPage(page===mat.page_count?1:page+1));$('pageSelect').onchange=safe(()=>goPage($('pageSelect').value));$('zoomOut').onclick=safe(()=>setZoom(zoom-25));$('zoomIn').onclick=safe(()=>setZoom(zoom+25));$('pageNumber').onchange=safe(()=>goPage($('pageNumber').value));$('zoom').onchange=safe(()=>setZoom($('zoom').value));for(const color of ['red','green','yellow','orange','marks'])$(color).onchange=()=>{if(color==='orange'){$('red').checked=$('orange').checked;if(previewing)$('previewred').checked=$('red').checked}if(previewing&&color!=='marks')$('preview'+color).checked=$(color).checked;paint()};
$('selectPage').onclick=safe(()=>{setDrawing(null);return choose(target(mat,page))});$('selectRange').onclick=safe(()=>setDrawing('range'));$('cancelDraw').onclick=()=>{setDrawing(null);$('tool').value='select';choose(learningTarget||target(mat,page))};$('review').onclick=safe(()=>reviewAction());uncertainButton.onclick=safe(()=>reviewAction(learningTarget,'uncertain'));$('note').onclick=safe(()=>openEditor(learningTarget));$('download').onclick=safe(()=>{if(original)M.download(original,mat.title+'.pdf')});
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{layoutZoom();safe(renderPage)()},100)});window.addEventListener('beforeunload',e=>{if(editing&&(dirty()||pending||busy||recoverable||composerDirty)){e.preventDefault();e.returnValue=''}});

$('drawGuide').insertAdjacentHTML('beforeend','<div id="previewSwitches" class="ml-row" hidden><label><input id="previeworange" type="checkbox" checked>オレンジ文字</label><label><input id="previewred" type="checkbox" checked>赤文字</label><label><input id="previewgreen" type="checkbox" checked>緑マーカーと緑文字</label><label><input id="previewyellow" type="checkbox" checked>黄色マーカー</label></div>');
for(const c of ['orange','red','green','yellow'])$('preview'+c).onchange=()=>{$(c).checked=$('preview'+c).checked;if(c==='orange'){$('red').checked=$(c).checked;$('previewred').checked=$(c).checked}paint()};
for(const [id,color]of [['addOrange','orange'],['addRedText','red'],['addGreenText','green'],['addBlackText','black']])$(id).onclick=safe(()=>beginText(color));
$('addGreenMarker').onclick=safe(()=>beginMask('green-mask'));$('addYellowMarker').onclick=safe(()=>beginMask('yellow-mask'));$('addRedMask').onclick=safe(()=>beginMask('red-mask'));
$('placeText').onclick=safe(()=>{if(!editing||busy||pending||recoverable||previewing||mat.archived)return;const text=$('text').value.trim(),font=Number($('font').value);if(!text)throw Error('追加する文字を入力してください');if(!Number.isFinite(font)||font<4||font>512)throw Error('文字の大きさは4〜512で指定してください');selected=null;$('tool').value='text';setDrawing('text');scrollToPaper()});
$('clearComposer').onclick=safe(()=>{if(composerDirty&&!confirm('配置・更新前の文字の入力をクリアしますか？'))return;composerDirty=false;selected=null;$('text').value='';setDrawing(null);$('tool').value='select';$('placeText').hidden=false;$('applyText').hidden=true;persist();paint();editorStatus()});
for(const k of ['text','color','font'])$(k).oninput=()=>{if(!editing||busy||pending||recoverable||previewing)return;composerDirty=true;persist()};
$('color').onchange=()=>{if(!editing||busy||pending||recoverable||previewing)return;composerDirty=true;persist()};
$('moveAnnotation').onclick=safe(()=>{if(!selected)throw Error('先に配置済みの項目を選んでください');if(composerDirty)throw Error('入力した文字を更新してから位置を変更してください');$('tool').value='move';setDrawing('move');scrollToPaper()});
function stopTool(){setDrawing(null);$('tool').value='select';guide('選択・スクロール','PDFをスクロールできます。配置済みの項目をタップすると編集できます。');}
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&drawing){e.preventDefault();stopTool()}});
$('stopEditingTool').onclick=stopTool;$('cancelPlacement').onclick=stopTool;$('backToEditor').onclick=()=>$('editor').scrollIntoView?.({block:'start',behavior:'smooth'});
$('topPreview').onclick=safe(togglePreview);
$('layerFilter').onchange=paint;$('togglePreview').onclick=safe(togglePreview);$('quickPreview').onclick=safe(togglePreview);$('quickSave').onclick=safe(()=>runOperation('save'));

$('chromeToggle').onclick=()=>{const hidden=document.body.classList.toggle('chromeHidden');$('chromeToggle').textContent=hidden?'上部を表示':'上部を隠す';$('chromeToggle').setAttribute('aria-expanded',String(!hidden));layoutZoom();schedulePDFRender()};
for(const [id,mode]of [['viewAll','all'],['viewRange','range']])$(id).onclick=()=>{if(editing&&!previewing)return;setDrawing(null);viewMode=mode;updateViewControls();renderViewRanges();paint()};
$('addDisplayRange').onclick=()=>{if(editing&&!previewing)return;viewMode='range';if(drawing==='display-range'){setDrawing(null);paint();return}setDrawing('display-range');updateViewControls();$('displayRangesPanel').open=false;paint()};
$('clearDisplayRanges').onclick=safe(async()=>{if(confirm('このページの表示用の指定範囲を全て削除しますか？文字・マーカー・メモ・復習記録は残ります。')){setDrawing(null);await mutateViewRanges(()=>[])}});
const classicLaunch=el('button','教材を編集');classicLaunch.id='classicMaterialEdit';classicLaunch.hidden=true;classicLaunch.type='button';document.querySelector('.ml-basic-controls').append(classicLaunch);
const legacy=()=>{$('editor').hidden=false;$('work').classList.add('editing');$('editor').scrollIntoView?.({block:'start',behavior:'smooth'})};
materialEditor=materialCorrectionEditor({
 available:()=>editing&&ready&&!busy&&!pending&&!recoverable&&!mat?.archived,
 composerDirty:()=>composerDirty,owner:()=>owner,page:()=>page,material:()=>mat,pdf:()=>pdf,data:()=>data,
 checkpoint,changed,
 draft:n=>correctionDrafts[n]||null,setDraft:(n,d)=>{if(d)correctionDrafts[n]=structuredClone(d);else delete correctionDrafts[n];persist()},
 save:()=>runOperation('save'),publish:async()=>{if(!confirm('この教材の編集を全員に公開しますか？'))return;if(dirty())await runOperation('save');await runOperation('publish')},
 status:()=>pending?'保存結果が未確認です。その他の文字・履歴から再送してください':dirty()?'未保存の編集があります（この端末に保持）':Object.keys(correctionDrafts).length?'下書き保存済み・番号対応の入力をこの端末に保持中':'サーバーの下書き保存済み',
 undo:()=>{if(!historyBack.length)return;historyForward.push(JSON.stringify(data));data=JSON.parse(historyBack.pop());syncInputs();changed()},
 redo:()=>{if(!historyForward.length)return;historyBack.push(JSON.stringify(data));data=JSON.parse(historyForward.pop());syncInputs();changed()},
 go:goPage,legacy,finish:()=>{location.assign('material.html?id='+id+'&page='+page)}
});
classicLaunch.onclick=safe(async()=>{if(previewing)await togglePreview();await materialEditor.open();$('editor').hidden=true;$('work').classList.remove('editing')});
R.subscribe(account);N.subscribe(()=>{learningUI();notesList()});await R.init();account();

await initSequence();

const continueReview=document.createElement('button');continueReview.textContent='続けて復習';continueReview.onclick=safe(()=>startReview(R.state().entries.find(e=>e.id===targetID&&!e.deleted)?.id));document.querySelector('.ml-learning-panel .ml-row').append(continueReview);

