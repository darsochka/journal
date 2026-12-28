const $ = s=>document.querySelector(s);
const $$ = s=>[...document.querySelectorAll(s)];
const root=document.documentElement;
const key='ka4ok.exam.1';
let state={};
try { state=JSON.parse(localStorage.getItem(key))||{} } catch {}
state.fav??=[]; state.done??=[]; state.drafts??={};
function save(){
 try {localStorage.setItem(key,JSON.stringify(state))}
 catch {$('#warning').hidden=false;$('#warning').textContent='Браузер заблокировал сохранение. Прогресс доступен до закрытия страницы.'}
}
const esc = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const norm=s=>s.toLowerCase().replaceAll('ё','е').trim();
const icons={
 quiz:'M4 5h16v14H4z M8 9h8 M8 13h3 M14 13h2',
 calc:'M6 3h12q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2 M8 7h8 M8 11h.2 M12 11h.2 M16 11h.2 M8 15h.2 M12 15h.2 M16 15v3 M8 18h.2 M12 18h.2',
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 bank:'M2 9h20L12 3 2 9 M5 12v6 M10 12v6 M14 12v6 M19 12v6 M2 21h20',
 mark:'M6 21V5q0-2 2-2h8q2 0 2 2v16l-6-4z',
 list:'M4 18V6a3 3 0 0 1 3-3h13v18H7a2.5 2.5 0 1 1 0-5h13 M9 3v13',
 reset:'M4 10a8.5 8.5 0 1 1 .5 6 M4 4v6h6',
 check:'m4 12 5 5L20 6',close:'M6 6l12 12M6 18 18 6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
 down:'m6 9 6 6 6-6',
 mix:'M3 6h2c6 0 7 12 13 12h3M3 18h2c2 0 3-1 4-2.5M15 7q1-1 3-1h3m-3-3 3 3-3 3m0 6 3 3-3 3',
 hash:'M10 3 6 21M18 3l-4 18M4 9h17M3 15h17',
 text:'M4 7V4h16v3 M12 4v16 M8 20h8',
 stats:'M4 19V9m8 10V4m8 15v-7',
 skip:'M6 5l10 7-10 7z M19 5v14',
 edit:'M4 16 17 3l4 4L8 20l-5 1z M14 6l4 4',
 eye:'M2 12Q12-4 22 12 12 28 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
};
const ico=(k,fill=false)=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[k]}" fill="${fill?'currentColor':'none'}"/></svg>`;
const heading=(t,extra='')=>`<div class="heading"><h1>${t}</h1>${extra}</div>`;
const guideBtn='<button class="glass guideBtn" data-guide>'+ico('list')+'Справочник</button>';
function theme(){
 root.dataset.theme=state.light?'light':'dark';
 $('#opacity').value=state.opacity??44;
 root.style.setProperty('--op',1-$('#opacity').value/100);
}
theme();
$('#theme').onclick=()=>{state.light=!state.light;theme();save()};
$('#opacity').oninput=e=>{state.opacity=e.target.value;theme();save()};
document.addEventListener('click',e=>{
 if(!e.target.closest('#settings')) $('#settings').open=false;
 if(e.target.closest('[data-guide]')) openGuide();
});
const search=(hint)=>`<label class="search">${ico('search')}<input type="search" aria-label="${hint}" placeholder="${hint}"></label>`;
const groups=['Внеоборотные активы','Производственные запасы','Затраты на производство','Готовая продукция и товары','Денежные средства','Расчёты','Капитал','Финансовые результаты'];
const group=n=>groups[[0,1,2,2,3,4,5,5,6,7][+n[0]]];
const guide=$('#guide');
function openGuide(){
 guide.innerHTML=`<div class="line"><h2 id="guidetitle">Справочник счетов</h2><button class="round" aria-label="Закрыть">${ico('close')}</button></div>${search('Номер или название счёта')}<section></section><a class="source" href="${source}" target="_blank" rel="noopener">План счетов Минфина № 94н</a>`;
 const input=guide.querySelector('input');
 input.oninput=()=>{
 let s='';
 for(const g of groups){
 const list=accounts.filter(([n,t])=>group(n)===g&&norm(n+' '+t).includes(norm(input.value)));
 if(list.length) s+='<h3>'+g+'</h3>'+list.map(([n,t])=>`<div class="ref"><b>${n}</b>${t}</div>`).join('')
 }
 guide.querySelector('section').innerHTML=s||'Счёт не найден';
 };
 input.oninput();guide.querySelector('button').onclick=()=>guide.close();guide.showModal();input.focus();
}
const main=$('main');
let page,taskId;
function route(){
 const [p,i]=location.hash.slice(1).split('/');
 page=['buh','dkb','tasks','fav'].includes(p)?p:'quiz';
 taskId=page==='tasks'&&tasks[i-1]?i-1:null;
 const nav=(id,k,t)=>`<a href="#${id}" ${id===page?'aria-current="page"':''}>${ico(k)}<span>${t}</span><span class="short">${({quiz:'Счета',dkb:'ДКБ',buh:'Бухучёт'})[id]||t}</span></a>`;
 $('nav').innerHTML=`<div><h2>Бухучёт</h2>${nav('quiz','quiz','План счетов')}${nav('buh','book','Вопросы')}${nav('tasks','calc','Задачи')}</div><div><h2>ДКБ</h2>${nav('dkb','bank','Вопросы ДКБ')}</div><div>${nav('fav','mark','Закладки')}</div>`;
 if(page==='quiz') quiz();
 else if(page==='tasks') taskId===null?taskList():exercise();
 else theoryPage();
 document.title=$('h1').textContent+' · ka4ok';
 window.scrollTo(0,0);
}
function shuffle(a){
 const b=[...a];
 for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}
 return b;
}
const modes=['Смешанный','По номеру','По названию'];
const codes=accounts.map(a=>a[0]);
// Keep progress on valid questions when the chart of accounts changes.
if(state.quiz){
 const {deck,i,mode}=state.quiz;
 const keep=q=>codes.includes(q.n);
 const kept=deck.filter(keep);
 if(!kept.length)start(mode);
 else if(kept.length!==deck.length||kept.some(q=>q.options.some(n=>!codes.includes(n)))){
  for(const q of kept){
   const replacements=shuffle(codes.filter(n=>!q.options.includes(n)));
   q.options=q.options.map(n=>codes.includes(n)?n:replacements.pop());
   if(!q.options.includes(q.selected))delete q.selected;
   if(q.answer&&!q.options.includes(q.answer))q.answer='skip';
  }
  state.quiz={mode,deck:kept,i:deck.slice(0,i).filter(keep).length};
  save();
 }
}
function start(mode=0,pool=codes){
 const deck=shuffle(pool).slice(0,10).map((n,i)=>{
 const byName=mode===2||mode===0&&i%2===1;
 const similar=shuffle(codes.filter(c=>c!==n&&group(c)===group(n))).slice(0,2);
 const rest=shuffle(codes.filter(c=>c!==n&&!similar.includes(c)));
 return {n,byName,options:shuffle([n,...similar,...rest.slice(0,3-similar.length)])}
 });
 state.quiz={deck,mode,i:0};save();
}
function quiz(){
 if(!state.quiz)start();
 const {deck,i,mode}=state.quiz, q=deck[i], len=deck.length;
 const answered=deck.filter(x=>x.answer), correct=answered.filter(x=>x.answer===x.n).length;
 const wrong=answered.filter(x=>x.answer!==x.n),percent=Math.round(100*correct/(answered.length||1));
 const selected=q?.selected, locked=!!q?.answer;
 const value=n=>q.byName?n:names[n];
 const progress=deck.map((x,j)=>`<i class="${x.answer?x.answer===x.n?'ok':'bad':j===i?'current':''}"></i>`).join('');
 main.innerHTML=heading('План счетов',guideBtn)+`<div class="training">
 <section class="glass test">
 ${q?`<div class="line"><strong>Вопрос ${i+1} <span>из ${len}</span></strong><button class="round" id="restart" title="Начать заново" aria-label="Начать заново">${ico('reset')}</button></div>
 <div class="progress">${progress}</div>
 <div class="challenge"><h2>${q.byName?'Какой номер у счёта?':'Как называется счёт?'}</h2>
 <div class="prompt ${q.byName?'long':''}">${q.byName?names[q.n]:q.n}</div></div>
 <div class="answers ${q.byName?'nums':''}">${q.options.map((n,j)=>`<button data-option="${n}" aria-pressed="${n===selected}" ${locked?'disabled':''} class="${locked?n===q.n?'ok':n===selected?'bad':'':n===selected?'chosen':''}"><kbd>${j+1}</kbd><span>${value(n)}</span>${locked&&(n===q.n||n===selected)?ico(n===q.n?'check':'close'):''}</button>`).join('')}</div>
 <div class="line foot">${locked?`<strong role="status" class="${q.answer===q.n?'green':'red'}">${q.answer===q.n?'Верно':q.answer==='skip'?'Пропущено':'Ошибка'}</strong><button id="next" class="primary">${i+1===len?'Итоги':'Дальше'}</button>`:`<button id="skip">Пропустить ${ico('skip')}</button><button id="verify" class="primary" ${selected?'':'disabled'}>Проверить</button>`}</div>`
 :`<div class="finish"><h2>Тест завершён</h2><p>Правильных ответов — ${correct} из ${len}.</p>
 ${wrong.length?'<h3>Стоит повторить</h3>'+wrong.map(x=>`<div class="ref"><b>${x.n}</b>${names[x.n]}</div>`).join('')+'<button class="primary" id="repeat">Повторить ошибки</button>':''}
 <button id="restart" class="${wrong.length?'secondary':'primary'}">Новый тест</button></div>`}
 </section>
 <aside>
 <section class="glass score"><h2>Результат</h2><div class="scorebody">
 <div class="ring" style="--pct:${percent}%"><b>${percent}%</b><span>точность</span></div>
 <div class="counts"><div>${ico('check')}Верно <b>${correct}</b></div><div>${ico('close')}Ошибки <b>${wrong.length}</b></div></div></div>
 </section>
 <section class="glass modes"><h2>Режим теста</h2>${modes.map((t,j)=>`<button data-mode="${j}" aria-pressed="${mode===j}">${ico(['mix','hash','text'][j])}${t}<i></i></button>`).join('')}</section>
 </aside></div>`;
 const reset=m=>{
 if(q&&(answered.length||selected)&&!confirm('Начать новый тест? Текущие ответы сбросятся.'))return;
 start(m);quiz();
 };
 $('#restart').onclick=()=>reset(mode);
 $$('[data-mode]').forEach(b=>b.onclick=()=>{if(+b.dataset.mode!==mode)reset(+b.dataset.mode)});
 if(!q){
 if($('#repeat'))$('#repeat').onclick=()=>{start(mode,wrong.map(x=>x.n));quiz()};return;
 }
 if(locked){$('#next').onclick=()=>{state.quiz.i++;save();quiz();$('.answers button')?.focus({preventScroll:true})};return}
 $$('[data-option]').forEach(b=>b.onclick=()=>{q.selected=b.dataset.option;save();quiz();$('[aria-pressed=true][data-option]').focus({preventScroll:true})});
 function answer(n){q.answer=n; save();quiz();$('#next').focus({preventScroll:true})}
 $('#verify').onclick=()=>answer(selected);
 $('#skip').onclick=()=>answer('skip');
}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')$('#settings').open=false;
 if(page!=='quiz'||guide.open||$('#settings').open||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return;
 if(/^[1-4]$/.test(e.key))$$('[data-option]')[+e.key-1]?.click();
 if(e.key==='Enter'&&(e.target===document.body||e.target.matches('[data-option]'))){e.preventDefault();($('#next')||$('#verify'))?.click()}
});
const questions=Object.entries(theory).flatMap(([subject,items])=>items.map((item,i)=>({...item,id:subject+i,subject,no:i+1})));
function toggle(arr,id){const i=arr.indexOf(id); if(i<0)arr.push(id);else arr.splice(i,1);save()}
function theoryPage(){
 const fav=page==='fav';
 const title=fav?'Закладки':page==='buh'?'Вопросы по бухучёту':'Деньги, кредит, банки';
 const sub=fav?'Сохранённые вопросы по двум предметам':page==='buh'?'58 вопросов из списка преподавателя и 2 дополнительные темы':'60 экзаменационных вопросов';
 main.innerHTML=heading(title)+`<p class="subtitle">${sub}</p>
 <div class="glass filters">${search('Поиск по вопросам и ответам')}<div class="switch"><button data-filter="all" aria-pressed="true">Все</button><button data-filter="left">Осталось</button><button data-filter="done">Выучено</button></div></div>
 <div class="glass list"></div>`;
 const input=$('.search input');let filter='all';
 function render(){
 const open=$$('.list details[open]').map(x=>x.dataset.id);
 const scope=questions.filter(q=>fav?state.fav.includes(q.id):q.subject===page);
 const n=scope.filter(q=>state.done.includes(q.id)).length;
 $$('[data-filter]').forEach((b,j)=>{
 b.setAttribute('aria-pressed',b.dataset.filter===filter);
 b.textContent=['Все '+scope.length,'Осталось '+(scope.length-n),'Выучено '+n][j]
 });
 const rows=scope.filter(q=>{
 const done=state.done.includes(q.id);
 const s=norm(input.value);
 return (filter==='all'||(filter==='done')===done)&&(String(q.no)===s||norm([q.title,...q.a].join(' ')).includes(s))
 });
 $('.list').innerHTML=rows.map(({title,id,subject,no,a,refs,extra})=>{
 const marked=state.fav.includes(id),done=state.done.includes(id);
 return `<article><details data-id="${id}" ${open.includes(id)?'open':''}>
 <summary><b class="${done?'learned':''}">${no}</b><span>${fav||extra||done?'<small>'+(fav?(subject==='buh'?'Бухучёт':'ДКБ')+' · ':'')+(extra?'Дополнительная тема':done?'Выучено':'Вопрос '+no)+'</small>':''}${esc(title)}</span>${ico('down')}</summary>
 <div class="answer">${a.map(t=>'<p>'+esc(t)+'</p>').join('')}
 <div class="refs">${refs.map(([t,url])=>`<a class="source" href="${esc(url)}" target="_blank" rel="noopener">${esc(t)}</a>`).join('')}</div>
 <button data-done="${id}" class="${done?'primary':'secondary'}">${ico('check')}${done?'Выучено':'Отметить как выученное'}</button>
 </div></details><button class="bookmark" data-fav="${id}" aria-pressed="${marked}" aria-label="${marked?'Удалить из закладок':'Добавить в закладки'}">${ico('mark',marked)}</button></article>`
 }).join('')||'<p class="empty">'+(fav&&!scope.length?'Нажми значок закладки рядом с вопросом, чтобы сохранить его здесь.':'Нет подходящих вопросов. Измени запрос или фильтр.')+'</p>';
 }
 input.oninput=render;
 $$('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render()});
 $('.list').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 const key=b.dataset.fav?'fav':'done',id=b.dataset[key];
 toggle(state[key],id);render();
 const next=$('[data-'+key+'="'+id+'"]');
 (next||input).focus({preventScroll:true});
 };
 render();
}
function cells(t){
 return t.blocks.flatMap(([section,cols,rows],j)=>rows.flatMap(([label,...values],i)=>values.map((value,k)=>({id:[j,i,k].join('-'),value,col:cols[k]}))))
}
function valid(value,c){
 const v=String(value??'').replace(/\s/g,'').replace(',','.');
 if(typeof c.value==='number')return /^\d+(\.\d+)?$/.test(v)&&Math.abs(+v-c.value)<0.00001;
 if(choices[c.col])return value===c.value;
 return /^\d{1,2}$/.test(v)&&v.padStart(2,'0')===c.value;
}
function taskList(){
 main.innerHTML=heading('Типовые задачи',guideBtn)+'<p class="subtitle">Бухгалтерский учёт · 8 заданий с проверкой и разбором</p><div class="glass list">'+tasks.map((t,i)=>{
 const draft=state.drafts[i]||{},all=cells(t);
 const ok=all.every(c=>valid(draft[c.id],c)),n=all.filter(c=>draft[c.id]).length;
 return `<a class="taskrow" href="#tasks/${i+1}"><b class="${ok?'learned':''}">${ok?ico('check'):i+1}</b><span>${t.title}<small>${t.blocks.map(b=>b[0].split(',')[0]).join(' · ')}</small></span><em>${ok?'Решено':n?n+' / '+all.length:'Начать'}</em></a>`
 }).join('')+'</div>';
}
function exercise(){
 const t=tasks[taskId],draft=state.drafts[taskId]??={},all=cells(t);
 function field(id,label,col){
 const value=esc(draft[id]||'');
 const attr=`data-field="${id}" aria-label="${esc(label+' · '+col)}"`;
 return choices[col]?`<select ${attr}><option value="">Выбери</option>${choices[col].map(x=>`<option ${value===x?'selected':''}>${x}</option>`).join('')}</select>`:
 `<input ${attr} type="text" inputmode="${['Дт','Кт'].includes(col)?'numeric':'decimal'}" maxlength="18" value="${value}" autocomplete="off">`;
 }
 function tables(show){
 return t.blocks.map(([title,columns,rows],j)=>`<section class="block"><h3>${title}</h3>
 ${j===1&&taskId===7?'<p>Укажи сторону сальдо и суммы без знака. В пустых оборотах поставь ноль.</p>':''}
 <div class="table cols${columns.length}"><div class="tr th"><span>Статья или операция</span>${columns.map(c=>'<span>'+c+'</span>').join('')}</div>
 ${rows.map(([label,...values],i)=>`<div class="tr"><div class="rowname"><span>${i+1}</span>${label}</div>${values.map((v,k)=>`<label><small>${columns[k]}</small>${show?'<b>'+(typeof v==='number'?rub(v):v)+'</b>':field([j,i,k].join('-'),label,columns[k])}</label>`).join('')}</div>`).join('')}</div></section>`).join('')
 }
 main.innerHTML=`<div class="line tasktop"><a href="#tasks" class="glass guideBtn">${ico('calc')}Все задачи</a>${guideBtn}</div>
 <section class="glass sheet"><small>Задача ${taskId+1} из 8</small><h1>${t.title}</h1>
 <p>${t.intro}</p>${t.initial?'<p>'+t.initial+'</p>':''}<p class="notice">${t.note}</p>
 ${tables(false)}
 <div class="line controls"><button id="submit" class="primary">Проверить</button><button class="secondary" id="reveal">${ico('eye')}Решение</button><button id="clear" class="round" title="Очистить ответы" aria-label="Очистить ответы">${ico('reset')}</button>
 <span id="feedback" role="status"></span></div>
 <section id="solution" hidden><h2>Разбор решения</h2>${t.explain.map(p=>'<p>'+p+'</p>').join('')}${tables(true)}
 <a href="${source}" target="_blank" rel="noopener" class="source">План счетов и инструкция Минфина № 94н</a></section>
 </section>`;
 const fields=$$('[data-field]');
 function count(){$('#feedback').textContent='Заполнено '+fields.filter(f=>f.value.trim()).length+' из '+fields.length}
 count();
 fields.forEach(f=>{
 const summary=f.matches('select')&&[0,1].includes(taskId)?document.createElement('div'):null;
 if(summary){
 summary.className='selection';
 summary.textContent=f.value;
 f.closest('.tr').append(summary);
 }
 f.oninput=()=>{
 if(summary)summary.textContent=f.value;
 draft[f.dataset.field]=f.value;save();f.removeAttribute('aria-invalid');count();
 };
 });
 $('#submit').onclick=()=>{
 let n=0,first;
 fields.forEach((f,i)=>{
 const ok=valid(f.value,all[i]);
 f.setAttribute('aria-invalid',!ok);
 if(ok)n++;else first??=f;
 });
 $('#feedback').textContent=first?'Верно '+n+' из '+fields.length+'. Проверь выделенные поля.':'Всё верно! '+n+' из '+n;
 if(first){first.focus({preventScroll:true});first.scrollIntoView({block:'center'})}
 };
 $('#clear').onclick=()=>{if(confirm('Очистить ответы в этой задаче?')){state.drafts[taskId]={};save();exercise();window.scrollTo(0,0)}};
 $('#reveal').onclick=()=>{
 const el=$('#solution');el.hidden=!el.hidden;
 $('#reveal').innerHTML=ico('eye')+(el.hidden?'Решение':'Скрыть');
 if(!el.hidden)el.scrollIntoView({block:'start'});
 };
}
window.addEventListener('hashchange',route);
route();
