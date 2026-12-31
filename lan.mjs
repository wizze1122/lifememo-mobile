import {decode,encode} from './core.mjs'
const hex=data=>Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('')
const validHost=host=>typeof host==='string'&&/^[a-z0-9][a-z0-9-]{0,62}\.local$/.test(host)
const validToken=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const bytes=text=>new TextEncoder().encode(text)
export function parseCode(value){
  const [host,token,...extra]=value.trim().split('|')
  if(extra.length||!validHost(host)||!validToken(token))throw Error('請貼上 Mac 剛複製的完整配對資料。')
  return {host,token}
}
export async function connect(value){
  const {host,token}=parseCode(value)
  const device=hex(crypto.getRandomValues(new Uint8Array(32)))
  await request({host,token},'pair',{device})
  return {host,token:device,base:{},revision:'',changed:true,last:0}
}
async function request(link,route,payload){
  if(!validHost(link.host)||!validToken(link.token))throw Error('配對資料無效，請重新配對。')
  const body=JSON.stringify(payload)
  if(bytes(body).length>5000000)throw Error('同步內容超過 5 MB，請改用檔案交換。')
  let response
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),14000)
  try{
    response=await fetch('https://'+link.host+':49327/'+route,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+link.token},
      body,signal:controller.signal,mode:'cors',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'
    })
    if(response.status===204)return null
    if(response.ok)return await response.json()
  }catch{throw Error('無法連上 Mac。請確認同一 Wi-Fi、Mac 已開啟同步、憑證已信任並允許區域網路。紀錄仍留在本機。')}
  finally{clearTimeout(timeout)}
  if(response.status===403)throw Error('配對已失效。請在 Mac 重新產生配對資料。')
  if(response.status===409)throw Error('Mac 同時有新變更，稍後會自動重新比對。')
  if(response.status===413)throw Error('資料超過 5 MB，請改用檔案交換。')
  throw Error('Mac 未完成同步。請確認兩端日期、時區與備份狀態。')
}
function stable(value){
  if(Array.isArray(value))return value.map(stable)
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])]))
  return value
}
async function fingerprints(rows){
  const pairs=await Promise.all(rows.map(async r=>[r.id,hex(await crypto.subtle.digest('SHA-256',bytes(JSON.stringify(stable(r))))) ]))
  return Object.fromEntries(pairs)
}
// Only matching versions advance the baseline. Deletions always need confirmation.
export async function reconcile(phone,mac,base,choices={}){
  const a=await fingerprints(phone),b=await fingerprints(mac)
  const local=new Map(phone.map(r=>[r.id,r])),remote=new Map(mac.map(r=>[r.id,r]))
  const next=[],conflicts=[],removed=[],hashes={}
  let push=false
  for(const id of new Set([...local.keys(),...remote.keys()])){
    const p=local.get(id),m=remote.get(id)
    const key=[id,a[id],b[id]].join('|')
    let take
    if(a[id]===b[id])take='mac'
    else if(base[id]&&(!p||!m))take=choices[key]
    else if(a[id]===base[id])take='mac'
    else if(b[id]===base[id])take='phone'
    else take=choices[key]
    if(!take){conflicts.push({key,p,m});continue}
    const row=take==='phone'?p:m
    if(row){next.push(row);hashes[id]=take==='phone'?a[id]:b[id]}
    else if(m)removed.push(id)
    if(take==='phone')push=true
  }
  return {next,hashes,push,conflicts,removed}
}
export async function synchronize(link,rows,choices,current){
  const data=await request(link,'pull',{revision:link.changed?'':link.revision})
  if(!data)return {unchanged:true}
  if(!validToken(data.revision))throw Error('無法辨識 Mac 版本。')
  const mac=decode(JSON.stringify(data.backup))
  const result=await reconcile(rows,mac,link.base,choices)
  if(result.conflicts.length)return result
  if(!current())return null
  let revision=data.revision
  if(result.push){
    const ack=await request(link,'push',{revision,backup:JSON.parse(encode(result.next)),removed:result.removed})
    if(!validToken(ack?.revision))throw Error('Mac 未確認寫入，稍後會重試。')
    revision=ack.revision
  }
  return {rows:result.next,link:{...link,base:result.hashes,revision,changed:false,last:Date.now()}}
}
