// Network-only service worker: never cache private app pages, API responses or photographs.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 if(event.request.mode==='navigate')event.respondWith(fetch(event.request,{cache:'no-store'}).catch(()=>new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Our Little World</title><body style="font:18px system-ui;text-align:center;padding:60px;background:#fff8f5;color:#733c4d"><h1>Our Little World ♡</h1><p>You are offline. Reconnect to safely access your private memories.</p><a href="/">Try again</a></body></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
self.addEventListener('push',event=>event.waitUntil(self.registration.showNotification('Our Little World',{body:'You have a new little moment waiting for you.',icon:'/icons/icon-192.png',badge:'/icons/icon-192.png',tag:'couple-moment',data:{url:'/'}})));
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const w of windows){if(new URL(w.url).origin===self.location.origin){await w.focus();return;}}await self.clients.openWindow('/');})());});
