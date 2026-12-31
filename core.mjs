// LifeMemo v3. Dates are absolute ISO instants on the wire and local calendar days on screen.
export const labels = { memo:'純粹紀錄',deadline:'截止期限',event:'行程事件' }
export const recurrence = { none:'不重複',daily:'每天',weekdays:'週一至週五',weekly:'每週' }
export const week = '日一二三四五六'
const pad = n => String(n).padStart(2,'0')
export function day(value) {
  const d = new Date(value)
  return [String(d.getFullYear()).padStart(4,'0'),pad(d.getMonth()+1),pad(d.getDate())].join('-')
}
export const dateAt = (key,t='00:00')=>new Date(key+'T'+t+':00')
export const iso = d=> d.toISOString().replace(/\.\d{3}Z$/,'Z')
export const clock = v => {const d=new Date(v); return pad(d.getHours())+':'+pad(d.getMinutes())}
export function plus(key,n) {
  const d=dateAt(key,'12:00')
  d.setDate(d.getDate()+n)
  return day(d)
}
export const wd = key => dateAt(key,'12:00').getDay()+1
export function occurs(r,key) {
  const first=day(r.date)
  if(key<first) return false
  switch(r.recurrence) {
    case 'none': return first===key
    case 'daily': return true
    case 'weekdays': return wd(key)>=2 && wd(key)<=6
    case 'weekly': return (r.weeklyDays || [wd(first)]).includes(wd(key))
  }
}
export function instances(r,key) {
  const moved=r.changes.filter(c=>c.movedTo && day(c.movedTo)===key)
  const c=r.changes.find(x=>day(x.original)===key)
  const list=moved.map(m=>({r,key,original:day(m.original),state:m.state,time:clock(m.movedTo),moved:true}))
  if(occurs(r,key)&&!c?.movedTo) list.push({r,key,original:key,state:c?.state || (r.isCompleted && day(r.date)===key?'done':'pending'),time:r.time?clock(r.time):''})
  return list
}
export function forDay(rows,key) {
  return rows.flatMap(r=>instances(r,key)).sort((a,b)=>a.time.localeCompare(b.time))
}
export function mark(item,state) {
  const {r,original}=item
  const changes=r.changes.filter(c=>day(c.original)!==original)
  const updated={...r.changes.find(c=>day(c.original)===original),original:iso(dateAt(original)),state}
  if(state!=='pending'||updated.movedTo) changes.push(updated)
  return {...r,isCompleted:original===day(r.date)?state==='done':r.isCompleted,changes}
}
export function postpone(item) {
  const out=mark(item,'pending'), stamp=Math.max(Date.now(),dateAt(item.key,item.time||'00:00').getTime())
  const moved=new Date(stamp+600000)
  moved.setSeconds(0,0)
  out.changes=out.changes.filter(c=>day(c.original)!==item.original)
  out.changes.push({original:iso(dateAt(item.original)),state:'pending',movedTo:iso(moved)})
  return out
}
const validISO=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)&&Number.isFinite(Date.parse(v))&&iso(new Date(v))===v
const selection=(a,b)=>Array.isArray(a)&&a.length===new Set(a).size&&a.every(v=>b.includes(v))
export function decode(data) {
  const source=JSON.parse(data)
  if(![2,3].includes(source?.schemaVersion)||!Array.isArray(source.records))throw Error('請選取 Mac 版匯出的 LifeMemo v2 或 v3 JSON。')
  const seen=new Set()
  return source.records.map((r,i)=>{
    const invalid=()=>{throw Error('第 '+(i+1)+' 筆資料格式不正確或重複。沒有匯入任何紀錄。')}
    if(!r||typeof r.id!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(r.id)||
        typeof r.title!=='string'||!r.title.trim()||typeof r.notes!=='string'||!validISO(r.date)||
        ![r.time,r.endTime].every(t=>t==null||validISO(t))||!Object.hasOwn(labels,r.type)||
        !Object.hasOwn(recurrence,r.recurrence)||typeof r.reminderEnabled!=='boolean'||typeof r.isCompleted!=='boolean'||
        !Array.isArray(r.changes)||r.weeklyDays!=null&&(!selection(r.weeklyDays,[1,2,3,4,5,6,7])||!r.weeklyDays.length||r.recurrence!=='weekly')||
        r.advanceMinutes!=null&&!selection(r.advanceMinutes,[1440,60,10]))invalid()
    r.id=r.id.toUpperCase()
    if(seen.has(r.id))invalid()
    seen.add(r.id)
    const days=new Set()
    for(const c of r.changes) {
      if(!c||!validISO(c.original)||!['pending','skipped','done'].includes(c.state)||
         c.movedTo!=null&&!validISO(c.movedTo)||days.has(day(c.original))||!occurs(r,day(c.original)))invalid()
      days.add(day(c.original))
    }
    return r
  })
}
export const encode=records=>JSON.stringify({schemaVersion:3,records},null,2)
function canonical(v) {
  if(Array.isArray(v))return v.map(canonical)
  if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]))
  return v
}
export function compare(local,incoming) {
  const known=new Map(local.map(r=>[r.id,JSON.stringify(canonical(r))]))
  const fresh=[], conflicts=[]
  for(const r of incoming) {
    if(!known.has(r.id))fresh.push(r)
    else if(known.get(r.id)!==JSON.stringify(canonical(r)))conflicts.push(r)
  }
  return {fresh,conflicts,same:incoming.length-fresh.length-conflicts.length}
}
export function parseInput(input,key,now=new Date()) {
  let title=input.trim(),type='memo',time='',rule='none',days,explicit=false
  const pop=re=>{const m=title.match(re);if(m)title=title.slice(m[0].length).trim();return m}
  const kind=pop(/^(紀錄|記錄|行程|截止|提醒我|提醒)[：:\s]*/)
  const date=pop(/^(今天|明天|後天|昨天|每天|平日|每週一至五|每週([一二三四五六日天、，,]+))/)
  if(date){
    explicit=true
    key=day(now)
    if(date[2]){
      days=[...new Set([...date[2]].map(v=>week.indexOf(v==='天'?'日':v)+1).filter(Boolean))]
      if(!days.length)throw Error('請輸入每週的星期。')
      rule='weekly'
    }else if(date[1]==='每天')rule='daily'
    else if(['平日','每週一至五'].includes(date[1]))rule='weekdays'
    else key=plus(key,({今天:0,明天:1,後天:2,昨天:-1})[date[1]])
  }
  const t=pop(/^(上午|下午|晚上|早上|凌晨)?\s*(\d{1,2})(?:[:：](\d\d)|點(半|\d{1,2})?分?)/)
  if(t){
    let h=Number(t[2]),m=Number(t[3]||(t[4]==='半'?30:t[4]||0))
    if(/下午|晚上/.test(t[1])&&h<12)h+=12
    if(/上午|凌晨/.test(t[1])&&h===12)h=0
    if(h>23||m>59)throw Error('請檢查時間。')
    time=pad(h)+':'+pad(m)
    if(!explicit&&key===day(now)&&dateAt(key,time)<=now)key=plus(key,1)
  }
  if(rule!=='none'){
    while((time&&dateAt(key,time)<=now)||(days&&!days.includes(wd(key)))||(rule==='weekdays'&&[1,7].includes(wd(key))))key=plus(key,1)
  }
  if(kind)type=kind[1]==='行程'?'event':kind[1].startsWith('記')||kind[1]==='紀錄'?'memo':'deadline'
  else if(rule!=='none')type='event'
  else if(time&&dateAt(key,time)>now)type='deadline'
  if(!title)throw Error('請補上要記錄的內容。')
  return {title,key,type,time,rule,days}
}
