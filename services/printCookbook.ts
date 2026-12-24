import { Recipe, Category, Language } from '../types';
import { paginateBook } from './printPagination';
import { normalizeIngredientHeading } from './ingredientGroups';
import { formatIngredientQuantity, categoryLabel } from '../constants';

type Options = {paper?: 'A4'|'A5', photos?: boolean};
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const ornament = '<span class="ornament" aria-hidden="true">❦</span>';
const number = (n:number) => String(n).padStart(2,'0');
function photo(r:Recipe|undefined, enabled:boolean, cls:string) {
  return enabled && r?.image && /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(r.image) ? '<img class="'+cls+'" src="'+esc(r.image)+'" alt="">' : '';
}
function groups<T>(items:T[], get:(x:T)=>string) {
  const result:{name:string,items:T[]}[]=[];
  for(const item of items){const name=get(item);const last=result[result.length-1];if(last?.name===name)last.items.push(item);else result.push({name,items:[item]});}
  return result;
}
export function printCookbook(recipes: Recipe[], categories: Category[], book = true, scale = 1, options:Options = {}) {
  const ordered=recipes.filter(r=>r.he?.title).slice().sort((a,b)=>cat(a).localeCompare(cat(b),'he')||a.he.title.localeCompare(b.he.title,'he'));
  function cat(r:Recipe){return categories.find(c=>c.id===r.categoryId)?.he || r.he.suggestedCategory || 'ללא קטגוריה';}
  if(!ordered.length){alert('אין מתכונים להדפסה');return;}
  const w=window.open('','_blank'); if(!w){alert('יש לאפשר פתיחת חלונות קופצים לצורך הדפסה');return;}
  w.opener=null;
  const sections=groups(ordered,cat);
  const photos=options.photos!==false;

  const brand='<div class="brand" dir="ltr">SABOR <i>&amp;</i> MASORET</div>';
  const toc=sections.map((g,j)=>'<div class="toc-group"><div class="toc-heading"><span>'+number(j+1)+'</span><h2>'+esc(g.name)+'</h2></div>'+g.items.map(r=>'<a class="toc-row" href="#recipe-'+ordered.indexOf(r)+'"><span>'+esc(r.he.title)+'</span><span class="dots"></span><span class="index">'+'00'+'</span></a>').join('')+'</div>').join('');
  const renderRecipe=(r:Recipe)=>{
    const c=r.he;
    const index=ordered.indexOf(r);
    const meta=c as typeof c & {servings?:number;prepTime?:string;cookTime?:string;difficulty?:string;panSize?:string;storage?:string;credit?:string;tags?:string[]};
    const pic=photo(r,photos,'hero-photo');
    const ing=groups(c.ingredients||[],i=>normalizeIngredientHeading(i.category)).map(g=>'<div class="ingredient-group">'+(!['כללי','General','Général'].includes(g.name)?'<h3>'+esc(g.name)+'</h3>':'')+g.items.map(i=>'<div class="ingredient"><span>'+esc(i.name)+'</span><strong>'+esc(formatIngredientQuantity(i,Language.HE,scale))+'</strong></div>').join('')+'</div>').join('');
    let step=0;
    const steps=groups(c.instructions||[],i=>normalizeIngredientHeading(i.category)).map(g=>'<div class="step-group">'+(!['כללי','General','Général'].includes(g.name)?'<h3>'+esc(g.name)+'</h3>':'')+g.items.map(i=>'<div class="step"><b>'+number(++step)+'</b><p>'+esc(i.text)+'</p></div>').join('')+'</div>').join('');
    const facts=[['מנות',meta.servings?String(Math.round(meta.servings*scale*100)/100):scale!==1?'× '+scale:''],['הכנה',meta.prepTime],['בישול',meta.cookTime],['קושי',meta.difficulty],['תבנית',meta.panSize]].filter(x=>x[1]);
    const notes=[['הוראות תנור',c.ovenInstructions],['הערות השף',c.notes],['אחסון והקפאה',meta.storage]].filter(x=>x[1]).map(x=>'<aside class="note"><h3>'+esc(x[0])+'</h3><p>'+esc(x[1])+'</p></aside>').join('');
    const source=r.sourceUrl&&/^https?:\/\//i.test(r.sourceUrl)?'<a href="'+esc(r.sourceUrl)+'">'+"למקור המתכון"+'</a>':'';
    return '<article class="recipe sheet" id="recipe-'+index+'"><div class="running">'+brand+'<span>'+esc(cat(r))+(book?' / '+number(index+1):'')+'</span></div><header class="recipe-head"><div class="eyebrow">'+'מתוך המטבח שלנו'+'</div><h1>'+esc(c.title)+'</h1><div class="rule">'+ornament+'</div>'+(c.description?'<p class="intro">'+esc(c.description)+'</p>':'')+'</header>'+pic+(facts.length?'<div class="facts">'+facts.map(x=>'<div><small>'+esc(x[0])+'</small><b>'+esc(x[1])+'</b></div>').join('')+'</div>':'')+'<div class="recipe-body"><section class="ingredients"><h2><span>01</span> '+'מצרכים'+'</h2>'+ing+'</section><section class="directions"><h2><span>02</span> '+'אופן ההכנה'+'</h2>'+steps+'</section></div>'+ (notes?'<div class="notes">'+notes+'</div>':'')+(source||meta.credit?'<div class="credit">'+esc(meta.credit)+' '+source+'</div>':'')+'<footer class="recipe-footer">'+ornament+'<span>'+"בתיאבון • Buen provecho"+'</span></footer></article>';
  };
  // Keep the artwork independent of the recipe-photo toggle. An absolute URL also
  // works in the new print window (about:blank).
  const coverUrl=new URL('/cookbook-cover.jpg',window.location.origin).href;
  const cover=book?'<section class="cover sheet"><img class="cover-art" src="'+esc(coverUrl)+'" alt="Sabor &amp; Masoret — L’Art de la Cuisine"></section><section class="contents sheet"><div class="running">'+brand+'<span>INDEX</span></div><div class="eyebrow">'+"המתכונים שלנו"+'</div><h1>'+"תוכן עניינים"+'</h1><div class="rule">'+ornament+'</div><p class="toc-note">'+"המספרים מציינים את עמודי המתכונים בספר."+'</p>'+toc+'</section>':'';
  const pages=sections.map((g,j)=>{
    const chapterPhoto=photo(g.items.find(r=>photo(r,photos,'')),photos,'chapter-photo');
    const divider=book?'<section class="chapter sheet"><div class="chapter-frame"><span class="corner top-right" aria-hidden="true">❦</span><span class="corner top-left" aria-hidden="true">❦</span><span class="corner bottom-right" aria-hidden="true">❦</span><span class="corner bottom-left" aria-hidden="true">❦</span><div class="chapter-center">'+brand+'<span class="chapter-tagline" dir="ltr">L’ART DE LA CUISINE</span><div class="chapter-rule">'+ornament+'</div><div class="chapter-label">פרק '+number(j+1)+'</div><h1>'+esc(g.name)+'</h1><div class="chapter-rule chapter-title-rule"></div><p class="chapter-count">'+g.items.length+(g.items.length===1?' מתכון':' מתכונים')+'</p>'+(chapterPhoto?'<div class="chapter-photo-mat">'+chapterPhoto+'</div>':'')+'<div class="chapter-closing">'+ornament+'<span>מתוך ספר המתכונים שלנו</span></div></div></div></section>':'';
    return divider+g.items.map(renderRecipe).join('');
  }).join('');
  const pageHeight=options.paper==='A5'?179:266;
  const pageWidth=options.paper==='A5'?118:180;
  const css=`
@import url('https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500;600;700&family=Heebo:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,500;0,600;1,500&display=swap');
@page{size:${options.paper==='A5'?'A5':'A4'};margin:14mm 15mm 17mm;@bottom-center{content:counter(page);font:9pt Georgia;color:#77684f}}
*{box-sizing:border-box}html{background:#e8e4dd}body{margin:0;color:#2b2923;font-family:Heebo,Arial,sans-serif;font-size:10.5pt;line-height:1.65}h1,h2,h3,p{margin:0}h1,h2{font-family:'Frank Ruhl Libre',David,Georgia,serif}a{color:inherit}button{font:inherit;cursor:pointer}.sheet{background:white;max-width:${options.paper==='A5'?'118mm':'180mm'};margin:0 auto;padding:0;break-before:page}.sheet:first-child{break-before:auto}.running{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #a69a7e;padding-bottom:3mm;margin-bottom:6mm;font-size:8pt;color:#74654f}.brand{font-family:'Playfair Display',Georgia,serif;letter-spacing:.11em;font-weight:600;font-size:9pt;white-space:nowrap}.brand i{color:#9d8050}.eyebrow{font-size:8pt;letter-spacing:.17em;color:#806a47;font-weight:600}.ornament{font-family:Georgia,serif;font-size:18pt;color:#a68c58;line-height:1}.rule{display:flex;align-items:center;justify-content:center;gap:3mm;margin:3mm auto;color:#b29a69}.rule:before,.rule:after{content:"";height:1px;background:#c4b38c;width:22mm}.cover{display:block;text-align:center;line-height:0}.cover-art{width:100%;height:100%;display:block;object-fit:cover}.no-photos .cover-art{display:block!important}.contents h1,.chapter h1{font-size:33pt;line-height:1.2;margin:3mm 0}.contents>.eyebrow,.contents>h1,.toc-note{text-align:center}.toc-note{font-size:8pt;color:#766e61;margin-bottom:6mm}.toc-group{margin:5mm 0}.toc-heading{display:flex;gap:3mm;align-items:baseline;border-bottom:1px solid #c4b38c;padding-bottom:1mm;break-after:avoid}.toc-heading span,.index{font:11pt Georgia;color:#9a8053}.toc-heading h2{font-size:19pt;color:#394338}.toc-row{display:flex;align-items:baseline;gap:2mm;text-decoration:none;padding:2mm 0;break-inside:avoid}.dots{flex:1;border-bottom:1px dotted #bcb3a1}.recipe-head{text-align:center;break-inside:avoid}.recipe-head h1{font-size:${options.paper==='A5'?'26pt':'34pt'};line-height:1.18;color:#333a31;margin:2mm 0}.intro{font-size:10.5pt;color:#5c554b;max-width:145mm;margin:0 auto 5mm;white-space:pre-wrap}.hero-photo{display:block;width:100%;height:${options.paper==='A5'?'44mm':'65mm'};object-fit:cover;object-position:center;margin:3mm 0 5mm;break-inside:avoid}.facts{display:flex;flex-wrap:wrap;justify-content:center;gap:4mm;border-block:1px solid #d5c9b1;padding:2mm 0;margin:4mm 0;break-inside:avoid}.facts div{min-width:18mm;text-align:center}.facts small{display:block;color:#806a47;font-size:8pt}.facts b{font-weight:500}.recipe-body{display:block}.recipe-body h2{font-size:19pt;color:#394338;border-bottom:1px solid #b6a17b;padding-bottom:2mm;margin:4mm 0 3mm;break-after:avoid}.recipe-body h2 span{font:10pt Georgia;color:#a68c58;margin-left:2mm}.recipe-body h3,.note h3{font-size:10pt;font-weight:700;color:#806a47;margin:3mm 0 1mm;break-after:avoid}.ingredients{margin-bottom:5mm}.ingredient-group{margin-bottom:3mm}.ingredient{display:flex;justify-content:space-between;align-items:baseline;gap:3mm;padding:1.3mm 0;border-bottom:1px dotted #d9d1c1;break-inside:avoid}.ingredient strong{white-space:nowrap;font-weight:600;font-variant-numeric:tabular-nums;color:#394338}.ingredient small{font-weight:400;font-size:9pt}.step{display:flex;gap:3mm;margin-bottom:3mm;break-inside:avoid}.step b{font:12pt Georgia;color:#9a8053;min-width:6mm;padding-top:1mm}.step p,.note p{white-space:pre-wrap;overflow-wrap:anywhere;orphans:2;widows:2}.notes{border-top:1px solid #b6a17b;margin-top:5mm;padding-top:2mm}.note{border-right:2px solid #b6a17b;padding:1mm 3mm;margin:3mm 0;break-inside:avoid}.credit{font-size:8pt;color:#726b60;overflow-wrap:anywhere;margin-top:4mm}.recipe-footer{display:flex;align-items:center;justify-content:center;gap:3mm;border-top:1px solid #d5c9b1;margin-top:6mm;padding-top:3mm;color:#806a47;font-size:9pt;break-inside:avoid}.toolbar{position:sticky;top:0;background:#333a31;color:white;padding:12px;display:flex;justify-content:center;gap:12px;z-index:9}.toolbar button,.toolbar select{border:1px solid #c8b68e;background:white;color:#333a31;padding:6px 12px;border-radius:3px}.toolbar label{display:flex;align-items:center;gap:5px}.no-photos img{display:none!important}
@media screen{.sheet{max-width:${options.paper==='A5'?'148mm':'210mm'};margin:18px auto;padding:14mm 15mm;box-shadow:0 3px 18px #0002}.cover.sheet{width:100%;max-width:${options.paper==='A5'?'148mm':'210mm'};padding:0;background:#c29961}.cover-art{height:auto;aspect-ratio:${options.paper==='A5'?'148 / 210':'210 / 297'}}}
/* The preview and print pages have identical inner dimensions. Leave a 1mm
   buffer for browser rounding; JS reserves an additional 2mm before splitting. */
.book-page{display:flow-root;break-inside:avoid;page-break-inside:avoid}
.toc-row .index{min-width:3ch;text-align:left;white-space:nowrap}
.continued-title{font-size:18pt;color:#394338;margin-bottom:3mm}
.compact-hero .hero-photo{height:${options.paper==='A5'?'28mm':'40mm'}}
/* Classic chapter frontispiece: warm paper, fine double border, inset food photograph. */
.chapter-frame{position:relative;border:1px solid #a9936c;outline:1px solid #cbb795;outline-offset:-4mm;background:#f5efe3;color:#4b3828;height:${options.paper==='A5'?'164mm':'250mm'};margin-top:1mm;padding:${options.paper==='A5'?'10mm 9mm':'14mm 15mm'};display:flex;align-items:center;justify-content:center;text-align:center}
.chapter-frame .corner{position:absolute;font-family:Georgia,serif;color:#ad9369;font-size:${options.paper==='A5'?'12pt':'17pt'};line-height:1;background:#f5efe3;padding:1mm;z-index:1}
.corner.top-right{top:2.5mm;right:2.5mm;transform:rotate(90deg)}.corner.top-left{top:2.5mm;left:2.5mm;transform:rotate(0deg)}.corner.bottom-right{bottom:2.5mm;right:2.5mm;transform:rotate(180deg)}.corner.bottom-left{bottom:2.5mm;left:2.5mm;transform:rotate(270deg)}
.chapter-center{width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${options.paper==='A5'?'2mm':'3mm'};min-width:0}
.chapter-center .brand{font-size:${options.paper==='A5'?'11pt':'14pt'};letter-spacing:.13em;color:#5b4632}
.chapter-tagline{font: ${options.paper==='A5'?'6.5pt':'8pt'} Georgia,serif;letter-spacing:.23em;color:#947c58}
.chapter-rule{display:flex;align-items:center;justify-content:center;gap:3mm;margin:1mm auto;color:#b29a69}
.chapter-rule:before,.chapter-rule:after{content:"";height:1px;background:#b9a17a;width:${options.paper==='A5'?'14mm':'24mm'}}
.chapter-label{color:#947c58;font-size:${options.paper==='A5'?'8pt':'10pt'};letter-spacing:.18em}
.chapter-center h1{font-size:${options.paper==='A5'?'29pt':'42pt'};line-height:1.15;margin:0;color:#4b3828;overflow-wrap:anywhere}
.chapter-title-rule{gap:0;margin:0 auto}
.chapter-count{font-size:${options.paper==='A5'?'8pt':'10pt'};color:#806a4a}
.chapter-photo-mat{width:${options.paper==='A5'?'70mm':'111mm'};border:1px solid #b69d74;padding:${options.paper==='A5'?'2mm':'3mm'};background:#fdf9ef;margin:${options.paper==='A5'?'3mm 0':'5mm 0'};box-shadow:0 0 0 1px #dfd0b5}
.chapter-photo{width:100%;height:${options.paper==='A5'?'44mm':'73mm'};object-fit:cover;display:block}
.chapter-closing{display:flex;flex-direction:column;align-items:center;gap:1mm;font-size:${options.paper==='A5'?'7pt':'9pt'};color:#947c58}
.no-photos .chapter-photo-mat{display:none}
.chapter-compact .chapter-frame{padding:8mm;height:${options.paper==='A5'?'161mm':'245mm'}}
.chapter-compact .chapter-center{gap:1mm}
.chapter-compact .chapter-photo{height:${options.paper==='A5'?'35mm':'58mm'}}
@media screen{.sheet.book-page{width:${pageWidth+30}mm;height:${pageHeight+30}mm;max-width:none;padding:14mm 15mm 17mm;}}
@media print{.sheet.book-page{width:${pageWidth}mm;height:${pageHeight-1}mm;max-width:none;margin:0;padding:0;display:flow-root;break-inside:avoid;page-break-inside:avoid}}
/* Keep each main section together whenever it can fit on a full page. */
.ingredients,.directions{display:block;break-inside:avoid;page-break-inside:avoid}
.ingredient-group,.step-group{break-inside:avoid;page-break-inside:avoid}
.ingredients h2,.directions h2,.ingredient-group h3,.step-group h3{break-after:avoid;page-break-after:avoid}
.ingredients.compact .ingredient{padding:.6mm 0;line-height:1.4}
.ingredients.compact .ingredient-group{margin-bottom:1.5mm}
.ingredients.compact h3{margin-top:1.5mm}
.ingredients.compact h2{margin:2mm 0}
.ingredients.dense .ingredient{padding:.35mm 0;font-size:9.5pt;line-height:1.3}
.ingredients.dense .ingredient small{font-size:8.5pt}
.ingredients.dense h2{font-size:16pt}
.ingredients.columns .ingredient-group{column-count:2;column-gap:5mm}
.ingredients.columns .ingredient-group h3{column-span:all}
.ingredients.columns .ingredient{break-inside:avoid;page-break-inside:avoid}
.directions.compact .step{margin-bottom:1.6mm;line-height:1.45}
.directions.compact h3{margin-top:1.5mm}
.directions.compact h2{margin:2mm 0}
/* The cover has its own page master: full bleed, with no footer/page number. */
@page cookbook-cover{size:${options.paper==='A5'?'A5':'A4'};margin:0;@bottom-center{content:none}}
@media print{
 html{background:white}.toolbar{display:none!important}
 .sheet{margin:0;padding:0;max-width:none;box-shadow:none}
 .cover.sheet{page:cookbook-cover;width:${options.paper==='A5'?'148mm':'210mm'};height:${options.paper==='A5'?'210mm':'297mm'};margin:0;padding:0;max-width:none;overflow:hidden;break-inside:avoid;break-after:page;background:#c29961}
 .cover-art{width:100%;height:100%;object-fit:cover}
 body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
 .recipe-head,.facts,.hero-photo{break-inside:avoid}
 .ingredients,.directions{break-inside:avoid;page-break-inside:avoid}
 .ingredients.oversize,.directions.oversize{break-inside:auto;page-break-inside:auto}
 .step,.ingredient{break-inside:avoid;page-break-inside:avoid}
 .step b{break-after:avoid}
}
`;
  w.document.write('<!doctype html><html lang="'+'he'+'" dir="'+'rtl'+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(book?'Sabor & Masoret':ordered[0].he.title)+'</title><style>'+css+'</style></head><body><div class="toolbar"><button id="print">'+"הדפסה / שמירה כ-PDF"+'</button><label><input type="checkbox" id="photos" '+(photos?'checked':'')+'> '+"תמונות"+'</label><button id="close">'+"סגירה"+'</button></div><main>'+cover+pages+'</main></body></html>');
  w.document.close();
  // The screen sheet uses exactly the same inner width as the printed sheet.
  // Measure whole sections before printing; tighten only sections that exceed a full page.
  const preparePagination=()=>{
    const pageHeightMm=options.paper==='A5'?179:266;
    // Reserve a small safety margin for borders and browser rounding.
    const available=(pageHeightMm-4)*96/25.4;
    const blocks=w.document.querySelectorAll<HTMLElement>('.recipe-body > .ingredients,.recipe-body > .directions');
    blocks.forEach(el=>{
      el.classList.remove('compact','dense','oversize');
      const height=()=>{const style=w.getComputedStyle(el);return el.getBoundingClientRect().height+(parseFloat(style.marginTop)||0)+(parseFloat(style.marginBottom)||0)};
      if(height()>available)el.classList.add('compact');
      if(height()>available&&el.classList.contains('ingredients'))el.classList.add('dense');
      if(height()>available)el.classList.add('oversize');
    });
  };
  const originals=Array.from(w.document.querySelectorAll<HTMLElement>('main > .sheet')).map(el=>el.cloneNode(true) as HTMLElement);
  let ready=false;
  const prepareBook=()=>{
    if(!book){preparePagination();return true;}
    try {paginateBook(w,originals,options.paper||'A4');ready=true;return true;}
    catch (err) {ready=false;w.alert('לא ניתן לעמד את הספר: '+(err instanceof Error?err.message:String(err)));return false;}
  };
  const initialize=async()=>{try{await w.document.fonts.ready}catch{};prepareBook();};
  void initialize();
  w.addEventListener('beforeprint',()=>{if(!ready)prepareBook();});
  w.document.getElementById('print')?.addEventListener('click',async()=>{
    if(book){
      const art=w.document.querySelector<HTMLImageElement>('.cover-art');
      if(art){
        try{await art.decode()}catch{w.alert('טעינת תמונת השער נכשלה. נסי לפתוח מחדש את חלון ההדפסה.');return;}
      }
    }
    try{await w.document.fonts.ready}catch{}
    if(!prepareBook())return;
    w.print();
  });
  w.document.getElementById('close')?.addEventListener('click',()=>w.close());
  w.document.getElementById('photos')?.addEventListener('change',e=>{w.document.body.classList.toggle('no-photos',!(e.target as HTMLInputElement).checked);ready=false;prepareBook();});
}
