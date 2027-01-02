import {day,iso,dateAt,clock,plus,wd,labels,recurrence,week,forDay,instances,postpone,mark,parseInput,compare,decode,encode} from './core.mjs'
import {parseCode,connect,synchronize} from './lan.mjs'
import {almanac} from './almanac.mjs'
const $=id=>document.getElementById(id), el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
const glyphs={
 today:'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2 M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 calendar:'M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3M3 10h18M8 3v4m8-4v4M8 14h1m3 0h1m3 0h1m-9 3h1m3 0h1',
 all:'M9 5h12M9 12h12M9 19h12 M3 5h1m-1 7h1m-1 7h1',add:'M12 4v16M4 12h16',
 sync:'M4 10a8 8 0 0 1 14-4l2 2M20 3v5h-5M20 14a8 8 0 0 1-14 4l-2-2m0 5v-5h5',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',next:'M9 5l7 7-7 7',back:'M15 5l-7 7 7 7',
 pending:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',done:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',skipped:'M5 5l10 7-10 7Z M19 5v14',
 memo:'M5 4h14v11l-5 5H5zM14 20v-5h5M8 8h7m-7 4h4',edit:'M16 4l4 4-12 12-5 1 1-5zM13 7l4 4',
 bell:'M4 17h16l-2-3V9a6 6 0 1 0-12 0v5zM10 20q2 2 4 0',device:'M8 2h8q3 0 3 3v14q0 3-3 3H8q-3 0-3-3V5q0-3 3-3M11 19h2'
}
function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path')
  for(const [key,val] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':'1.8','aria-hidden':'true'}))svg.setAttribute(key,val)
  path.setAttribute('d',glyphs[name]);svg.append(path);return svg
}
function btn(text,action,cls='',symbol){
  const b=el('button',cls,text);b.type='button';b.onclick=action
  if(symbol)b.prepend(icon(symbol))
  return b
}
function ico(name,action,title,cls){
  const b=btn('',action,cls,name);b.setAttribute('aria-label',title);return b
}
let timer
function toast(s){clearTimeout(timer);$('toast').textContent=s;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,3300)}
function show(title,message,buttons){
  const target=$('action-body')
  target.replaceChildren(el('h2','',title),el('p','',message))
  for(const [name,fn,cls] of buttons)target.append(btn(name,()=>{$('action').close();fn()},cls||'secondary'))
  target.append(btn('取消',()=>$('action').close(),'secondary'))
  $('action').showModal()
}
const keyStore='lifeMemo.v3:'+new URL('.',location.href).pathname, content=$('content'), today=()=>day(Date.now())
let link=null
let rows=[],dirty=new Set(),page='today',selected=today(),query='',filter='',savedText,blocked=false,ready=false
function warn(msg){$('warning').hidden=false;$('warning').textContent=msg}
function load(){
  try{
    savedText=localStorage.getItem(keyStore)
    rows=savedText?decode(savedText):[]
    if(savedText)link=JSON.parse(savedText).link??null
    if(savedText)dirty=new Set(JSON.parse(savedText).pendingIDs??rows.map(r=>r.id))
  }catch{blocked=true;warn('無法讀取手機資料，已停止寫入。請勿清除網站資料。')}
}
function save(next,confirmed=new Set(),target=undefined){
  if(blocked)return false
  try{
    if(localStorage.getItem(keyStore)!==savedText)throw Error('另一個視窗已修改資料，請重新整理。')
    // Store both sets in one write. Sharing a file does not imply Mac accepted it.
    const prev=new Map(rows.map(r=>[r.id,r]))
    const pending=next.filter(r=>!confirmed.has(r.id)&&(dirty.has(r.id)||prev.get(r.id)!==r)).map(r=>r.id)
    const localEdit=target===undefined
    const nextLink=localEdit?(link?{...link,changed:true}:null):target
    const value=JSON.stringify({schemaVersion:3,records:next,pendingIDs:pending,link:nextLink})
    decode(value)
    localStorage.setItem(keyStore,value)
    savedText=value;rows=next;dirty=new Set(pending);link=nextLink
    if(link&&localEdit){waiting=[];choices={};statusText('變更已儲存，等待同步。');schedule()}
    return true
  }catch(err){warn(err.name==='QuotaExceededError'?'手機網頁儲存空間不足，請先匯出備份。':err.message);return false}
}
function update(r){
  if(save(rows.map(v=>v.id===r.id?r:v)))render()
}
const formatDay=k=>dateAt(k).toLocaleDateString('zh-TW',{month:'long',day:'numeric',weekday:'long'})
const pages={today:'今天',calendar:'月曆',add:'新增',all:'全部',sync:'交換'}
function go(to){
  if(to==='add'){edit();return}
  if(to==='today'||(to==='calendar'&&page!=='today'))selected=today()
  page=to;query=filter='';render();window.scrollTo(0,0)
}
$('find').append(icon('search'))
$('find').onclick=()=>{go('all');$('query').focus()}
function render(){
  $('heading').textContent=page==='today'?(selected===today()?'今天':formatDay(selected).split('星')[0]):({calendar:'行事曆',all:'全部紀錄',sync:'與 Mac 交換'})[page]
  $('subtitle').textContent=page==='all'?rows.length+' 筆紀錄':page==='sync'?'本機儲存 · 私人連線':formatDay(selected)
  const nav=document.querySelector('nav')
  nav.replaceChildren()
  for(const [id,text] of Object.entries(pages)){
    const b=id==='add'?ico('add',()=>go(id),'新增紀錄','create'):btn(text,()=>go(id),'',id)
    if(id===page)b.setAttribute('aria-current','page')
    nav.append(b)
  }
  content.replaceChildren()
  if(page==='all'){library();return}
  if(page==='sync'){exchange();return}
  content.append(calendar(page==='calendar'))
  const quick=btn('快速記錄一件事…',()=>edit(),'quick','edit')
  quick.append(icon('add'))
  if(page==='today')content.append(quick)
  const list=forDay(rows,selected),tools=el('div','tools')
  const h=el('h2','',page==='today'?'時間軸':formatDay(selected))
  h.append(el('small','',list.length+' 筆'))
  tools.append(h)
  if(selected!==today())tools.append(btn('回今天',()=>{selected=today();render()}))
  else if(list.length)tools.append(el('span','meta',list.filter(x=>x.r.type!=='memo'&&x.state==='pending').length+' 件待辦'))
  content.append(tools)
  if(!list.length)empty(content)
  for(const it of list)content.append(card(it))
}
function annotateDay(key){
  // Treat the visible date as a civil day, including in time zones with daylight saving.
  const [y,m,d]=key.split('-').map(Number),year=almanac.years[y]
  const weekend=[1,7].includes(wd(key))
  if(!year||!almanac.years[y-1])return {caption:'',kind:'',detail:'',dayOff:weekend}
  const index=Date.UTC(y,m-1,d)/86400000
  const lunarYear=index<year.start?almanac.years[y-1]:year
  let offset=index-lunarYear.start,slot=1
  for(const length of lunarYear.lengths){
    if(offset<length)break
    offset-=length
    slot++
  }
  const leap=lunarYear.leap
  const intercalary=leap>0&&slot===leap+1
  const number=leap>0&&slot>leap?slot-1:slot
  const lunarDay=almanac.days[offset]
  const name='農曆'+(intercalary?'閏':'')+almanac.names[number-1]+'月'+lunarDay
  const start=(m-1)*2
  const term=almanac.terms[[start,start+1].find(i=>year.terms[i]===d)]
  const holidays=[
    term==='清明節'&&term,
    index+1===year.start&&'除夕',
    !intercalary&&almanac.lunar[number*100+offset+1],
    almanac.fixed[m*100+d],
    m===5&&d>=8&&d<=14&&wd(key)===1&&'母親節'
  ].filter(Boolean)
  const office=almanac.office,rule=office.days[y*10000+m*100+d]
  const makeup=rule==='補班',afterSchedule=y>office.last
  const littleEve=index+2===year.start
  const spring=!intercalary&&number===1&&offset<3
  const futureHoliday=afterSchedule&&(
    [101,228,404,501,928,1010,1025,1225].includes(m*100+d)
    ||term==='清明節'||littleEve||index+1===year.start||spring
    ||(!intercalary&&[505,815].includes(number*100+offset+1)))
  const dayOff=!makeup&&(weekend||!!rule||futureHoliday)
  if(littleEve&&(rule||afterSchedule))holidays.push('小年夜')
  const festival=holidays[0]
  if(term&&term!=='清明節')holidays.push(term)
  if(rule&&rule!=='國定假日'){
    if(!holidays.includes(rule))holidays.push(rule)
  }else if(afterSchedule&&spring&&offset>0)holidays.push('春節')
  const detail=[name,...holidays].join(' · ')
  const adjustment=rule?.endsWith('補假')?'補假':({'補班':'補班','調整放假':'調休','放假':'放假'})[rule]
  const kind=makeup?'makeup':adjustment||festival?'festival':offset===0?'newmoon':term?'term':''
  const caption=adjustment||almanac.short[festival]||festival||(offset===0?'初一':term||lunarDay)
  return {caption,kind,detail,dayOff}
}
function calendar(month){
  const container=el('section','calendar'+(month?' month':''))
  const grid=el('div','grid')
  const first=month?selected.slice(0,7)+'-01':selected
  const base=plus(first,1-wd(first))
  const shift=n=>{
    if(month){let d=dateAt(first);d.setMonth(d.getMonth()+n);selected=day(d)}
    else selected=plus(selected,7*n)
    render()
  }
  if(month){
    const head=el('div','monthnav')
    head.append(el('strong','',dateAt(selected).toLocaleDateString('zh-TW',{month:'long',year:'numeric'})),ico('back',()=>shift(-1),'上個月'),ico('next',()=>shift(1),'下個月'))
    container.append(head)
    for(const c of week)grid.append(el('span','dow',c))
  }
  for(let i=0;i<(month?42:7);i++){
    const k=plus(base,i),out=month&&k.slice(0,7)!==first.slice(0,7)
    const b=btn('',()=>{selected=k;render()},'day'+(selected===k?' on':'')+(out?' out':'')+(k===today()?' today':''))
    const note=annotateDay(k)
    b.classList.toggle('day-off',note.dayOff)
    b.classList.toggle('work-saturday',note.kind==='makeup')
    b.dataset.date=k
    b.setAttribute('aria-label',[formatDay(k),note.detail].filter(Boolean).join('，'));b.setAttribute('aria-pressed',selected===k?'true':'false')
    if(!month)b.append(el('span','',week[i]))
    const dots=el('div','dots')
    for(const type of new Set(forDay(rows,k).map(it=>it.r.type)))dots.append(el('i',type))
    b.append(el('b','',Number(k.slice(-2))),el('small','lunar '+note.kind,note.caption),dots)
    grid.append(b)
  }
  container.append(grid)
  const detail=annotateDay(selected).detail
  if(detail)container.append(el('div','lunar-detail',detail))
  let touch
  grid.ontouchstart=e=>touch=e.touches[0]
  grid.ontouchend=e=>{if(!touch)return;const t=e.changedTouches[0],delta=t.clientX-touch.clientX;if(Math.abs(delta)>60&&Math.abs(t.clientY-touch.clientY)<40)shift(delta<0?1:-1);touch=null}
  return container
}
function empty(parent,search=false){
  const box=el('div','empty')
  box.append(icon(search?'search':'memo'),el('h3','',search?'找不到相符紀錄':'還沒有紀錄'),el('p','',search?'試試其他關鍵字。':'記下一個想法，或安排下一件事。'))
  if(!search)box.append(btn('新增紀錄',()=>edit(),'secondary'))
  parent.append(box)
}
function card(it,libraryMode=false){
  const {r,time,state}=it,n=el('article','item '+r.type+' '+state)
  const left=el('time','',time||'全天')
  if(r.endTime&&time){
    const t=clock(r.endTime)
    const finish=it.moved&&r.time?clock(dateAt(it.key,time).getTime()+dateAt(it.key,t).getTime()-dateAt(it.key,clock(r.time)).getTime()):t
    left.append(el('small','',finish))
  }
  const summary=btn('',()=>actions(it),'summary')
  summary.append(el('strong','',r.title))
  if(r.notes)summary.append(el('p','',r.notes))
  const meta=el('div','meta')
  meta.append(el('span','tag',labels[r.type]))
  if(libraryMode)meta.append(el('span','',it.key))
  if(r.recurrence!=='none')meta.append(el('span','',recurrence[r.recurrence]+(r.weeklyDays?.map(v=>week[v-1]).join('')||'')))
  if(it.moved)meta.append(el('span','','已延後'))
  if(state==='skipped')meta.append(el('span','','已跳過'))
  if(state==='pending'&&r.type==='deadline'&&(time?dateAt(it.key,time):dateAt(plus(it.key,1)))<new Date())meta.append(el('span','late','已逾期'))
  if(r.reminderEnabled&&state==='pending')meta.append(icon('bell'))
  summary.append(meta)
  n.append(left,summary,r.type==='memo'?ico('next',()=>edit(r),'編輯 '+r.title,'complete'):ico(state,()=>update(mark(it,state==='pending'?'done':'pending')),(state==='pending'?'完成 ':'恢復 ')+r.title,'complete'))
  return n
}
function actions(it){
  const {r}=it
  const choices=[[r.recurrence==='none'?'編輯紀錄':'編輯整個系列',()=>edit(r),'primary']]
  if(r.type!=='memo'&&it.state==='pending')choices.push(['延後 10 分鐘',()=>update(postpone(it))],['跳過本次',()=>update(mark(it,'skipped'))])
  if(it.moved)choices.push(['恢復原定時間',()=>update({...r,changes:r.changes.map(c=>day(c.original)===it.original?{original:c.original,state:c.state}:c)})])
  show(r.title,[it.key,it.time,r.notes].filter(Boolean).join('\n'),choices)
}
function library(){
  const panel=el('section','panel'),search=el('input'),types=el('div','segmented'),area=el('div')
  search.type='search';search.id='query';search.placeholder='搜尋標題或備註';search.value=query
  panel.append(search,types);content.append(panel,area)
  function draw(){
    area.replaceChildren();types.replaceChildren()
    for(const [id,name] of Object.entries({'':'全部',memo:'紀錄',deadline:'期限',event:'行程'}))types.append(btn(name,()=>{filter=id;draw()},id===filter?'active':''))
    let count=0
    for(const r of rows.filter(r=>(!filter||r.type===filter)&&(r.title+'\n'+r.notes).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>b.date.localeCompare(a.date))){
      let k=day(r.date)
      if(r.recurrence==='none'&&r.changes[0]?.movedTo)k=day(r.changes[0].movedTo)
      else if(r.recurrence!=='none'&&k<today())k=today()
      let item
      for(let i=0;i<=7&&!item;i++)item=instances(r,plus(k,i))[0]
      if(!item&&r.changes.some(c=>c.movedTo))item=instances(r,day(r.changes.find(c=>c.movedTo).movedTo))[0]
      if(item){area.append(card(item,true));count++}
    }
    if(!count)empty(area,!!query||!!filter)
  }
  search.oninput=()=>{query=search.value;draw()}
  draw()
}
let current,type,days,leads
const form=$('editor')
for(const [value,text] of Object.entries(recurrence))$('repeat').add(new Option(text,value))
function edit(r){
  current=r;form.reset()
  $('editor').querySelector('h2').textContent=r?'編輯紀錄':'新增紀錄'
  $('error').textContent=$('hint').textContent=''
  $('title').value=r?.title||'';$('notes').value=r?.notes||''
  $('date').value=r?day(r.date):(page==='calendar'||page==='today'?selected:today())
  $('time').value=r?.time?clock(r.time):''
  $('end').value=r?.endTime?clock(r.endTime):''
  $('repeat').value=r?.recurrence||'none'
  $('alert').checked=r?.reminderEnabled||false
  $('delete').hidden=!r;$('delete').textContent=r?.recurrence==='none'?'只從手機刪除':'只從手機刪除整個系列'
  $('parse').hidden=!!r
  type=r?.type||'memo';days=r?.weeklyDays?.slice()||[];leads=r?.advanceMinutes?.slice()||[]
  paint();$('sheet').showModal()
  if(!r)$('title').focus()
}
function toggleOption(id,values,choices){
  const set=$(id)
  set.replaceChildren()
  for(const [v,text] of choices){
    const checked=values.includes(v),b=btn(text,()=>{
      if(checked)values.splice(values.indexOf(v),1)
      else values.push(v)
      paint()
    },checked?'active':'')
    b.setAttribute('aria-pressed',String(checked));set.append(b)
  }
}
function paint(){
  $('kinds').replaceChildren()
  for(const [id,name] of Object.entries(labels)){
    const b=btn(name,()=>{type=id;paint()},type===id?'active':'')
    b.setAttribute('aria-pressed',String(type===id));$('kinds').append(b)
  }
  $('ends').hidden=type!=='event';$('schedule').hidden=type==='memo'
  $('weekdays').hidden=$('repeat').value!=='weekly'
  $('leads').hidden=!$('alert').checked
  toggleOption('weekdays',days,[2,3,4,5,6,7,1].map(v=>[v,week[v-1]]))
  toggleOption('leads',leads,[[1440,'前一天'],[60,'前 1 小時'],[10,'前 10 分鐘']])
}
$('cancel').onclick=()=>$('sheet').close()
$('repeat').onchange=paint;$('alert').onchange=paint
$('parse').onclick=()=>{
  try{
    const result=parseInput($('title').value,$('date').value)
    type=result.type;days=result.days||[];$('repeat').value=result.rule
    $('date').value=result.key;$('time').value=result.time;$('title').value=result.title
    $('end').value='';$('alert').checked=type!=='memo'&&!!result.time
    $('hint').textContent='請確認辨識結果，儲存後會加入指定日期。'
    $('error').textContent='';paint()
  }catch(e){$('error').textContent=e.message}
}
form.onsubmit=e=>{
  e.preventDefault()
  const key=$('date').value,t=$('time').value,end=type==='event'?$('end').value:''
  const title=$('title').value.trim(),rule=type==='memo'?'none':$('repeat').value
  const alert=type!=='memo'&&$('alert').checked
  const fail=msg=>{$('error').textContent=msg;$('error').scrollIntoView({block:'nearest'})}
  if(!title||!key)return fail('需要內容與日期。')
  if(alert&&!t)return fail('設定提醒需要填寫時間。')
  if(end&&(!t||end<=t))return fail('結束時間必須晚於開始時間。')
  const weeklyDays=rule==='weekly'&&days.length?days:undefined
  if(weeklyDays&&!days.includes(wd(key))&&!current) {
    const first=[1,2,3,4,5,6].map(n=>plus(key,n)).find(k=>days.includes(wd(k)))
    $('date').value=first
    return fail('已將開始日期調整到第一個符合的星期，請確認後再儲存。')
  }
  const reset=current&&(key!==day(current.date)||rule!==current.recurrence||type==='memo'||JSON.stringify(weeklyDays)!==JSON.stringify(current.weeklyDays))
  const r={...current,id:current?.id||crypto.randomUUID().toUpperCase(),title,notes:$('notes').value,date:iso(dateAt(key)),
    time:t?iso(dateAt(key,t)):undefined,endTime:end?iso(dateAt(key,end)):undefined,type,recurrence:rule,
    isCompleted:reset?false:current?.isCompleted||false,changes:reset?[]:current?.changes||[],reminderEnabled:alert,
    advanceMinutes:alert&&leads.length?leads:undefined,weeklyDays}
  const apply=()=>{
    if(!save(current?rows.map(v=>v.id===r.id?r:v):[...rows,r]))return fail('儲存失敗，請檢查手機空間或重新開啟。')
    $('sheet').close()
    if(page!=='all'){
      page='today';selected=key
      for(let i=0;i<=7&&!instances(r,selected).length;i++)selected=plus(selected,1)
    }
    render();toast('已儲存在手機')
  }
  if(reset&&current.changes.length)show('重設既有狀態？','日期或重複規則變更會清除過去各次的完成、延後和跳過狀態。',[['重設並儲存',apply,'danger']])
  else apply()
}
$('delete').onclick=()=>show('從手機移除？',current.title+(link?'\n已同步的紀錄會在「交換」再次確認是否從 Mac 刪除。':'\n不會刪除 Mac 上的紀錄。'),[[current.recurrence==='none'?'確認刪除':'刪除整個系列',()=>{
  if(save(rows.filter(r=>r.id!==current.id))){$('sheet').close();render();toast('已從手機移除')}
},'danger']])
async function send(items,share=true){
  try{
    const data=encode(items),file=new File([data],'LifeMemo-changes-'+today()+'.json',{type:'application/json'})
    if(file.size>25000000)throw Error('資料超過 Mac 可讀取的 25 MB 上限。')
    if(share&&navigator.canShare?.({files:[file]}))await navigator.share({files:[file]})
    else download(file)
  }catch(e){if(e.name!=='AbortError')toast('分享失敗，請改用下載變更檔。')}
}
function download(file){
  const url=URL.createObjectURL(file),link=document.createElement('a')
  link.href=url;link.download=file.name;document.body.append(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
$('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  try{
    if(file.size>25000000)throw Error('請選擇 25 MB 以內的 JSON 備份。')
    const incoming=decode(await file.text())
    const {fresh,conflicts,same}=compare(rows,incoming)
    const choices=[]
    const merge=overwrite=>{
      const updates=new Map(conflicts.map(r=>[r.id,r]))
      const next=rows.map(r=>overwrite&&updates.has(r.id)?updates.get(r.id):r).concat(fresh)
      const confirmed=new Set(incoming.filter(r=>overwrite||!updates.has(r.id)).map(r=>r.id))
      if(save(next,confirmed)){go('all');toast('合併完成，共 '+next.length+' 筆')}
    }
    if(fresh.length)choices.push(['只加入新紀錄',()=>merge(false),'primary'])
    else if(same&&incoming.some(r=>dirty.has(r.id)&&!conflicts.includes(r)))choices.push(['確認相同的紀錄已同步',()=>merge(false),'primary'])
    if(conflicts.length)choices.push(['加入新紀錄並採用檔案中的版本',()=>show('覆蓋手機上的 '+conflicts.length+' 筆？','只會取代相同 ID 的項目。請先確認手機已備份。',[['確認覆蓋',()=>merge(true),'danger']]),'secondary'])
    show('檢查匯入內容','新增 '+fresh.length+' 筆　相同 '+same+' 筆　衝突 '+conflicts.length+' 筆'+(conflicts.length?'\n\n有不同版本的紀錄\n'+conflicts.slice(0,5).map(r=>'・'+r.title).join('\n'):'')+'\n\n不會刪除既有紀錄。',choices)
  }catch(error){show('未匯入資料',error instanceof SyntaxError?'無法讀取 JSON，請重新匯出。':error.message,[])}
}
let choices={},waiting=[],busy=false,runTimer,summaryText=''
function statusText(text){
  summaryText=text
  if($('syncStatus'))$('syncStatus').textContent=text
  if(link)$('mode').textContent=waiting.length?'待確認 '+waiting.length:link.paused?'同步暫停':busy?'同步中':link.changed?'待同步':summaryText.startsWith('無法')||summaryText.startsWith('配對已')?'連線中斷':'已配對'
  else $('mode').textContent=''
}
function schedule(delay=900){
  clearTimeout(runTimer)
  if(link&&!link.paused)runTimer=setTimeout(()=>syncNow(),delay)
}
async function syncNow(manual=false){
  if(!link||link.paused||busy||blocked||document.hidden||$('sheet').open||$('action').open)return
  if(waiting.length&&!manual)return
  const original=savedText
  const current=()=>original===savedText&&localStorage.getItem(keyStore)===original&&!$('sheet').open&&!$('action').open
  busy=true;statusText('正在與 Mac 比對…')
  try{
    const result=await synchronize(link,rows,choices,current)
    if(!result||!current()){
      if(link&&!link.paused){statusText('本機有變更，稍後再比對。');schedule()}
      return
    }
    if(result.conflicts?.length){
      waiting=result.conflicts
      statusText('有 '+waiting.length+' 筆變更或刪除需確認。')
      if(page==='sync')render()
      else toast('請至「交換」確認 '+waiting.length+' 筆變更')
      return
    }
    waiting=[];choices={}
    if(!result.unchanged){
      if(!save(result.rows,new Set(result.rows.map(r=>r.id)),result.link))throw Error('手機寫入失敗。請先備份，檢查儲存空間後再試。')
      render()
    }
    statusText('已與 Mac 同步 · '+new Date().toLocaleTimeString('zh-TW'))
  }catch(e){if(link&&!link.paused)statusText(e.message)}
  finally{busy=false;statusText(summaryText)}
}
function version(r){
  if(!r)return '已刪除'
  return [r.title,day(r.date),r.time&&clock(r.time),r.endTime&&('至 '+clock(r.endTime)),labels[r.type],recurrence[r.recurrence]+(r.weeklyDays?.map(d=>week[d-1]).join('')||''),r.notes,
    r.isCompleted?'已完成':'',r.changes.length?'例外 '+r.changes.map(c=>day(c.original)+' '+({done:'完成',skipped:'跳過',pending:'待辦'}[c.state])+(c.movedTo?' 延後至 '+new Date(c.movedTo).toLocaleString('zh-TW'):'')).join('、'):'',
    r.reminderEnabled?'提醒 '+(r.advanceMinutes||[]).join('、'):'無提醒'].filter(Boolean).join(' · ')
}
function pairingPanel(){
  const box=el('section','panel')
  box.append(el('h2','','區域網路自動同步'))
  const info=el('p','',summaryText||(link?(link.paused?'已暫停':link.last?'上次同步 '+new Date(link.last).toLocaleString('zh-TW'):'等待連線'):'未配對 · 僅保存在本機'))
  info.id='syncStatus';info.setAttribute('role','status');box.append(info)
  if(!link){
    box.append(el('p','','請從 iPhone 主畫面開啟本程式配對。Mac「設定與備份 → iPhone 同步」啟用後，安裝並信任該 Mac 的專用憑證，再貼上一次性配對資料。'))
    const field=el('input')
    field.type='password';field.placeholder='貼上 Mac 配對資料';field.autocomplete='off';field.id='pairCode'
    field.setAttribute('aria-label','Mac 配對資料')
    const pair=btn('配對我的 Mac',()=>{
      try{
        const value=field.value.trim(),{host}=parseCode(value)
        show('連接 '+host+'？','確認是自己的 Mac。配對後會透過區網交換兩端所有紀錄，衝突與刪除需確認。請先備份。',[['確認配對並同步',async()=>{
          if(busy)return
          pair.disabled=true;busy=true;statusText('正在連線…')
          try{
            const target=await connect(value)
            if(!save(rows,new Set(),target))throw Error('配對無法保存。請在 Mac 解除配對後重試。')
            field.value='';summaryText='';render();schedule(10)
          }catch(e){statusText(e.message)}
          finally{busy=false;pair.disabled=false}
        },'primary']])
      }catch(e){statusText(e.message)}
    },'primary')
    box.append(field,pair)
  }else{
    box.append(el('p','',link.host+' · 同一網路且 App 在前景時自動同步。'))
    if(waiting.length&&!link.paused){
      const {p,m,key}=waiting[0]
      const choose=where=>{choices[key]=where;waiting=waiting.slice(1);summaryText=waiting.length?'還有 '+waiting.length+' 筆需確認。':'';render();if(!waiting.length)schedule(10)}
      box.append(el('h3','','待確認 · '+(p||m).title),el('p','','手機　'+version(p)),el('p','','Mac　'+version(m)),
        btn(p?'採用手機版本':'同步刪除 Mac 這筆',()=>choose('phone'),p?'secondary':'danger'),
        btn(m?'採用 Mac 版本':'同步刪除手機這筆',()=>choose('mac'),m?'secondary':'danger'))
    }
    if(!link.paused)box.append(btn('立即同步',()=>syncNow(true),'primary'))
    box.append(btn(link.paused?'繼續自動同步':'暫停自動同步',()=>{
      if(save(rows,new Set(),{...link,paused:!link.paused})){
        summaryText='';render();statusText(link.paused?'已暫停':'準備同步');schedule(10)
      }
    },'secondary'))
    box.append(btn('移除手機配對',()=>show('停止同步？','本機紀錄會保留。請同時在 Mac 解除配對，讓舊配對資料停止使用。若不再同步，請在 iPhone 移除憑證。',[['從手機移除配對資料',()=>{
      if(save(rows,new Set(),null)){
        summaryText='';waiting=[];choices={};statusText('');render()
      }
    },'danger']]),'secondary'))
  }
  return box
}

function exchange(){
  const first=el('section','panel'),status=el('div','status','本機共 '+rows.length+' 筆')
  status.prepend(icon('device'))
  first.append(status,el('p','',ready?'離線介面已就緒。資料保存在網頁 App，配對後也會同步到 Mac。請定期另存 JSON。':'資料存在目前瀏覽器，尚未確認離線快取。請定期另存 JSON。'))
  const second=el('section','panel')
  second.append(el('h2','','手機 → Mac'),el('p','','透過 AirDrop 傳送，或自行存到「檔案」。在 Mac 版選「匯出與匯入 → 匯入 JSON 備份」。'))
  const pending=rows.filter(r=>dirty.has(r.id))
  const share=btn('只傳手機變更（'+pending.length+' 筆）',()=>show('確認要傳送的紀錄',pending.slice(0,10).map(r=>'・'+r.title).join('\n')+(pending.length>10?'\n…共 '+pending.length+' 筆':'')+'\n\nMac 合併時將覆蓋同 ID 的整筆紀錄。若兩邊都改過，請先比對。',[['分享變更檔',()=>send(pending),'primary'],['下載變更檔',()=>send(pending,false)]]),'primary')
  const exportButton=btn('下載 JSON',()=>download(new File([encode(rows)],'LifeMemo-'+today()+'.json',{type:'application/json'})),'secondary')
  share.disabled=!pending.length
  exportButton.disabled=!rows.length
  second.append(share,el('p','','傳送後，請從 Mac 匯出最新備份並在手機匯入，確認相同的紀錄後才會清空待傳清單。'))
  const third=el('section','panel')
  third.append(el('h2','','Mac → 手機'),el('p','','先在 Mac 版匯出 JSON 備份，將檔案傳到手機。匯入前可以查看新增和衝突筆數。'),btn('選取 JSON 備份',()=>$('file').click(),'secondary'))
  const help=el('section','panel')
  help.append(el('h3','','交換之前'),el('p','','下方檔案可供手動合併與備份。JSON 包含完整原文，請只交給自己的裝置。兩端先各備份一次，避免互相覆蓋。檔案不會傳遞刪除。'),el('p','','手機版不會自行發出提醒。同步或匯入 Mac 後，由 Mac 排程。'))
  const full=el('section','panel')
  full.append(el('h2','','手機完整備份'),el('p','','包含全部 '+rows.length+' 筆紀錄。若只要更新 Mac，請用上方的「只傳手機變更」。'),exportButton)
  content.append(pairingPanel(),first,second,third,full,help)
}
let lastToday=today()
function refreshDay(){
  if(lastToday===today())return
  if(page==='today'&&selected===lastToday)selected=today()
  lastToday=today();render()
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDay()})
window.addEventListener('storage',e=>{if(e.key===keyStore||e.key===null)warn('其他視窗已更新紀錄。請重新整理後繼續使用。')})
setInterval(refreshDay,60000)
load();render()
statusText(link?.paused?'已暫停':'')
schedule(100)
setInterval(()=>syncNow(),20000)
window.addEventListener('online',()=>schedule(100))
document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(100)})
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{
    ready=true;if(page==='sync'&&!$('pairCode')?.value)render()
  }).catch(()=>warn('本次無法快取離線介面。請檢查安全連線後重試。'))
}
