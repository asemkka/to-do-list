{
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const addDays=(s,n)=>{const[y,m,d]=s.split('-').map(Number);const x=new Date(y,m-1,d+n);return x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())};
const fmt=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('ru-RU',{day:'numeric',month:'short'})};
const PRI={low:'Низкий',mid:'Средний',high:'Высокий'},PW={high:3,mid:2,low:1};
const REP={daily:'каждый день',weekly:'каждую неделю'};
const KEY='pinkTodo.v1';

/* ---------- API layer: REST-like backend ---------- */
const db={tasks:[],cats:['Учёба','Работа','Личное'],seeded:false};
try{const s=JSON.parse(localStorage.getItem(KEY));if(s)Object.assign(db,s)}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){}};
const logEl=$('apiLog');
function log(method,path,status,body){
  if(!logEl)return;
  const t=new Date().toLocaleTimeString('ru-RU');
  const line=document.createElement('div');
  line.innerHTML=`<span style="opacity:.6">${t}</span> <span class="m">${method}</span> ${esc(path)} <span class="ok">${status}</span>${body?'\n  '+esc(JSON.stringify(body).slice(0,120)):''}`;
  logEl.prepend(line);while(logEl.children.length>40)logEl.lastChild.remove();
}
const delay=()=>new Promise(r=>setTimeout(r,80+Math.random()*120));
const api={
  async request(method,path,body){
    await delay();
    const m=path.match(/^\/api\/(tasks|categories)(?:\/([\w-]+))?(\/complete)?$/);
    if(!m){log(method,path,404);throw new Error('Not found')}
    const[,res,id,complete]=m;let out,status=200;
    if(res==='categories'){
      if(method==='GET')out=db.cats;
      if(method==='POST'){if(!db.cats.includes(body.name))db.cats.push(body.name);out={name:body.name};status=201}
      if(method==='DELETE'){db.cats=db.cats.filter(c=>c!==decodeURIComponent(id));out=null;status=204}
    }else{
      if(method==='GET')out=id?db.tasks.find(t=>t.id===id):db.tasks;
      if(method==='POST'&&!id){out={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),done:false,pomos:0,created:Date.now(),...body};db.tasks.push(out);status=201}
      if(method==='POST'&&complete){
        const t=db.tasks.find(t=>t.id===id);t.done=!t.done;t.doneAt=t.done?Date.now():null;out=t;
        if(t.done&&t.repeat){
          const base=t.due||today();const next=addDays(base,t.repeat==='daily'?1:7);
          const n={...t,id:String(Date.now()+Math.random()),done:false,doneAt:null,pomos:0,created:Date.now(),due:next};
          db.tasks.push(n);out={...t,next:n.id};
        }
      }
      if(method==='PATCH'){const t=db.tasks.find(t=>t.id===id);Object.assign(t,body);out=t}
      if(method==='DELETE'){db.tasks=id?db.tasks.filter(t=>t.id!==id):db.tasks.filter(t=>!t.done);out=null;status=204}
    }
    save();log(method,path,status,method==='GET'?null:body||out);
    return structuredClone(out);
  },
  list:()=>api.request('GET','/api/tasks'),
  create:b=>api.request('POST','/api/tasks',b),
  update:(id,b)=>api.request('PATCH','/api/tasks/'+id,b),
  toggle:id=>api.request('POST',`/api/tasks/${id}/complete`),
  remove:id=>api.request('DELETE','/api/tasks/'+id),
  clearDone:()=>api.request('DELETE','/api/tasks'),
  cats:()=>api.request('GET','/api/categories'),
  addCat:name=>api.request('POST','/api/categories',{name}),
  delCat:name=>api.request('DELETE','/api/categories/'+encodeURIComponent(name))
};

/* ---------- state ---------- */
let tasks=[],cats=[],catFilter='all',editId=null;
const isOver=t=>!t.done&&t.due&&t.due<today();

async function refresh(){[tasks,cats]=await Promise.all([api.list(),api.cats()]);render()}

function render(){
  // category selects & chips
  const cur=$('fCat').value;
  $('fCat').innerHTML=cats.map(c=>`<option>${esc(c)}</option>`).join('');
  if(cats.includes(cur))$('fCat').value=cur;
  if(catFilter!=='all'&&!cats.includes(catFilter))catFilter='all';
  $('catChips').innerHTML=['all',...cats].map(c=>`<button class="chip${c===catFilter?' on':''}" data-c="${esc(c)}">${c==='all'?'Все категории':esc(c)}</button>`).join('');
  $('catList').innerHTML=cats.map(c=>`<span class="chip on" style="display:inline-flex;align-items:center;gap:6px">${esc(c)} <button data-del="${esc(c)}" aria-label="Удалить категорию ${esc(c)}" style="background:none;color:#fff;min-height:30px;padding:0 4px">×</button></span>`).join('');

  // list
  const q=$('q').value.trim().toLowerCase(),st=$('stat').value,so=$('sort').value;
  let v=tasks.filter(t=>(catFilter==='all'||t.cat===catFilter)&&(!q||t.title.toLowerCase().includes(q))&&(st==='all'||(st==='open'&&!t.done)||(st==='done'&&t.done)||(st==='over'&&isOver(t))));
  v.sort((a,b)=>a.done-b.done||(so==='pri'?PW[b.pri]-PW[a.pri]:so==='new'?b.created-a.created:(a.due||'9999').localeCompare(b.due||'9999')||PW[b.pri]-PW[a.pri]));
  $('list').innerHTML=v.length?v.map(t=>{
    const over=isOver(t);
    return `<li class="task p-${t.pri}${t.done?' done':''}${over?' over':''}">
      <input type="checkbox" data-tog="${t.id}" ${t.done?'checked':''} aria-label="Выполнено: ${esc(t.title)}">
      <div><div class="t">${esc(t.title)}</div><div class="meta">
        <span>${PRI[t.pri]}</span>${t.cat?`<span>${esc(t.cat)}</span>`:''}
        ${t.due?`<span class="${over?'bad':''}">${over?'Просрочено · ':'до '}${fmt(t.due)}</span>`:''}
        ${t.repeat?`<span>↻ ${REP[t.repeat]}</span>`:''}${t.pomos?`<span>🍅 ${t.pomos}</span>`:''}
      </div></div>
      <div class="acts"><button data-edit="${t.id}" aria-label="Изменить">✎</button><button data-rm="${t.id}" aria-label="Удалить">✕</button></div>
    </li>`}).join(''):'<li class="empty">Здесь пока пусто</li>';

  // stats
  const total=tasks.length,done=tasks.filter(t=>t.done).length,over=tasks.filter(isOver).length,pct=total?Math.round(done/total*100):0;
  $('hTotal').textContent=total;$('hPct').textContent=pct+'%';$('hOver').textContent=over;
  $('dPct').textContent=pct+'%';$('dTxt').textContent=`${done} из ${total} выполнено · ${total-done} в работе`;
  $('arc').setAttribute('stroke-dasharray',`${pct*3.14} 314`);
  const row=(label,arr)=>{const d=arr.filter(t=>t.done).length,p=arr.length?Math.round(d/arr.length*100):0;return `<div class="row"><span>${esc(label)}</span><div class="track"><div class="fill" style="width:${p}%"></div></div><b>${p}%</b></div>`};
  $('catRows').innerHTML=cats.map(c=>row(c,tasks.filter(t=>t.cat===c))).join('');
  $('priRows').innerHTML=['high','mid','low'].map(p=>row(PRI[p],tasks.filter(t=>t.pri===p))).join('');

  // pomodoro select
  const ps=$('pTask').value,open=tasks.filter(t=>!t.done);
  $('pTask').innerHTML='<option value="">Без задачи</option>'+open.map(t=>`<option value="${t.id}">${esc(t.title)}</option>`).join('');
  if(open.some(t=>t.id===ps))$('pTask').value=ps;
  $('sampleNote').hidden=!db.seeded||tasks.length===0;
}

/* ---------- events ---------- */
$('addForm').addEventListener('submit',async e=>{
  e.preventDefault();const title=$('fTitle').value.trim();if(!title)return;
  const b={title,pri:$('fPri').value,cat:$('fCat').value,due:$('fDue').value||null,repeat:$('fRep').value||null};
  if(editId){await api.update(editId,b);editId=null;$('fSubmit').textContent='Добавить'}else await api.create(b);
  $('fTitle').value='';$('fDue').value='';$('fRep').value='';refresh();
});
$('list').addEventListener('click',async e=>{
  const b=e.target.closest('[data-tog],[data-rm],[data-edit]');if(!b)return;
  if(b.dataset.tog)await api.toggle(b.dataset.tog);
  if(b.dataset.rm)await api.remove(b.dataset.rm);
  if(b.dataset.edit){const t=tasks.find(t=>t.id===b.dataset.edit);editId=t.id;$('fTitle').value=t.title;$('fPri').value=t.pri;$('fCat').value=t.cat;$('fDue').value=t.due||'';$('fRep').value=t.repeat||'';$('fSubmit').textContent='Сохранить';$('fTitle').focus();return}
  refresh();
});
$('catChips').addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(b){catFilter=b.dataset.c;render()}});
['q','sort','stat'].forEach(id=>$(id).addEventListener('input',render));
$('catForm').addEventListener('submit',async e=>{e.preventDefault();const n=$('catName').value.trim();if(n){await api.addCat(n);$('catName').value='';refresh()}});
$('catList').addEventListener('click',async e=>{const b=e.target.closest('[data-del]');if(b){await api.delCat(b.dataset.del);refresh()}});
$('clearDone').addEventListener('click',async()=>{await api.clearDone();refresh()});
$('copyJson').addEventListener('click',async e=>{
  const data=await api.list();
  try{await navigator.clipboard.writeText(JSON.stringify(data,null,2));e.target.textContent='Скопировано!'}catch(err){e.target.textContent='Не удалось'}
  setTimeout(()=>e.target.textContent='Копировать JSON',1500);
});

/* ---------- pomodoro ---------- */
const MODES={focus:{s:25*60,l:'Фокус · 25 минут'},brk:{s:5*60,l:'Перерыв · 5 минут'}};
let mode='focus',left=MODES.focus.s,timer=null,sessions=0;
const draw=()=>{$('clock').textContent=pad(Math.floor(left/60))+':'+pad(left%60);$('pMode').textContent=MODES[mode].l;$('pCount').textContent=sessions?`Завершено сессий: ${sessions}`:'Выберите задачу и нажмите «Старт»';document.title=timer?`${$('clock').textContent} · To-Do`:'To-Do List с API'};
function beep(){try{const a=new AudioContext(),o=a.createOscillator(),g=a.createGain();o.frequency.value=880;o.connect(g);g.connect(a.destination);g.gain.setValueAtTime(.2,a.currentTime);g.gain.exponentialRampToValueAtTime(.001,a.currentTime+.8);o.start();o.stop(a.currentTime+.8)}catch(e){}}
async function finish(){
  if(mode==='focus'){sessions++;const id=$('pTask').value;if(id){const t=tasks.find(t=>t.id===id);await api.update(id,{pomos:(t.pomos||0)+1});refresh()}}
  mode=mode==='focus'?'brk':'focus';left=MODES[mode].s;beep();
}
$('pStart').addEventListener('click',()=>{
  if(timer){clearInterval(timer);timer=null;$('pStart').textContent='Старт'}
  else{let end=Date.now()+left*1000;timer=setInterval(async()=>{left=Math.max(0,Math.round((end-Date.now())/1000));if(!left){await finish();end=Date.now()+left*1000}draw()},250);$('pStart').textContent='Пауза'}
  draw();
});
$('pReset').addEventListener('click',()=>{clearInterval(timer);timer=null;left=MODES[mode].s;$('pStart').textContent='Старт';draw()});
$('pSkip').addEventListener('click',()=>{const run=!!timer;clearInterval(timer);timer=null;mode=mode==='focus'?'brk':'focus';left=MODES[mode].s;$('pStart').textContent='Старт';draw();if(run)$('pStart').click()});

/* ---------- seed & start ---------- */
(async()=>{
  if(!db.seeded&&!db.tasks.length){
    db.seeded=true;const d=today();
    for(const t of[
      {title:'Подготовить доклад по истории',pri:'high',cat:'Учёба',due:addDays(d,2)},
      {title:'Сдать отчёт за неделю',pri:'high',cat:'Работа',due:addDays(d,-1)},
      {title:'Зарядка 15 минут',pri:'mid',cat:'Личное',due:d,repeat:'daily'},
      {title:'Разобрать почту',pri:'low',cat:'Работа',due:addDays(d,4),repeat:'weekly'},
      {title:'Прочитать главу 5',pri:'mid',cat:'Учёба',due:addDays(d,1)}
    ])await api.create(t);
    await api.toggle(db.tasks[4].id);
  }
  draw();refresh();
})();
}
