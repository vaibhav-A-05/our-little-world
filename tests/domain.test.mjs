import test from 'node:test';
import assert from 'node:assert/strict';
import {randomToken,pairCode,digest,hashPass,checkPass,projectEvent,visibleEvent,sealed,externalUrl,allowedPushEndpoint,imageMime,other,uuid,THEMES} from '../lib/domain.mjs';
test('each account verifies only its own salted passcode',async()=>{
 const a=await hashPass('demo-only-partner-one'),b=await hashPass('demo-only-partner-two');
 assert.notEqual(a,b);assert.notEqual(a,await hashPass('demo-only-partner-one'));
 assert.equal(await checkPass('demo-only-partner-one',a),true);
 assert.equal(await checkPass('demo-only-partner-one',b),false);
 assert.equal(await checkPass('demo-only-partner-two',a),false);
 assert.equal(await checkPass('demo-only-partner-two',b),true);
 assert.equal(await checkPass('bad','invalid hash'),false);
});
test('opaque session and pairing token construction',()=>{
 const a=randomToken(),b=randomToken();assert.match(a,/^[A-Za-z0-9_-]{43}$/);assert.notEqual(a,b);
 assert.match(pairCode(),/^[0-9A-F]{12}$/);assert.notEqual(pairCode(),pairCode());
 assert.notEqual(digest('test-secret','pair',a),digest('test-secret','session',a));
 assert.equal(other(1),2);assert.equal(other(2),1);
});
test('time capsule hides content from recipient until unlock',()=>{
 const timestamp=Date.parse('2030-01-01T12:00:00Z');
 const entry={kind:'capsule',owner:1,event_date:'2030-01-02T12:00:00Z',title:'private',body:'secret',media_id:'private-id',url:'https://example.com',mood:'❤️'};
 assert.equal(sealed(entry,2,timestamp),true);assert.equal(sealed(entry,1,timestamp),false);
 const p=projectEvent(entry,2,timestamp);assert.equal(p.body,'');assert.equal(p.media_id,null);assert.equal(p.url,null);assert.equal(p.locked,true);
 assert.equal(projectEvent(entry,1,timestamp).body,'secret');assert.equal(projectEvent(entry,2,timestamp+2*86400000).body,'secret');
});
test('expired stories are archived only for the author',()=>{
 const entry={owner:1,kind:'story',expires_at:'2030-01-01T12:00:00Z'},t=Date.parse('2030-01-02T12:00:00Z');
 assert.equal(visibleEvent(entry,1,t),true);assert.equal(projectEvent(entry,2,t),null);
 assert.equal(visibleEvent({...entry,expires_at:null},2,t),true);
});
test('external links and push endpoint restrictions',()=>{
 assert.equal(externalUrl('javascript:alert(1)'),null);assert.equal(externalUrl('http://example.com'),null);assert.equal(externalUrl('https://user:pass@example.com'),null);
 assert.equal(externalUrl('https://example.com/song'),'https://example.com/song');
 assert.equal(allowedPushEndpoint('https://fcm.googleapis.com/fcm/send/test'),true);
 assert.equal(allowedPushEndpoint('https://web.push.apple.com/test'),true);
 assert.equal(allowedPushEndpoint('https://fcm.googleapis.com.evil.example/test'),false);
 assert.equal(allowedPushEndpoint('https://127.0.0.1/internal'),false);
 assert.equal(allowedPushEndpoint('http://fcm.googleapis.com/test'),false);
});
test('photo file signature validation and supported themes',()=>{
 assert.equal(imageMime(Buffer.from([255,216,255,0,0,0,0,0,0,0,0,0])),'image/jpeg');
 assert.equal(imageMime(Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0])),'image/png');
 assert.equal(imageMime(Buffer.from('RIFF0000WEBP')),'image/webp');
 assert.equal(imageMime(Buffer.from('<svg onload=alert(1)>')),null);
 assert.equal(uuid('0612f3ce-e412-4ccd-b20e-8d9df8dbbd0a'),true);assert.equal(uuid('../secret'),false);assert.equal(THEMES.length,7);
});
