import {drawNumberText} from './number_layout_v25.js';
import {redRegions,pixels,norm,valid,pairsFor} from './model_v19.js';
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
import {markerColors,markerChannel,markerLabel} from '../materials/editor_model_v16.js?v=marker-toggles';

const spreadPreferences=new WeakMap();

export function openCorrection(B){
 const {dialog,source}=B,owner=B.page();let mode=B.draft()?'number':'red',markerMode='green',tool='draw',selected=null,drag=null,zoom=1,space=false,showOn=false,view=owner.key,drawGeneration=0,image=null,redMask=null,closed=false,pending=B.draft(),pinch=null;
 dialog.classList.add('kc-correction');dialog.replaceChildren();
 const head=node('header'),title=node('strong',owner.label+'・修正モード'),status=node('output'),error=node('p');status.setAttribute('role','status');error.setAttribute('role','alert');error.className='kc-correction-error';const body=node('div');body.className='kc-correction-body';const side=node('aside'),viewport=node('div');viewport.className='kc-correction-viewport';const canvas=node('canvas');canvas.setAttribute('aria-label','修正する紙面');viewport.append(canvas);body.append(side,viewport);
 const pageKeys=[...source.keys()];
 let spread=spreadPreferences.get(dialog)===true,companionPage=null;
 const companionCanvas=node('canvas'),companionLabel=node('span');
 const companion=button('',async()=>{
  if(!companionPage)return;
  if(mode==='number'){
   view=companionPage.key;selected=null;drag=null;loadImage();refresh();
  }else{
   await B.goto(pageKeys.indexOf(companionPage.key)-pageKeys.indexOf(owner.key));
  }
 });
 companion.className='kc-companion-page';companion.hidden=true;
 companion.append(companionLabel,companionCanvas);viewport.append(companion);
 const row=node('div');row.className='kc-correction-row';head.append(title,row,status,error);dialog.append(head,body);
 function safe(f){return async e=>{try{error.textContent='';await f(e)}catch(e){error.textContent=e.message}}}
 function button(label,fn){const b=node('button',label);b.type='button';b.onclick=safe(fn);return b}
 const modes=node('div');modes.className='kc-correction-modes';for(const [id,label]of [['red','赤文字'],['green','緑マーカー'],['yellow','黄色マーカー'],['number','番号対応']]){const b=button(label,()=>{mode=id==='yellow'?'green':id;if(mode==='green'){markerMode=id;color.value=markerColors[id]}tool='draw';selected=null;drag=null;if(id!=='number')view=owner.key;refresh();loadImage()});b.dataset.mode=id;modes.append(b)}
 const previewButton=button('消える部分をプレビュー',()=>{showOn=!showOn;previewButton.setAttribute('aria-pressed',String(showOn));draw()});
 let returnTool='draw';
 const drawing=button('囲んで追加',()=>{tool='draw';selected=null;drag=null;lastTap=null;extra.open=false;refresh();draw()}),selecting=button('選択・移動',()=>{tool='select';drag=null;refresh()}),panning=button('画面を移動',()=>{if(tool==='pan')tool=returnTool;else{returnTool=tool;tool='pan'}drag=null;lastTap=null;extra.open=false;refresh()});panning.className='kc-pan-button';const spreadButton=button('',()=>{
  spread=!spread;spreadPreferences.set(dialog,spread);loadImage();
 });
 spreadButton.hidden=pageKeys.length<2;
 row.append(drawing,panning,spreadButton);
 const pageSelect=node('select');pageSelect.setAttribute('aria-label','修正画面の表示ページ');for(const p of source.values()){const o=node('option',p.label);o.value=p.key;pageSelect.append(o)}pageSelect.value=view;pageSelect.onchange=safe(()=>{if(mode!=='number'&&pageSelect.value!==owner.key)throw Error('赤文字・マーカーの修正は編集開始したページで行います。前／次からページを切り替えてください');view=pageSelect.value;selected=null;loadImage();refresh()});
 const zoomLabel=node('span'),save=button('下書きを保存',()=>B.save()),publish=button('公開する',()=>B.publish());
 const extra=node('details'),summary=node('summary','表示・操作'),extraPanel=node('div');extra.className='kc-correction-extra';extraPanel.className='kc-correction-row';extra.append(summary,extraPanel);title.after(extra);extraPanel.append(selecting,previewButton,button('画面に合わせる',fit),button('−',()=>setZoom(zoom/1.2)),zoomLabel,button('＋',()=>setZoom(zoom*1.2)),pageSelect,button('保存して前へ',()=>B.goto(-1)),button('保存して次へ',()=>B.goto(1)),button('その他の文字・履歴',()=>{dispose();dialog.classList.remove('kc-correction');B.legacy()}));extraPanel.addEventListener('click',e=>{if(e.target.closest('button'))extra.open=false});extraPanel.addEventListener('change',()=>extra.open=false);row.append(modes,save,publish,button('編集を終了',async()=>{await B.end();dispose()}));
 const help=node('p');help.className='kc-correction-help';side.append(help);
 const redType=node('select');redType.setAttribute('aria-label','赤文字の範囲の種類');for(const [value,label]of [['hide','隠す範囲（左ドラッグ）'],['keep','残す範囲（右ドラッグ）']]){const o=node('option',label);o.value=value;redType.append(o)}
 const color=node('input');color.type='color';color.value=markerColors.green;color.setAttribute('aria-label','遮蔽色');color.oninput=safe(()=>{if(selected?.type==='green')change(()=>{selected.item.color=color.value});draw()});
 const tools=node('div');tools.className='kc-correction-row';tools.append(redType,node('span','遮蔽色'),color);side.append(tools);
 const pairPanel=node('section'),step=node('p'),text=node('input'),font=node('input');text.placeholder='表示する答え';text.setAttribute('aria-label','表示する答え');text.maxLength=500;font.type='number';font.min=4;font.max=512;font.value=34;font.setAttribute('aria-label','表示文字サイズ');
 const bodyAgain=button('本文を囲み直す',()=>{if(selected?.type==='pair'&&!pending)pending=pairDraft(selected);else pending={text:text.value,font_size:Number(font.value)};pending.stage='body';selected=null;tool='draw';storeDraft();view=owner.key;pageSelect.value=view;loadImage();refresh()}),answerAgain=button('解答を囲み直す',()=>{if(selected?.type==='pair'&&!pending)pending=pairDraft(selected);if(!pending?.body_rect)throw Error('先に本文の番号を囲んでください');pending.stage='answer';selected=null;tool='draw';storeDraft();refresh()});
 function pairDraft(s){return {existing:s.item.id,native:s.item.native,body_rect:s.item.body_rect,answer_page:s.item.answer_page,answer_rect:s.item.answer_rect,text:s.item.text,font_size:s.item.font_size}}
 pairPanel.append(step,text,font,bodyAgain,answerAgain,button('対応を登録',registerPair),button('選択を解除',()=>{pending=null;storeDraft();selected=null;refresh();draw()}));side.append(pairPanel);
 text.oninput=font.oninput=()=>{if(!pending&&selected?.type==='pair')pending=pairDraft(selected);pending=pending||{stage:'body'};pending.text=text.value;pending.font_size=Number(font.value);storeDraft()};
 const fields=node('section'),fieldsTitle=node('strong','選択範囲と文字サイズを調整'),inputs=[];fields.append(fieldsTitle);for(const label of ['X','Y','幅','高さ']){const l=node('label',label),input=node('input');input.type='number';input.step=1;input.setAttribute('aria-label',label);l.append(input);fields.append(l);inputs.push(input)}
 function rectOf(s){return s.type==='pair'?(s.part==='answer'?s.item.answer_rect:s.item.body_rect):s.item.rect||s.item}
 inputs.forEach(input=>input.onchange=safe(()=>{if(!selected)throw Error('先に範囲を選んでください');const p=source.get(selected.type==='pair'&&selected.part==='answer'?selected.item.answer_page:owner.key),r=norm(inputs.map(n=>Number(n.value)),p);if(!valid(r))throw Error('座標は紙面の中で指定してください');change(()=>setSelectedRect(r))}));
 fields.append(button('選択項目を削除',removeSelected));side.append(fields,button('元に戻す',()=>{B.undo();selected=null;refresh();draw()}),button('やり直す',()=>{B.redo();selected=null;refresh();draw()}));const list=node('div');list.className='kc-correction-list';side.append(list);
 function storeDraft(){B.setDraft(pending);updateStep()}
 function updateStep(){step.textContent=pending?.answer_rect?'③ 答えは枠の中央へ表示。指定サイズを上限に枠内へ自動調整':pending?.body_rect?'② 解答欄を囲む（別ページも選べます）':'① 答えを表示する本文の範囲を囲む'}
 function change(fn){B.update(fn);refresh();draw()}
 function regions(){return B.doc().regions||redRegions(owner)}
 function items(){const d=B.doc();if(mode==='red')return ['hide','keep'].flatMap(type=>regions()[type].map((item,i)=>({type,item,i})));if(mode==='green')return [...d.native.filter(n=>n.kind==='green'&&n.enabled).map(item=>({type:'green',item,native:true})),...d.annotations.filter(n=>n.kind==='green-mask').map(item=>({type:'green',item,native:false}))];return pairsFor(owner.key,d,source).filter(n=>n.enabled).flatMap(item=>{const out=[];if(view===owner.key)out.push({type:'pair',item,part:'body'});if(view===item.answer_page&&item.answer_rect)out.push({type:'pair',item,part:'answer'});return out})}
 function setSelectedRect(r){const s=selected,d=B.doc();if(s.type==='pair'){const n=s.item.native?d.native.find(n=>n.ref===s.item.id):d.pairs.find(n=>n.id===s.item.id);if(s.part==='answer')n.answer_rect=r;else if(s.item.native)n.rect=r;else n.body_rect=r;s.item[s.part==='answer'?'answer_rect':'body_rect']=r}else if(s.type==='green')s.item.rect=r;else {if(!d.regions)d.regions=redRegions(owner);d.regions[s.type][s.i]=r;s.item=r}}
 function choose(s){selected=s;tool='select';if(s.type==='green')color.value=s.item.color||markerColors.green;if(s.type==='pair'){text.value=s.item.text;font.value=s.item.font_size}refresh();draw()}
 function removeSelected(){if(!selected)throw Error('削除する範囲をクリックまたは一覧から選んでください');change(()=>{const s=selected,d=B.doc();if(s.type==='pair'){if(s.item.native)d.native.find(n=>n.ref===s.item.id).enabled=false;else d.pairs=d.pairs.filter(n=>n.id!==s.item.id)}else if(s.type==='green'){if(s.native)s.item.enabled=false;else d.annotations=d.annotations.filter(n=>n.id!==s.item.id)}else{if(!d.regions)d.regions=redRegions(owner);d.regions[s.type].splice(s.i,1)}});selected=null;pending=null;storeDraft();refresh();draw()}
 function registerPair(){if(!pending?.body_rect||!pending?.answer_rect||!pending.answer_page)throw Error('本文と解答欄を順に囲んでください');if(!text.value.trim()||!Number.isFinite(Number(font.value))||Number(font.value)<4||Number(font.value)>512)throw Error('答えと文字サイズ（4〜512）を確認してください');const value={text:text.value.trim(),font_size:Number(font.value),answer_page:pending.answer_page,answer_rect:pending.answer_rect,enabled:true};B.setDraft(null);change(()=>{const d=B.doc();if(pending.existing){const n=pending.native?d.native.find(n=>n.ref===pending.existing):d.pairs.find(n=>n.id===pending.existing);Object.assign(n,value,pending.native?{rect:pending.body_rect}:{body_rect:pending.body_rect})}else (d.pairs||=[]).push({id:randomId(),body_rect:pending.body_rect,...value})});pending=null;selected=null;view=owner.key;pageSelect.value=view;loadImage();refresh()}
 function refresh(){panning.setAttribute('aria-pressed',String(tool==='pan'));panning.textContent=tool==='pan'?'移動を終了':'画面を移動';viewport.dataset.tool=tool;modes.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===(mode==='green'?markerMode:mode))));drawing.setAttribute('aria-pressed',String(tool==='draw'));selecting.setAttribute('aria-pressed',String(tool==='select'));redType.hidden=mode!=='red';color.parentElement.querySelector('span').hidden=mode!=='green';color.hidden=mode!=='green';pairPanel.hidden=mode!=='number';help.textContent=mode==='red'?'左ドラッグで隠す範囲、右ドラッグで残す範囲。スマホは種類を選んで囲みます。ダブルクリック／ダブルタップで削除。':mode==='green'?'左ドラッグで選んだ色のマーカーを追加。既存の範囲を選んで移動・サイズ変更。ダブルクリック／ダブルタップで削除。':'本文の番号→解答欄の順に囲み、答えを入力して登録。既存対応は一覧から選んで囲み直せます。';help.textContent+=' 2本指で拡大・移動できます。1本指で動かすときは「画面を移動」。';updateStep();list.replaceChildren();items().forEach((s,i)=>{const label=s.type==='pair'?(s.part==='body'?'本文：':'解答：')+s.item.text:s.type==='green'?markerLabel(s.item.color)+' '+(i+1):(s.type==='hide'?'隠す':'残す')+' '+(i+1);list.append(button(label,()=>choose(s)))});fields.hidden=!selected;if(selected){const r=rectOf(selected),p=source.get(selected.type==='pair'&&selected.part==='answer'?selected.item.answer_page:owner.key);if(r) pixels(r,p).forEach((v,i)=>inputs[i].value=Math.round(v))}if(pending){text.value=pending.text||'';font.value=pending.font_size||34}save.disabled=publish.disabled=B.locked();}
 function draw(){if(!image||closed)return;const p=source.get(view),ctx=canvas.getContext('2d');ctx.clearRect(0,0,p.width,p.height);ctx.drawImage(image,0,0,p.width,p.height);const on=showOn||space,d=B.doc();
  if(view===owner.key){if(mode==='red'&&!on){const tmp=redMask||(redMask=document.createElement('canvas'));if(tmp.width!==p.width)tmp.width=p.width;if(tmp.height!==p.height)tmp.height=p.height;const c=tmp.getContext('2d');c.clearRect(0,0,p.width,p.height);c.fillStyle='#fff';regions().hide.forEach(r=>c.fillRect(...pixels(r,p)));regions().keep.forEach(r=>c.clearRect(...pixels(r,p)));ctx.drawImage(tmp,0,0)}if(mode==='green')items().forEach(s=>{if(on&&markerChannel(s.item.color)===markerMode)return;ctx.fillStyle=s.item.color||markerColors.green;ctx.fillRect(...pixels(s.item.rect,p))})}
  if(mode==='number')for(const pair of pairsFor(owner.key,d,source).filter(n=>n.enabled)){if(pair.answer_page===view&&pair.answer_rect){ctx.fillStyle='#fff';ctx.fillRect(...pixels(pair.answer_rect,p))}if(view===owner.key&&on){drawNumberText(ctx,pixels(pair.body_rect,p),pair.text,pair.font_size)}}
  const border=(r,color,width=2)=>{ctx.strokeStyle=color;ctx.lineWidth=width/zoom;ctx.strokeRect(...pixels(r,p))};for(const s of items())border(rectOf(s),s.type==='keep'?'#287ad1':s.type==='green'?'#16866f':'#d23d23');if(selected){const r=rectOf(selected);border(r,'#942acb',3);for(const [x,y]of [[r[0],r[1]],[r[0]+r[2],r[1]],[r[0],r[1]+r[3]],[r[0]+r[2],r[1]+r[3]]]){ctx.fillStyle='#942acb';ctx.fillRect(x*p.width-4/zoom,y*p.height-4/zoom,8/zoom,8/zoom)}}if(pending?.body_rect&&view===owner.key)border(pending.body_rect,'#de6f3c',3);if(pending?.answer_rect&&view===pending.answer_page)border(pending.answer_rect,'#1675c4',3);if(drag?.rect)border(drag.rect,'#942acb',2);
 }
 function adjacentPage(){
  const index=pageKeys.indexOf(view);
  const paired=index%2===0?index+1:index-1;
  return source.get(pageKeys[paired]??pageKeys[index-1]);
 }
 async function readPageImage(page){
  if(B.loadImage)return B.loadImage(page);
  const img=new Image();
  img.src=new URL(page.base,location.href);
  await img.decode();
  return img;
 }
 async function loadImage(){
  const generation=++drawGeneration;
  image=null;pageSelect.value=view;
  const p=source.get(view),next=spread?adjacentPage():null;
  companionPage=null;companion.hidden=true;
  viewport.classList.remove('kc-spread');
  spreadButton.setAttribute('aria-pressed',String(spread&&pageKeys.length>1));
  spreadButton.textContent=spread&&pageKeys.length>1?'1列表示':'2列表示';
  const [primary,other]=await Promise.allSettled([readPageImage(p),next?readPageImage(next):null]);
  if(generation!==drawGeneration||closed)return;
  if(primary.status==='rejected'){error.textContent='原本画像を読み込めません';return}
  image=primary.value;canvas.width=p.width;canvas.height=p.height;canvas.dataset.page=view;
  if(next&&other.status==='fulfilled'){
   companionPage=next;
   companionCanvas.width=other.value.width;companionCanvas.height=other.value.height;
   companionCanvas.getContext('2d').drawImage(other.value,0,0);
   companionLabel.textContent=next.label+'を'+(mode==='number'?'表示':'編集');
   companion.style.order=pageKeys.indexOf(next.key)<pageKeys.indexOf(view)?'-1':'1';
   companion.hidden=false;viewport.classList.add('kc-spread');
  }else if(next){error.textContent='隣の紙面を読み込めませんでした'}
  fit();
 }
 function setZoom(z,anchor,fixed){const p=source.get(view),box=viewport.getBoundingClientRect(),old=canvas.getBoundingClientRect();anchor=anchor||{clientX:box.left+viewport.clientWidth/2,clientY:box.top+viewport.clientHeight/2};const x=fixed?.[0]??(anchor.clientX-old.left)/(old.width||1),y=fixed?.[1]??(anchor.clientY-old.top)/(old.height||1);zoom=Math.max(.1,Math.min(4,z));canvas.style.width=p.width*zoom+'px';canvas.style.height=p.height*zoom+'px';if(companionPage){companionCanvas.style.width=companionPage.width*zoom+'px';companionCanvas.style.height=companionPage.height*zoom+'px'}zoomLabel.textContent=Math.round(zoom*100)+'%';const now=canvas.getBoundingClientRect();viewport.scrollLeft+=now.left+x*now.width-anchor.clientX;viewport.scrollTop+=now.top+y*now.height-anchor.clientY;draw()}
 function fit(){const p=source.get(view);const width=p.width+(companionPage?.width||0),height=Math.max(p.height,companionPage?.height||0);setZoom(Math.min((viewport.clientWidth-(companionPage?30:20))/width,(viewport.clientHeight-(companionPage?48:20))/height));viewport.scrollLeft=viewport.scrollTop=0}
 const point=e=>{const r=canvas.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]};
 function hit(pt){return items().filter(s=>{const r=rectOf(s);return pt[0]>=r[0]&&pt[0]<=r[0]+r[2]&&pt[1]>=r[1]&&pt[1]<=r[1]+r[3]}).sort((a,b)=>{const ar=rectOf(a),br=rectOf(b);return ar[2]*ar[3]-br[2]*br[3]})[0]}
 const touches=new Map();canvas.oncontextmenu=e=>e.preventDefault();viewport.onpointerdown=e=>{if(companion.contains(e.target))return;e.preventDefault();touches.set(e.pointerId,e);viewport.setPointerCapture(e.pointerId);if(touches.size>=2){drag=null;lastTap=null;if(touches.size===2){const [a,b]=[...touches.values()];pinch={distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),zoom,point:point({clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2})}}return}const pt=point(e),r=selected&&rectOf(selected),p=source.get(view);let corner=-1;if(r&&tool==='select')corner=[[r[0],r[1]],[r[0]+r[2],r[1]],[r[0],r[1]+r[3]],[r[0]+r[2],r[1]+r[3]]].findIndex(q=>Math.hypot((q[0]-pt[0])*p.width*zoom,(q[1]-pt[1])*p.height*zoom)<12);const h=hit(pt),pan=tool==='pan'||tool==='select'&&!h||e.target!==canvas;if(!pan&&e.button!==2&&tool==='select'&&h)choose(h);drag={id:e.pointerId,start:pt,screen:[e.clientX,e.clientY],scroll:[viewport.scrollLeft,viewport.scrollTop],last:pt,original:selected&&structuredClone(rectOf(selected)),action:pan?'pan':corner>=0?'resize':tool==='select'&&h?'move':'draw',corner,type:mode==='red'?(e.button===2?'keep':redType.value):mode};};
 viewport.onpointermove=e=>{if(touches.has(e.pointerId))touches.set(e.pointerId,e);if(pinch){if(touches.size===2){const [a,b]=[...touches.values()];setZoom(pinch.zoom*Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/(pinch.distance||1),{clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2},pinch.point)}return}if(!drag||drag.id!==e.pointerId)return;if(drag.action==='pan'){viewport.scrollLeft=drag.scroll[0]+drag.screen[0]-e.clientX;viewport.scrollTop=drag.scroll[1]+drag.screen[1]-e.clientY;return}const pt=point(e);drag.last=pt;drag.rect=[Math.min(pt[0],drag.start[0]),Math.min(pt[1],drag.start[1]),Math.abs(pt[0]-drag.start[0]),Math.abs(pt[1]-drag.start[1])];draw()};
 let lastTap=null,touchDeleteAt=0;viewport.onpointerup=safe(e=>{touches.delete(e.pointerId);if(pinch){if(!touches.size)pinch=null;drag=null;return}if(!drag||drag.id!==e.pointerId)return;const d=drag;drag=null;if(d.action==='pan'){lastTap=null;return}const pt=point(e),distance=Math.hypot(e.clientX-d.screen[0],e.clientY-d.screen[1]);if(distance<5){const h=hit(pt);if(e.pointerType==='touch'&&h&&lastTap&&Date.now()-lastTap.at<350&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<18){selected=h;touchDeleteAt=Date.now();removeSelected();lastTap=null;return}lastTap={at:Date.now(),x:e.clientX,y:e.clientY};if(h){choose(h);return}if(mode!=='number'){selected=null;refresh();draw();return}}
  if(d.action==='move'||d.action==='resize'){let r=d.original.slice();if(d.action==='move'){r[0]=Math.max(0,Math.min(1-r[2],r[0]+pt[0]-d.start[0]));r[1]=Math.max(0,Math.min(1-r[3],r[1]+pt[1]-d.start[1]))}else{const c=d.corner,opposite=[c===0||c===2?r[0]+r[2]:r[0],c<2?r[1]+r[3]:r[1]];r=[Math.min(pt[0],opposite[0]),Math.min(pt[1],opposite[1]),Math.abs(pt[0]-opposite[0]),Math.abs(pt[1]-opposite[1])]}if(valid(r))change(()=>setSelectedRect(r.map(v=>Math.round(v*1e6)/1e6)));return}
  let r=d.rect||[pt[0],pt[1],.07,.025];if(mode==='number'&&distance<5)r=[Math.min(pt[0],.93),Math.min(pt[1],.975),.07,.025];if(!valid(r)||r[2]<.001||r[3]<.001)return;r=r.map(v=>Math.round(v*1e6)/1e6);
  if(mode==='number'){pending=pending||{text:text.value,font_size:Number(font.value)||34,stage:'body'};if(!pending.body_rect||pending.stage==='body'){if(view!==owner.key)throw Error('本文は編集開始したページで囲んでください');pending.body_rect=r;delete pending.answer_rect;pending.stage='answer'}else{pending.answer_page=view;pending.answer_rect=r;pending.stage='text'}storeDraft();refresh();draw();return}
  change(()=>{if(mode==='red'){const doc=B.doc();if(!doc.regions)doc.regions=redRegions(owner);doc.regions[d.type].push(r)}else B.doc().annotations.push({id:randomId(),page:1,kind:'green-mask',rect:r,color:color.value})});
 });
 viewport.onpointercancel=()=>{drag=null;pinch=null;touches.clear();lastTap=null;draw()};viewport.ondblclick=safe(e=>{if(companion.contains(e.target))return;e.preventDefault();if(tool==='pan'||Date.now()-touchDeleteAt<400)return;const h=hit(point(e));if(h){selected=h;removeSelected()}});viewport.onwheel=e=>{e.preventDefault();setZoom(zoom*(e.deltaY<0?1.12:1/1.12),e)};
 const typing=e=>e.target.closest?.('input,textarea,select');const keydown=safe(async e=>{if(closed||!dialog.open||typing(e))return;if(e.code==='Space'){e.preventDefault();space=true;draw()}else if(e.key==='Enter'){e.preventDefault();await B.goto(1)}else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();await B.goto(e.key==='ArrowLeft'?-1:1)}}),keyup=e=>{if(e.code==='Space'){space=false;draw()}};dialog.addEventListener('keydown',keydown);dialog.addEventListener('keyup',keyup);dialog.addEventListener('close',dispose,{once:true});function dispose(){if(closed)return;closed=true;drawGeneration++;dialog.removeEventListener('keydown',keydown);dialog.removeEventListener('keyup',keyup);dialog.classList.remove('kc-correction')}
 B.watch(s=>{status.textContent=s;save.disabled=publish.disabled=B.locked()});refresh();if(!dialog.open)dialog.showModal();requestAnimationFrame(loadImage);
}

