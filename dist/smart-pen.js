import { api } from './api.js';
import { icon } from './ui.js';

export function mountSmartPen(toast) {
  const root=document.querySelector('.lesson-content')||document.querySelector('#main');
  if(!root)return()=>{};
  const scope=(location.hash.split('?')[0].replace(/^#\//,'')||'dashboard');
  const endpoint='/api/student/ink?scope='+encodeURIComponent(scope);
  const canvas=document.createElement('canvas');canvas.className='smart-ink';canvas.setAttribute('aria-label','مساحة القلم الذكي');
  const launcher=document.createElement('button');launcher.className='smart-launcher';launcher.type='button';launcher.innerHTML=icon('pen');launcher.setAttribute('aria-label','القلم الذكي');launcher.setAttribute('aria-expanded','false');launcher.title='القلم الذكي: كتابة، تمييز، تحريك وتغيير حجم الرسومات، قص السؤال، وممحاة';
  const dock=document.createElement('section');dock.className='smart-dock';dock.hidden=true;dock.setAttribute('aria-label','أدوات القلم الذكي');
  dock.innerHTML=`<p class="smart-help">اختر أداة، وستُغلق القائمة تلقائيًا. اضغط الزر الأصفر لتبديل الأداة.</p><div class="smart-tools" role="toolbar" aria-label="أدوات القلم">${[['pen','pen','القلم'],['marker','layers','التمييز'],['select','target','التحديد'],['crop','file','القص'],['eraser','close','الممحاة']].map(([mode,ico,title])=>`<button type="button" data-smart-mode="${mode}" aria-pressed="false">${icon(ico)}<span>${title}</span></button>`).join('')}<button type="button" data-smart="close" aria-label="إغلاق القلم">${icon('close')}</button></div><div class="smart-options"><input type="color" value="#6552bd" aria-label="لون القلم"><input type="range" min="1" max="12" value="3" aria-label="سمك القلم"><button type="button" data-smart="undo">تراجع</button><button type="button" data-smart="clear">مسح الكتابة</button></div><p class="smart-status" role="status">اختر أداة للبدء.</p><div class="smart-crop-actions" hidden><button type="button" class="btn btn-primary btn-sm" data-smart="tutor">إرسال للمدرس الذكي</button><button type="button" class="btn btn-outline btn-sm" data-smart="save">حفظ في الدفتر</button></div>`;
  const oldPosition=root.style.position;root.style.position='relative';root.append(canvas);document.body.append(launcher,dock);
  const ctx=canvas.getContext('2d'),status=dock.querySelector('.smart-status'),actions=dock.querySelector('.smart-crop-actions');
  let mode='view',strokes=[],active=null,start=null,selection=null,selectedStroke=null,transform=null,suppressTextSelection=false,cropImage=null,disposed=false,pointer=null,touchSelecting=false,saveChain=Promise.resolve(),loading=true;
  function strokeBounds(stroke){const xs=stroke.points.map(p=>p.x),ys=stroke.points.map(p=>p.y);const x=Math.min(...xs),y=Math.min(...ys);return{x,y,w:Math.max(.006,Math.max(...xs)-x),h:Math.max(.006,Math.max(...ys)-y)};}
  function paint(){
    const w=root.clientWidth,h=root.scrollHeight,dpr=Math.min(devicePixelRatio||1,2);
    if(w*h*dpr*dpr>24000000){canvas.width=w;canvas.height=h;}else{canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    canvas.style.width=w+'px';canvas.style.height=h+'px';ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);ctx.clearRect(0,0,w,h);ctx.lineCap='round';ctx.lineJoin='round';
    for(const s of strokes){ctx.save();ctx.globalCompositeOperation=s.kind==='eraser'?'destination-out':'source-over';ctx.globalAlpha=s.kind==='marker'?.32:1;ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.lineWidth=s.size;ctx.beginPath();s.points.forEach((p,i)=>i?ctx.lineTo(p.x*w,p.y*h):ctx.moveTo(p.x*w,p.y*h));if(s.points.length===1){ctx.arc(s.points[0].x*w,s.points[0].y*h,s.size/2,0,2*Math.PI);ctx.fill();}else ctx.stroke();ctx.restore();}
    if(selection){ctx.strokeStyle='#6552bd';ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.strokeRect(selection.x*w,selection.y*h,selection.w*w,selection.h*h);ctx.setLineDash([]);}
    if(selectedStroke){const b=strokeBounds(selectedStroke);ctx.save();ctx.strokeStyle='#d9a900';ctx.fillStyle='#f5c842';ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.strokeRect(b.x*w-5,b.y*h-5,b.w*w+10,b.h*h+10);ctx.setLineDash([]);ctx.fillRect((b.x+b.w)*w-6,(b.y+b.h)*h-6,12,12);ctx.restore();}
  }
  const point=ev=>{const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(ev.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(ev.clientY-r.top)/r.height))};};
  function hitStroke(p){for(let i=strokes.length-1;i>=0;i--){const stroke=strokes[i],b=strokeBounds(stroke),pad=Math.max(.012,(stroke.size||3)/Math.max(canvas.clientWidth,canvas.clientHeight));if(p.x>=b.x-pad&&p.x<=b.x+b.w+pad&&p.y>=b.y-pad&&p.y<=b.y+b.h+pad)return stroke;}return null;}
  function rootPointerDown(ev){if(ev.pointerType==='touch'||mode!=='select'||dock.contains(ev.target))return;const p=point(ev),stroke=hitStroke(p);if(!stroke){if(ev.target.closest('button,a,input,textarea,select,summary'))return;selectedStroke=null;paint();return;}selectedStroke=stroke;const b=strokeBounds(stroke),handle=Math.abs(p.x-(b.x+b.w))<.035&&Math.abs(p.y-(b.y+b.h))<.035;transform={pointerId:ev.pointerId,stroke,kind:handle?'resize':'move',start:p,bounds:b,original:stroke.points.map(q=>({...q}))};try{ev.target.setPointerCapture(ev.pointerId);}catch{}ev.preventDefault();suppressTextSelection=false;paint();}
  function rootPointerMove(ev){if(ev.pointerType==='touch'||!transform||transform.pointerId!==ev.pointerId)return;const p=point(ev),t=transform;if(t.kind==='move'){const dx=p.x-t.start.x,dy=p.y-t.start.y;t.stroke.points=t.original.map(q=>({x:Math.max(0,Math.min(1,q.x+dx)),y:Math.max(0,Math.min(1,q.y+dy))}));}else{const sx=Math.max(.2,Math.min(5,(p.x-t.bounds.x)/t.bounds.w)),sy=Math.max(.2,Math.min(5,(p.y-t.bounds.y)/t.bounds.h));t.stroke.points=t.original.map(q=>({x:Math.max(0,Math.min(1,t.bounds.x+(q.x-t.bounds.x)*sx)),y:Math.max(0,Math.min(1,t.bounds.y+(q.y-t.bounds.y)*sy))}));}paint();}
  function rootPointerUp(ev){if(ev.pointerType==='touch')return;if(transform&&transform.pointerId===ev.pointerId){transform=null;suppressTextSelection=false;persist();paint();return;}selected(ev);}
  function rootPointerCancel(ev){if(ev.pointerType==='touch')return;if(transform&&transform.pointerId===ev.pointerId){transform.stroke.points=transform.original;transform=null;suppressTextSelection=false;paint();}}
  function rootTouchStart(ev){
    if(mode!=='select'||dock.contains(ev.target)||!ev.changedTouches?.length)return;
    const touch=ev.changedTouches[0],p=point(touch),stroke=hitStroke(p);
    if(!stroke){if(ev.target.closest?.('button,a,input,textarea,select,summary'))return;selectedStroke=null;paint();return;}
    touchSelecting=true;selectedStroke=stroke;
    const b=strokeBounds(stroke),handle=Math.abs(p.x-(b.x+b.w))<.035&&Math.abs(p.y-(b.y+b.h))<.035;
    transform={pointerId:touch.identifier,stroke,kind:handle?'resize':'move',start:p,bounds:b,original:stroke.points.map(q=>({...q})),touch:true};
    ev.preventDefault();paint();
  }
  function rootTouchMove(ev){
    if(!touchSelecting||!transform?.touch)return;
    const touch=[...ev.changedTouches].find(item=>item.identifier===transform.pointerId);
    if(!touch)return;
    ev.preventDefault();
    const p=point(touch),t=transform;
    if(t.kind==='move'){
      const dx=p.x-t.start.x,dy=p.y-t.start.y;
      t.stroke.points=t.original.map(q=>({x:Math.max(0,Math.min(1,q.x+dx)),y:Math.max(0,Math.min(1,q.y+dy))}));
    }else{
      const sx=Math.max(.2,Math.min(5,(p.x-t.bounds.x)/t.bounds.w)),sy=Math.max(.2,Math.min(5,(p.y-t.bounds.y)/t.bounds.h));
      t.stroke.points=t.original.map(q=>({x:Math.max(0,Math.min(1,t.bounds.x+(q.x-t.bounds.x)*sx)),y:Math.max(0,Math.min(1,t.bounds.y+(q.y-t.bounds.y)*sy))}));
    }
    paint();
  }
  function rootTouchEnd(ev){
    if(!touchSelecting||!transform?.touch||![...ev.changedTouches].some(item=>item.identifier===transform.pointerId))return;
    ev.preventDefault();touchSelecting=false;transform=null;suppressTextSelection=false;persist();paint();
  }
  function rootTouchCancel(ev){
    if(!touchSelecting||!transform?.touch||![...ev.changedTouches].some(item=>item.identifier===transform.pointerId))return;
    transform.stroke.points=transform.original;touchSelecting=false;transform=null;suppressTextSelection=false;paint();
  }
  function persist(){const json=JSON.stringify(strokes);saveChain=saveChain.catch(()=>{}).then(()=>api(endpoint,{method:'PUT',body:{strokes:JSON.parse(json)}})).catch(err=>{if(!disposed)toast(err.message);});}
  function setMode(next){mode=next;dock.dataset.mode=next;selection=null;selectedStroke=null;transform=null;paint();canvas.style.pointerEvents=['view','select'].includes(next)?'none':'auto';root.classList.toggle('smart-selecting',next==='select');launcher.dataset.mode=next;dock.querySelectorAll('[data-smart-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.smartMode===next)));status.textContent=({view:'القلم مغلق.',pen:'اكتب بإصبعك أو القلم. تُحفظ الكتابة في حسابك.',marker:'مرّر فوق النص لتمييزه.',select:'اضغط على رسم لتحريكه، واسحب المربع الأصفر لتغيير حجمه. ويمكنك تحديد النص من الصفحة.',crop:'اسحب حول السؤال لقصّه. تظهر خيارات الحفظ والإرسال بعد رفع إصبعك.',eraser:'مرّر فوق الكتابة لمسحها.'})[next];actions.hidden=true;}
  async function capture(){
    if(!selection||selection.w*canvas.clientWidth<10||selection.h*canvas.clientHeight<10)return;
    status.textContent='جارٍ تجهيز القصاصة…';
    try{
      const {default:html2canvas}=await import('./assets/capture.bundle.js');
      const r=root.getBoundingClientRect(),s={...selection};selection=null;paint();
      const shot=await html2canvas(root,{scale:Math.min(devicePixelRatio||1,2),backgroundColor:getComputedStyle(document.body).backgroundColor,useCORS:true,allowTaint:false,logging:false,ignoreElements:el=>el===canvas||el.matches?.('iframe,video,.smart-dock,.smart-launcher'),x:s.x*r.width,y:s.y*root.scrollHeight,width:s.w*r.width,height:s.h*root.scrollHeight,windowWidth:innerWidth,windowHeight:innerHeight});
      if(disposed)return;
      cropImage=shot.toDataURL('image/png');actions.hidden=false;dock.hidden=false;launcher.setAttribute('aria-expanded','true');status.textContent='القصاصة جاهزة. احفظها في الدفتر أو أرسلها للمدرس الذكي.';
    }catch(err){if(!disposed)status.textContent='تعذر قص هذا المحتوى. جرّب نص السؤال أو أرفق صورته.';}
  }
  canvas.onpointerdown=ev=>{if(loading||pointer!==null||ev.button!==0)return;pointer=ev.pointerId;ev.preventDefault();canvas.setPointerCapture(pointer);const p=point(ev);if(mode==='crop'){start=p;selection={x:p.x,y:p.y,w:0,h:0};}else{active={kind:mode,color:dock.querySelector('[type=color]').value,size:mode==='marker'?18:mode==='eraser'?28:Number(dock.querySelector('[type=range]').value),points:[p]};if(strokes.length>=500)strokes.shift();strokes.push(active);}paint();};
  canvas.onpointermove=ev=>{if(pointer!==ev.pointerId)return;const p=point(ev);if(start)selection={x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),w:Math.abs(start.x-p.x),h:Math.abs(start.y-p.y)};else if(active&&active.points.length<10000)active.points.push(p);paint();};
  canvas.onpointerup=ev=>{if(pointer!==ev.pointerId)return;pointer=null;if(active){active=null;persist();}if(start){start=null;void capture();}};
  canvas.onpointercancel=()=>{pointer=null;active=null;start=null;selection=null;paint();persist();};
  function selected(ev){if(suppressTextSelection){suppressTextSelection=false;return;}if(mode!=='select'||dock.contains(ev.target))return;const text=window.getSelection()?.toString().trim();const range=window.getSelection()?.rangeCount?window.getSelection().getRangeAt(0).getBoundingClientRect():null;const r=text&&range?range:ev.target.closest('p,h1,h2,h3,.question-card,article')?.getBoundingClientRect();if(r){const bounds=root.getBoundingClientRect();selection={x:(r.left-bounds.left)/bounds.width,y:(r.top-bounds.top)/root.scrollHeight,w:r.width/bounds.width,h:r.height/root.scrollHeight};paint();status.textContent=text?'تم تحديد النص؛ يمكنك نسخه من قائمة المتصفح.':'تم تحديد العنصر. اختر القص لتحديد صورة منه.';}}
  launcher.onclick=()=>{dock.hidden=!dock.hidden;launcher.setAttribute('aria-expanded',String(!dock.hidden));if(!dock.hidden&&mode==='view')status.textContent='اختر أداة من القائمة. سيبقى الزر الأصفر ظاهرًا بعد الاختيار.';};
  async function click(ev){const b=ev.target.closest('button');if(!b)return;if(b.dataset.smartMode){setMode(b.dataset.smartMode);dock.hidden=true;launcher.setAttribute('aria-expanded','false');return;}const action=b.dataset.smart;
    if(action==='close'){dock.hidden=true;launcher.setAttribute('aria-expanded','false');setMode('view');}
    if(action==='undo'){strokes.pop();paint();persist();}
    if(action==='clear'){strokes=[];paint();persist();}
    if(['save','tutor'].includes(action)&&cropImage){b.disabled=true;try{if(action==='save'){await api('/api/notebook',{method:'POST',body:{title:'قصاصة من '+(document.querySelector('#main h1')?.textContent||'رُزمة'),image:cropImage,source:location.hash.split('?')[0]||'#/dashboard'}});toast('حُفظت القصاصة في حسابك');actions.hidden=true;cropImage=null;status.textContent='تم الحفظ في الدفتر. يمكنك إغلاق القائمة أو اختيار أداة أخرى.';}else{sessionStorage.setItem('ruzmah-pending-tutor-image',cropImage);location.hash='#/tutor';}}catch(err){toast(err.message);}finally{b.disabled=false;}}
  }
  dock.addEventListener('click',click);root.addEventListener('pointerdown',rootPointerDown);root.addEventListener('pointermove',rootPointerMove);root.addEventListener('pointerup',rootPointerUp);root.addEventListener('pointercancel',rootPointerCancel);root.addEventListener('touchstart',rootTouchStart,{passive:false});root.addEventListener('touchmove',rootTouchMove,{passive:false});root.addEventListener('touchend',rootTouchEnd,{passive:false});root.addEventListener('touchcancel',rootTouchCancel,{passive:false});
  const observer=new ResizeObserver(paint);observer.observe(root);
  void api(endpoint).then(data=>{if(!disposed){strokes=data;loading=false;paint();}}).catch(err=>{loading=false;toast(err.message);});paint();setMode('view');
  return()=>{disposed=true;observer.disconnect();root.removeEventListener('pointerdown',rootPointerDown);root.removeEventListener('pointermove',rootPointerMove);root.removeEventListener('pointerup',rootPointerUp);root.removeEventListener('pointercancel',rootPointerCancel);root.removeEventListener('touchstart',rootTouchStart);root.removeEventListener('touchmove',rootTouchMove);root.removeEventListener('touchend',rootTouchEnd);root.removeEventListener('touchcancel',rootTouchCancel);root.classList.remove('smart-selecting');root.style.position=oldPosition;canvas.remove();launcher.remove();dock.remove();};
}
