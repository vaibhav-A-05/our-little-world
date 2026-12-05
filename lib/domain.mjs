import {randomBytes, createHmac, scrypt as scryptCb, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt = promisify(scryptCb);
export const THEMES = ['rose','lavender','ocean','sage','sunset','midnight','mono'];
export const KINDS = ['memory','story','feeling','note','letter','song','station','date','bucket','capsule','sticker'];
export const MOODS = ['🥺','❤️','🫂','😘','😔','🥰','😴','☀️','🫶','🎉','💌','🌙'];
export const uuid = v => typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const other = slot => slot===1?2:1;
export const randomToken = () => randomBytes(32).toString('base64url');
export const pairCode = () => randomBytes(6).toString('hex').toUpperCase();
export const digest = (secret, label, value) => createHmac('sha256',secret).update(label+'\0'+value).digest('hex');
export async function hashPass(pass) {
  const salt=randomBytes(16).toString('hex');
  const key=await scrypt(pass,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  return `s1:${salt}:${key.toString('hex')}`;
}
export async function checkPass(pass, stored) {
  if(typeof pass!=='string'||pass.length>256||typeof stored!=='string'||!/^s1:[0-9a-f]{32}:[0-9a-f]{128}$/.test(stored)) return false;
  const [,salt,expected]=stored.split(':');
  const key=await scrypt(pass,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  return timingSafeEqual(key,Buffer.from(expected,'hex'));
}
export function visibleEvent(event,slot,now=Date.now()) {
  return !event.expires_at || Date.parse(event.expires_at)>now || event.owner===slot;
}
export function sealed(event,slot,now=Date.now()) {
  return event.kind==='capsule' && event.owner!==slot && event.event_date && Date.parse(event.event_date)>now;
}
export function projectEvent(event,slot,now=Date.now()) {
  if(!visibleEvent(event,slot,now)) return null;
  if(sealed(event,slot,now)) return {...event,title:'A surprise for you',body:'',media_id:null,url:null,mood:'',locked:true};
  return {...event,locked:false};
}
export function externalUrl(raw) {
  if(!raw) return null;
  try {const u=new URL(raw); if(u.protocol==='https:'&&!u.username&&!u.password&&u.hostname&&!['localhost','127.0.0.1'].includes(u.hostname)) return u.href.slice(0,2048);}catch{}
  return null;
}
export function allowedPushEndpoint(raw) {
  try {const u=new URL(raw); const h=u.hostname; return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&& (h==='fcm.googleapis.com'||h==='updates.push.services.mozilla.com'||h==='web.push.apple.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com')||h.endsWith('.push.microsoft.com'));}catch{return false;}
}
export function imageMime(bytes) {
  if(bytes.length<12) return null;
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255) return 'image/jpeg';
  if(Buffer.from(bytes.subarray(0,8)).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if(Buffer.from(bytes.subarray(0,4)).toString()==='RIFF'&&Buffer.from(bytes.subarray(8,12)).toString()==='WEBP') return 'image/webp';
  return null;
}
