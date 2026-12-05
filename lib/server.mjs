import 'server-only';
import {createClient} from '@supabase/supabase-js';
import webpush from 'web-push';
import {randomUUID} from 'node:crypto';
import {THEMES,KINDS,MOODS,uuid,other,randomToken,pairCode,digest,hashPass,checkPass,visibleEvent,sealed,projectEvent,externalUrl,allowedPushEndpoint,imageMime} from './domain.mjs';
const PREFIX='couple_v2_';
const BUCKET='couple-v2-media';
const TTL=30*24*60*60;
const prod=process.env.NODE_ENV==='production';
const COOKIE=prod?'__Host-couple-v2':'couple-v2';
const CACHE={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
class Fault extends Error {constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new Fault(status,message);};
const result=async q=>{const {data,error}=await q;if(error){console.error('Couple v2 database operation failed',error.code||'db');fail(503,'The service is temporarily unavailable. Check the deployment configuration.');}return data;};
const table=(db,t)=>db.from(PREFIX+t);
const rpc=(db,name,args)=>result(db.rpc(PREFIX+name,args));
const now=()=>new Date().toISOString();
const text=(v,max=500)=>typeof v==='string'?v.trim().slice(0,max):'';
const asId=v=>{if(!uuid(v))fail(400,'Invalid item.');return v;};
const parseDate=v=>{if(!v)return null;if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))fail(400,'Choose a valid date.');return new Date(v).toISOString();};
function config(){
 const {SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:key,SESSION_SECRET:secret}=process.env;
 if(!url||!key||!secret||secret.length<32) fail(503,'Server configuration is incomplete.');
 return {db:createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}),secret};
}
function json(data,status=200,cookie){const h={...CACHE,'Content-Type':'application/json; charset=utf-8'};if(cookie)h['Set-Cookie']=cookie;return new Response(JSON.stringify(data),{status,headers:h});}
function cookieValue(token,maxAge=TTL){return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${prod?'; Secure':''}`;}
function readCookie(req){const c=req.headers.get('cookie')||'';return c.split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';}
function originCheck(req){
 const incoming=req.headers.get('origin');
 let target;
 try{target=process.env.APP_ORIGIN?new URL(process.env.APP_ORIGIN).origin:new URL(req.url).origin;}catch{fail(503,'Server origin configuration is invalid.');}
 // On Vercel, Next's request URL normally reflects the public origin. Also accept the
 // actual Host header if it is the same origin and the request is HTTPS in production.
 let hostOrigin='';try{const host=req.headers.get('host');if(host)hostOrigin=new URL(`${prod?'https':new URL(req.url).protocol.replace(':','')}://${host}`).origin;}catch{}
 if(!incoming|| (incoming!==target && (process.env.APP_ORIGIN||incoming!==hostOrigin)))fail(403,'Request origin is not allowed.');
 if(req.headers.get('sec-fetch-site')==='cross-site')fail(403,'Cross-site requests are not allowed.');
}
async function body(req){try{const data=await req.json();if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data;}catch{fail(400,'Invalid request.');}}
async function rate(db,secret,key,seconds,max){if(!await rpc(db,'rate_hit',{p_key:digest(secret,'rate',key),p_seconds:seconds,p_limit:max}))fail(429,'Too many attempts. Please try again later.');}
async function bootstrap(db){
 const existing=await result(table(db,'members').select('slot'));
 if(existing.length===2)return;
 const first=process.env.INITIAL_HER_PASSCODE,second=process.env.INITIAL_ADMIN_PASSCODE;
 if(!first||!second||first===second||first.length>256||second.length>256)fail(503,'Two different initial passcodes are required.');
 const rows=[];
 for(const [slot,pass] of [[1,first],[2,second]])if(!existing.some(x=>x.slot===slot))rows.push({slot,pass_hash:await hashPass(pass)});
 if(rows.length)await result(table(db,'members').upsert(rows,{onConflict:'slot',ignoreDuplicates:true}));
}
async function session(req,db,secret){
 const token=readCookie(req);if(!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
 const hash=digest(secret,'session',token);
 const s=await result(table(db,'sessions').select('token_hash,slot,expires_at').eq('token_hash',hash).gt('expires_at',now()).maybeSingle());
 return s||null;
}
async function pair(db){return await result(table(db,'pair').select('paired,initiated_by,code_expires,paired_at').eq('id',1).single());}
async function paired(db){if(!(await pair(db)).paired)fail(403,'Connect both partners first.');}
async function member(db,slot){return await result(table(db,'members').select('slot,pass_hash,display_name,avatar_id,theme').eq('slot',slot).single());}
function pushReady(){return Boolean(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY&&process.env.VAPID_SUBJECT);}
async function notify(db,actor,kind){
 const recipient=other(actor);
 try{
  await result(table(db,'notifications').insert({recipient,actor,kind}));
  if(!pushReady())return;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT,process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
  const rows=await result(table(db,'subscriptions').select('endpoint,subscription,session_hash').eq('slot',recipient).limit(10));
  if(!rows.length)return;
  const active=await result(table(db,'sessions').select('token_hash').in('token_hash',rows.map(x=>x.session_hash)).gt('expires_at',now()));
  const hashes=new Set(active.map(x=>x.token_hash));
  await Promise.allSettled(rows.map(async row=>{
   if(!hashes.has(row.session_hash)){await result(table(db,'subscriptions').delete().eq('endpoint',row.endpoint));return;}
   if(!allowedPushEndpoint(row.endpoint))return;
   try{await webpush.sendNotification(row.subscription,JSON.stringify({title:'Our Little World',body:'You have a new little moment waiting for you.'}),{TTL:3600,timeout:5000});}
   catch(e){if([404,410].includes(e.statusCode))await result(table(db,'subscriptions').delete().eq('endpoint',row.endpoint));}
  }));
 }catch{console.error('Couple v2 notification delivery failed');}
}
async function ownedMedia(db,slot,id){if(!id)return null;asId(id);const m=await result(table(db,'media').select('id').eq('id',id).eq('owner',slot).maybeSingle());if(!m)fail(403,'Choose a photo you uploaded.');return m.id;}
async function getEvent(db,slot,id){const ev=await result(table(db,'events').select('*').eq('id',asId(id)).maybeSingle());if(!ev||!visibleEvent(ev,slot)||sealed(ev,slot))fail(404,'This moment is not available.');return ev;}
async function eventPage(db,slot,offset=0){
 const rows=await result(table(db,'events').select('*').order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+99));
 const entries=rows.map(e=>projectEvent(e,slot)).filter(Boolean);
 const ids=entries.filter(e=>!e.locked).map(x=>x.id);
 const reactions=ids.length?await result(table(db,'reactions').select('event_id,slot,emoji').in('event_id',ids)):[];
 return {events:entries.map(e=>({...e,reactions:reactions.filter(r=>r.event_id===e.id)})),nextOffset:rows.length===100?offset+100:null};
}
async function state(db,s){
 if(!s)return {authenticated:false};
 const connection=await pair(db);const me=await member(db,s.slot);
 const base={authenticated:true,slot:s.slot,paired:connection.paired,pairedAt:connection.paired_at,initiatedBy:connection.initiated_by,codeExpires:connection.code_expires,me:{slot:me.slot,display_name:me.display_name,avatar_id:me.avatar_id,theme:me.theme}};
 if(!connection.paired)return base;
 const [members,settings,feed,notifications]=await Promise.all([
  result(table(db,'members').select('slot,display_name,avatar_id').order('slot')),
  result(table(db,'settings').select('*').eq('id',1).single()),eventPage(db,s.slot),
  result(table(db,'notifications').select('id,actor,kind,created_at,read_at').eq('recipient',s.slot).order('created_at',{ascending:false}).limit(100))
 ]);
 return {...base,members,settings,...feed,notifications,pushKey:pushReady()?process.env.VAPID_PUBLIC_KEY:null};
}
async function mediaResponse(db,s,id){
 const m=await result(table(db,'media').select('*').eq('id',asId(id)).maybeSingle());if(!m)fail(404,'Photo not found.');
 if(m.owner!==s.slot){
  const [profiles,settings,refs]=await Promise.all([
   result(table(db,'members').select('slot').eq('avatar_id',id).limit(1)),
   result(table(db,'settings').select('id').eq('banner_id',id).limit(1)),
   result(table(db,'events').select('owner,kind,event_date,expires_at').eq('media_id',id))
  ]);
  if(!profiles.length&&!settings.length&&!refs.some(x=>visibleEvent(x,s.slot)&&!sealed(x,s.slot)))fail(404,'Photo not found.');
 }
 const blob=await result(db.storage.from(BUCKET).download(m.path));
 return new Response(blob,{headers:{...CACHE,'Content-Type':m.mime,'Content-Disposition':'inline'}});
}
async function upload(req,db,s){
 const declared=Number(req.headers.get('content-length')||0);if(declared>3200000)fail(413,'Photo is too large.');
 let form;try{form=await req.formData();}catch{fail(400,'Invalid upload.');}
 const file=form.get('photo');if(!file||typeof file.arrayBuffer!=='function'||file.size>3000000||file.size===0)fail(400,'Select an image smaller than 3 MB.');
 const bytes=Buffer.from(await file.arrayBuffer());const mime=imageMime(bytes);if(!mime)fail(400,'Only JPEG, PNG and WebP images are accepted.');
 const id=randomUUID();const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[mime];const path=`${s.slot}/${id}.${ext}`;
 await result(db.storage.from(BUCKET).upload(path,bytes,{contentType:mime,upsert:false,cacheControl:'0'}));
 try{await result(table(db,'media').insert({id,owner:s.slot,path,mime,bytes:bytes.length}));}catch(e){await db.storage.from(BUCKET).remove([path]);throw e;}
 return json({id});
}
async function action(db,secret,s,b){
 const slot=s.slot;
 if(b.action==='logout'){await result(table(db,'sessions').delete().eq('token_hash',s.token_hash));return json({ok:true},200,cookieValue('',0));}
 if(b.action==='pairStart'){
  await rate(db,secret,'pair-start:'+slot,900,10);const code=pairCode();
  if(!await rpc(db,'pair_start',{p_slot:slot,p_hash:digest(secret,'pair',code)}))fail(409,'You are already connected.');
  return json({code,expiresIn:900});
 }
 if(b.action==='pairConfirm'){
  await rate(db,secret,'pair-confirm:'+slot,900,12);const code=text(b.code,30).toUpperCase().replace(/\s/g,'');
  if(!await rpc(db,'pair_confirm',{p_slot:slot,p_hash:digest(secret,'pair',code)}))fail(400,'Code invalid, expired, or created by your own account.');
  return json({ok:true});
 }
 if(b.action==='changePass'||b.action==='lockSpace'){
  await rate(db,secret,'security:'+slot,900,8);const me=await member(db,slot);
  if(!await checkPass(b.current,me.pass_hash))fail(403,'Current passcode is incorrect.');
  if(b.action==='lockSpace'){
   if(!await rpc(db,'lock_space',{p_slot:slot,p_hash:me.pass_hash}))fail(409,'Please sign in again.');
   return json({ok:true},200,cookieValue('',0));
  }
  if(typeof b.next!=='string'||b.next.length<12||b.next.length>256)fail(400,'Use a new passcode of at least 12 characters.');
  const otherMember=await member(db,other(slot));
  if(await checkPass(b.next,otherMember.pass_hash))fail(400,'The two partners must have different passcodes.');
  if(!await rpc(db,'change_pass',{p_slot:slot,p_old:me.pass_hash,p_other_hash:otherMember.pass_hash,p_new:await hashPass(b.next),p_keep:s.token_hash}))fail(409,'Please sign in again.');
  return json({ok:true});
 }
 await paired(db);
 switch(b.action){
  case 'profile':{
   const name=text(b.name,50);if(!name)fail(400,'Enter your name.');
   const fields={display_name:name};if(b.avatar!==undefined)fields.avatar_id=await ownedMedia(db,slot,b.avatar);
   await result(table(db,'members').update(fields).eq('slot',slot));break;
  }
  case 'theme':if(!THEMES.includes(b.theme))fail(400,'Choose a theme.');await result(table(db,'members').update({theme:b.theme}).eq('slot',slot));break;
  case 'settings':{
   const title=text(b.title,70);if(!title)fail(400,'Enter a space name.');
   const since=b.since?parseDate(b.since).slice(0,10):null;
   const fields={title,tagline:text(b.tagline,180),since};if(b.banner!==undefined)fields.banner_id=await ownedMedia(db,slot,b.banner);
   await result(table(db,'settings').update(fields).eq('id',1));await notify(db,slot,'settings');break;
  }
  case 'create':{
   await rate(db,secret,'create:'+slot,60,25);
   const kind=b.kind;if(!KINDS.includes(kind))fail(400,'Unknown type.');
   const title=text(b.title,120),description=text(b.body,4000),mood=MOODS.includes(b.mood)?b.mood:'';
   const media_id=await ownedMedia(db,slot,b.mediaId);const url=externalUrl(b.url);if(b.url&&!url)fail(400,'Use a valid HTTPS link.');
   const event_date=parseDate(b.date);
   if(!title&&!description&&!mood&&!media_id)fail(400,'Add something to share.');
   if(['memory','story','sticker'].includes(kind)&&!media_id)fail(400,'Choose a photo.');
   if(kind==='feeling'&&!mood&&!media_id)fail(400,'Choose an emoji or personal sticker.');
   if(['song','station'].includes(kind)&&(!title||!url))fail(400,'Add a name and HTTPS music link.');
   if(['date','capsule'].includes(kind)&&!event_date)fail(400,'Choose a date.');
   if(kind==='capsule'&&Date.parse(event_date)<=Date.now())fail(400,'Choose a future unlock date.');
   const expires_at=kind==='story'&&b.temporary?new Date(Date.now()+86400000).toISOString():null;
   await result(table(db,'events').insert({owner:slot,kind,title,body:description,mood,media_id,url,event_date,expires_at}));
   if(kind!=='sticker'&&kind!=='station')await notify(db,slot,kind);break;
  }
  case 'edit':{
   const event=await getEvent(db,slot,b.id);if(event.owner!==slot)fail(403,'Only the author can edit this moment.');
   const title=text(b.title,120),description=text(b.body,4000);
   if(!title&&!description&&!event.media_id&&!event.mood)fail(400,'Keep at least one detail.');
   if(['station','song'].includes(event.kind)&&!title)fail(400,'Enter a name.');
   await result(table(db,'events').update({title,body:description}).eq('id',event.id).eq('owner',slot));break;
  }
  case 'delete':{
   const event=await getEvent(db,slot,b.id);if(event.owner!==slot)fail(403,'Only the author can delete this moment.');
   await result(table(db,'events').delete().eq('id',event.id).eq('owner',slot));break;
  }
  case 'react':{
   const event=await getEvent(db,slot,b.id);if(!MOODS.includes(b.emoji))fail(400,'Choose an emoji.');
   await result(table(db,'reactions').upsert({event_id:event.id,slot,emoji:b.emoji},{onConflict:'event_id,slot'}));
   if(event.owner!==slot)await notify(db,slot,'reaction');break;
  }
  case 'done':{
   const event=await getEvent(db,slot,b.id);if(event.kind!=='bucket')fail(400,'Not a bucket list item.');await result(table(db,'events').update({done:b.done===true}).eq('id',event.id));break;
  }
  case 'read':await result(table(db,'notifications').update({read_at:now()}).eq('recipient',slot).is('read_at',null));break;
  case 'subscribe':{
   if(!pushReady())fail(503,'Push notifications are not configured yet.');
   const sub=b.subscription;if(!sub||!allowedPushEndpoint(sub.endpoint)||typeof sub.keys?.p256dh!=='string'||typeof sub.keys?.auth!=='string'||sub.keys.p256dh.length>200||sub.keys.auth.length>100)fail(400,'Unsupported push subscription.');
   const normalized={endpoint:sub.endpoint,keys:{p256dh:sub.keys.p256dh,auth:sub.keys.auth}};
   await result(table(db,'subscriptions').upsert({endpoint:sub.endpoint,slot,session_hash:s.token_hash,subscription:normalized},{onConflict:'endpoint'}));break;
  }
  case 'unsubscribe':await result(table(db,'subscriptions').delete().eq('session_hash',s.token_hash));break;
  default:fail(400,'Unknown action.');
 }
 return json({ok:true});
}
export async function dispatch(req,parts){
 try{
  const route=parts.join('/');const {db,secret}=config();
  if(req.method==='POST')originCheck(req);
  if(req.method==='POST'&&route==='login'){
   const b=await body(req);const slot=Number(b.slot);if(![1,2].includes(slot)||typeof b.passcode!=='string'||!b.passcode||b.passcode.length>256)fail(400,'Enter your passcode.');
   // Fixed-window limits per partner and across the two accounts.
   await rate(db,secret,'login-global',900,40);await rate(db,secret,'login-slot:'+slot,900,15);
   await bootstrap(db);const me=await member(db,slot);
   if(!await checkPass(b.passcode,me.pass_hash))fail(401,'Incorrect passcode for this partner.');
   const token=randomToken(),hash=digest(secret,'session',token);
   await result(table(db,'sessions').delete().lt('expires_at',now()));
   const old=await session(req,db,secret);if(old)await result(table(db,'sessions').delete().eq('token_hash',old.token_hash));
   await result(table(db,'sessions').insert({token_hash:hash,slot,expires_at:new Date(Date.now()+TTL*1000).toISOString()}));
   return json({ok:true},200,cookieValue(token));
  }
  const s=await session(req,db,secret);
  if(req.method==='GET'&&route==='state')return json(await state(db,s));
  if(!s)fail(401,'Sign in to continue.');
  if(req.method==='POST'&&route==='action')return await action(db,secret,s,await body(req));
  await paired(db);
  if(req.method==='POST'&&route==='upload'){await rate(db,secret,'upload:'+s.slot,60,15);return await upload(req,db,s);}
  if(req.method==='GET'&&parts[0]==='media'&&parts.length===2)return await mediaResponse(db,s,parts[1]);
  if(req.method==='GET'&&route==='history'){
   const offset=Number(new URL(req.url).searchParams.get('offset')||0);if(!Number.isInteger(offset)||offset<0||offset>100000)fail(400,'Invalid page.');return json(await eventPage(db,s.slot,offset));
  }
  fail(404,'Not found.');
 }catch(e){if(e instanceof Fault)return json({error:e.message},e.status);console.error('Couple v2 unexpected failure',e?.name||'Error');return json({error:'The service is temporarily unavailable. Try again.'},503);}
}
