import './globals.css';
export const metadata={title:'Our Little World',description:'A private world for two hearts.',manifest:'/manifest.webmanifest',appleWebApp:{capable:true,statusBarStyle:'default',title:'Our World'},icons:{icon:'/icons/icon-192.png',apple:'/icons/icon-192.png'},robots:{index:false,follow:false}};
export const viewport={width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#f9e9ed'};
export default function RootLayout({children}){return <html lang="en"><body>{children}</body></html>;}
