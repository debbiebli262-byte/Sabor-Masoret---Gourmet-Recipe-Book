import { inflateSync } from 'fflate';

export const MAX_PHOTO_BYTES = 450_000;
export const MAX_ARCHIVE_BYTES = 50_000_000;
const MAX_COUNT = 100;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
export type PhotoEntry = {recipeId: string; title: string; file: string; bytes: number; data: Uint8Array};
type ZipRecord = {name:string; method:number; size:number; packed:number; crc:number; offset:number; flags:number};
const fail=(message='קובץ ZIP אינו תקין או אינו נתמך.')=>{throw new Error(message)};
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc32(data:Uint8Array){let n=0xffffffff;for(const b of data)n=(n>>>8)^crcTable[(n^b)&255];return (n^0xffffffff)>>>0}

// Only the app-specific manifest and bounded JPEG entries are accepted. Never
// extract archive paths onto disk; parse in memory with count and size limits.
function readZip(bytes:Uint8Array): Map<string,Uint8Array>{
 if(bytes.length<22||bytes.length>MAX_ARCHIVE_BYTES)fail('גודל קובץ ZIP מרבי: 50 MB.');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);const u16=(p:number)=>v.getUint16(p,true),u32=(p:number)=>v.getUint32(p,true);
 let end=-1;
 for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--){
  if(u32(p)===0x06054b50&&p+22+u16(p+20)===bytes.length){end=p;break}
 }
 if(end<0)fail();
 if(u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))fail();
 const n=u16(end+10),start=u32(end+16),size=u32(end+12);
 if(n<2||n>MAX_COUNT+1||start+size!==end)fail('החבילה חייבת לכלול בין 1 ל־100 תמונות ומסמך התאמה.');
 const decoder=new TextDecoder('utf-8',{fatal:true});let pos=start,total=0;
 const records:ZipRecord[]=[];const names=new Set<string>();
 for(let i=0;i<n;i++){
  if(pos+46>end||u32(pos)!==0x02014b50)fail();
  const flags=u16(pos+8),method=u16(pos+10),packed=u32(pos+20),len=u32(pos+24),nameLen=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),offset=u32(pos+42);
  if(pos+46+nameLen+extra+comment>end||u16(pos+34)||flags&1||![0,8].includes(method))fail();
  const name=decoder.decode(bytes.subarray(pos+46,pos+46+nameLen));
  const allowed=name==='manifest.json'||/^photos\/[A-Za-z0-9_-]{1,128}\.jpg$/.test(name);
  if(!allowed||names.has(name)||!len||len>(name==='manifest.json'?100_000:MAX_PHOTO_BYTES)||packed>MAX_ARCHIVE_BYTES)fail('בחבילה יש קובץ לא נתמך, כפילות או תמונה מעל 450 KB.');
  names.add(name);total+=len;
  if(total>MAX_ARCHIVE_BYTES)fail();
  records.push({name,method,size:len,packed,crc:u32(pos+16),offset,flags});
  pos+=46+nameLen+extra+comment;
 }
 if(pos!==end||!names.has('manifest.json'))fail();
 const files=new Map<string,Uint8Array>();
 for(const r of records){
  const p=r.offset;
  if(p+30>start||u32(p)!==0x04034b50||u16(p+8)!==r.method||u16(p+6)!==r.flags)fail();
  const nameLen=u16(p+26),offset=p+30+nameLen+u16(p+28);
  if(offset>start||offset+r.packed>start||decoder.decode(bytes.subarray(p+30,p+30+nameLen))!==r.name)fail();
  const packed=bytes.subarray(offset,offset+r.packed);
  const data=r.method===0?packed.slice():inflateSync(packed,new Uint8Array(r.size));
  if(data.length!==r.size||crc32(data)!==r.crc)fail('קובץ פגום בחבילת התמונות.');
  files.set(r.name,data);
 }
 return files;
}

// Verify bounded dimensions before loading the JPEG into the browser decoder.
function checkJpeg(data:Uint8Array){
 if(data.length<8||data[0]!==255||data[1]!==216||data[data.length-2]!==255||data[data.length-1]!==217)fail('בחבילה נמצאה תמונת JPG לא תקינה.');
 let p=2;
 while(p+4<data.length){
  if(data[p++]!==255)break;
  while(data[p]===255)p++;
  const marker=data[p++];if(marker===0xda||marker===0xd9)break;
  if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
  const len=(data[p]<<8)|data[p+1];
  if(len<2||p+len>data.length)break;
  if([0xc0,0xc1,0xc2].includes(marker)&&len>=8){
   const h=(data[p+3]<<8)|data[p+4],w=(data[p+5]<<8)|data[p+6];
   if(w<1||h<1||w>5000||h>5000||w*h>16_000_000)fail('רזולוציית תמונה גבוהה מדי.');
   return;
  }
  p+=len;
 }
 fail('בחבילה נמצאה תמונת JPG לא תקינה.');
}
export function readPhotoArchive(bytes:Uint8Array):PhotoEntry[]{
 const files=readZip(bytes);let m:unknown;
 try{m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(files.get('manifest.json')))}catch{fail('מסמך ההתאמה בחבילה אינו תקין.')}
 const manifest=m as {format?:unknown;images?:unknown};
 if(!manifest||manifest.format!=='sabor-masoret-recipe-photos-v1'||!Array.isArray(manifest.images)||manifest.images.length!==files.size-1||manifest.images.length>MAX_COUNT)fail('מסמך התאמת התמונות אינו תקין.');
 const seen=new Set<string>();
 return (manifest.images as unknown[]).map(item=>{
  const e=item as Omit<PhotoEntry,'data'>;
  if(!e||typeof e.recipeId!=='string'||!ID.test(e.recipeId)||typeof e.title!=='string'||!e.title.trim()||e.title.length>300||e.file!=='photos/'+e.recipeId+'.jpg'||seen.has(e.recipeId)||!Number.isSafeInteger(e.bytes))fail('מסמך התאמת התמונות אינו תקין.');
  const data=files.get(e.file);
  if(!data||data.length!==e.bytes)fail('תמונה חסרה או שאינה תואמת למסמך.');
  checkJpeg(data!);seen.add(e.recipeId);
  return {recipeId:e.recipeId,title:e.title,file:e.file,bytes:e.bytes,data:data!};
 });
}
export function photoDataUrl(data:Uint8Array):Promise<string>{
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('לא ניתן לקרוא את התמונה.'));reader.readAsDataURL(new Blob([new Uint8Array(data)],{type:'image/jpeg'}))});
}
