
const list=document.getElementById('video-list'),panel=document.getElementById('player-panel'),player=document.getElementById('offline-player'),playerTitle=document.getElementById('player-title');
let activeUrl='';
const escapeHtml=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const formatSize=value=>value<1024*1024?(value/1024).toFixed(0)+' كيلوبايت':(value/1024/1024).toFixed(1)+' ميجابايت';
async function savedVideos(){
 const result=[];
 for(const name of await caches.keys()){
  if(!name.startsWith('ruzmah-files-'))continue;
  const cache=await caches.open(name);
  for(const request of await cache.keys()){
   const path=new URL(request.url).pathname;
   if(!path.startsWith('/offline-video/'))continue;
   const response=await cache.match(request);
   if(!response)continue;
   result.push({cacheName:name,request,id:decodeURIComponent(path.split('/').pop()),name:decodeURIComponent(response.headers.get('X-Ruzmah-Name')||'فيديو محفوظ'),size:Number(response.headers.get('Content-Length'))||0});
  }
 }
 return result;
}
async function play(item){
 const cache=await caches.open(item.cacheName),response=await cache.match(item.request);
 if(!response){await render();return;}
 if(activeUrl)URL.revokeObjectURL(activeUrl);
 activeUrl=URL.createObjectURL(await response.blob());
 playerTitle.textContent=item.name;
 panel.classList.remove('hidden');
 player.src=activeUrl;
 player.load();
 panel.scrollIntoView({behavior:'smooth',block:'start'});
}
async function render(){
 const videos=await savedVideos();
 list.innerHTML=videos.length?videos.map((v,i)=>'<article class="item"><div><div class="item-title">'+escapeHtml(v.name)+'</div><small>'+(v.size?formatSize(v.size):'محفوظ على هذا الجهاز')+'</small></div><div class="actions"><button class="primary" data-play="'+i+'">▶ تشغيل</button><button class="danger" data-delete="'+i+'">حذف</button></div></article>').join(''):'<div class="empty"><b>ما فيه فيديوهات محفوظة حتى الآن</b><br>افتح رُزمة وأنت متصل بالإنترنت، ثم افتح الدرس واضغط «تنزيل الفيديو للمشاهدة دون إنترنت».</div>';
 list.querySelectorAll('[data-play]').forEach(button=>button.addEventListener('click',()=>play(videos[Number(button.dataset.play)])));
 list.querySelectorAll('[data-delete]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;const item=videos[Number(button.dataset.delete)];const cache=await caches.open(item.cacheName);await cache.delete(item.request);if(activeUrl){player.pause();player.removeAttribute('src');URL.revokeObjectURL(activeUrl);activeUrl='';panel.classList.add('hidden');}await render();}));
 const requested=new URLSearchParams(location.hash.slice(1)).get('video');
 if(requested){const item=videos.find(v=>v.id===requested);if(item)await play(item);}
}
function updateConnection(){document.getElementById('connection').textContent=navigator.onLine?'● متصل بالإنترنت — التنزيلات متاحة للتشغيل':'● غير متصل — وضع المشاهدة دون إنترنت';}
window.addEventListener('online',updateConnection);window.addEventListener('offline',updateConnection);window.addEventListener('beforeunload',()=>{if(activeUrl)URL.revokeObjectURL(activeUrl);});
updateConnection();render().catch(()=>{list.innerHTML='<div class="empty">تعذر قراءة التنزيلات في هذا المتصفح. افتح رُزمة من متصفح حديث يدعم التخزين دون اتصال.</div>';});
