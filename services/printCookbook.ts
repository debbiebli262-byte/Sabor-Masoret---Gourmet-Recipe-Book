import { Recipe, Category, Language } from '../types';
import { paginateBook } from './printPagination';
import { chapterArtwork } from './chapterArtwork';
import { normalizeIngredientHeading } from './ingredientGroups';
import { formatIngredientQuantity, categoryLabel } from '../constants';
import { recipeContent, hasTranslation, locale, direction, selectText } from './localization';

type Options = {paper?: 'A4'|'A5', photos?: boolean,language?:Language};
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const ornament = '<span class="ornament" aria-hidden="true">❦</span>';
const cornerFlourish='<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="none" stroke="#ae8b52" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M7 63C6 31 25 11 62 7M7 42C12 29 22 22 31 24C41 27 31 36 24 31M41 7C29 12 23 22 25 30M15 51C23 48 29 41 27 36M49 15C46 23 38 28 34 26"/><path d="M12 12C5 14 10 30 22 29C17 20 16 15 12 12ZM33 11C27 6 20 8 19 18C26 18 30 15 33 11ZM12 32C5 33 7 43 11 49C16 43 16 36 12 32ZM38 12C49 10 56 17 54 23C47 24 43 20 38 12Z" fill="#cfb487" stroke-width="1.3"/><path d="M7 7h8M7 7v8"/></g></svg>';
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
  const language=options.language||Language.HE;const loc=(he:string,es:string)=>selectText(language,he,es);
  if(recipes.some(r=>!hasTranslation(r,language))){alert(loc('יש להשלים את התרגומים לפני ההדפסה.','Completá las traducciones antes de imprimir.'));return;}
  const ordered=recipes.filter(r=>recipeContent(r,language)?.title).slice().sort((a,b)=>cat(a).localeCompare(cat(b),locale(language))||recipeContent(a,language).title.localeCompare(recipeContent(b,language).title,locale(language)));
  function cat(r:Recipe){return categoryLabel(categories.find(c=>c.id===r.categoryId),language);}
  if(!ordered.length){alert(loc("אין מתכונים להדפסה","No hay recetas para imprimir"));return;}
  const w=window.open('','_blank'); if(!w){alert(loc("יש לאפשר פתיחת חלונות קופצים לצורך הדפסה","Permití ventanas emergentes para imprimir"));return;}
  w.opener=null;
  const sections=groups(ordered,cat);
  const photos=options.photos!==false;

  const brand='<div class="brand" dir="ltr">SABOR <i>&amp;</i> MASORET</div>';
  const toc=sections.map((g,j)=>'<div class="toc-group"><div class="toc-heading"><span>'+number(j+1)+'</span><h2>'+esc(g.name)+'</h2></div>'+g.items.map(r=>'<a class="toc-row" href="#recipe-'+ordered.indexOf(r)+'"><span>'+esc(recipeContent(r,language).title)+'</span><span class="dots"></span><span class="index">'+'00'+'</span></a>').join('')+'</div>').join('');
  const renderRecipe=(r:Recipe)=>{
    const c=recipeContent(r,language);
    const index=ordered.indexOf(r);
    const meta=c as typeof c & {servings?:number;prepTime?:string;cookTime?:string;difficulty?:string;panSize?:string;storage?:string;credit?:string;tags?:string[]};
    const pic=photo(r,true,'hero-photo');
    const ing=groups(c.ingredients||[],i=>normalizeIngredientHeading(i.category)).map(g=>'<div class="ingredient-group">'+(!['כללי','General','Général'].includes(g.name)?'<h3>'+esc(g.name)+'</h3>':'')+g.items.map(i=>'<div class="ingredient"><span>'+esc(i.name)+'</span><strong>'+esc(formatIngredientQuantity(i,language,scale))+'</strong></div>').join('')+'</div>').join('');
    let step=0;
    const steps=groups(c.instructions||[],i=>normalizeIngredientHeading(i.category)).map(g=>'<div class="step-group">'+(!['כללי','General','Général'].includes(g.name)?'<h3>'+esc(g.name)+'</h3>':'')+g.items.map(i=>'<div class="step"><b>'+number(++step)+'</b><p>'+esc(i.text)+'</p></div>').join('')+'</div>').join('');
    const facts=[[loc("מנות","Porciones"),meta.servings?String(Math.round(meta.servings*scale*100)/100):scale!==1?'× '+scale:''],[loc("הכנה","Preparación"),meta.prepTime],[loc("בישול","Cocción"),meta.cookTime],[loc("קושי","Dificultad"),meta.difficulty],[loc("תבנית","Molde"),meta.panSize]].filter(x=>x[1]);
    const notes=[[loc("הוראות תנור","Indicaciones del horno"),c.ovenInstructions],[loc("הערות השף","Notas del chef"),c.notes],[loc("אחסון והקפאה","Conservación y freezer"),meta.storage]].filter(x=>x[1]).map(x=>'<aside class="note"><h3>'+esc(x[0])+'</h3><p>'+esc(x[1])+'</p></aside>').join('');
    return '<article class="recipe sheet" id="recipe-'+index+'"><div class="running">'+brand+'<span>'+esc(cat(r))+(book?' / '+number(index+1):'')+'</span></div><header class="recipe-head"><div class="eyebrow">'+loc("מתוך המטבח שלנו","De nuestra cocina")+'</div><h1>'+esc(c.title)+'</h1><div class="rule">'+ornament+'</div>'+(c.description?'<p class="intro">'+esc(c.description)+'</p>':'')+'</header>'+pic+(facts.length?'<div class="facts">'+facts.map(x=>'<div><small>'+esc(x[0])+'</small><b>'+esc(x[1])+'</b></div>').join('')+'</div>':'')+'<div class="recipe-body"><section class="ingredients"><h2><span>01</span> '+loc("מצרכים","Ingredientes")+'</h2>'+ing+'</section><section class="directions"><h2><span>02</span> '+loc("אופן ההכנה","Preparación")+'</h2>'+steps+'</section></div>'+ (notes?'<div class="notes">'+notes+'</div>':'')+'<footer class="recipe-footer">'+ornament+'<span>'+loc("בתיאבון • Buen provecho","¡Buen provecho!")+'</span></footer></article>';
  };
  // Keep the artwork independent of the recipe-photo toggle. An absolute URL also
  // works in the new print window (about:blank).
  const coverUrl=new URL('/cookbook-cover.jpg',window.location.origin).href;
  const cover=book?'<section class="cover sheet"><img class="cover-art" src="'+esc(coverUrl)+'" alt="Sabor &amp; Masoret — L’Art de la Cuisine"></section><section class="contents sheet"><div class="running">'+brand+'<span>'+loc('INDEX','ÍNDICE')+'</span></div><div class="eyebrow">'+loc("המתכונים שלנו","Nuestras recetas")+'</div><h1>'+loc("תוכן עניינים","Índice")+'</h1><div class="rule">'+ornament+'</div><p class="toc-note">'+loc("המספרים מציינים את עמודי המתכונים בספר.","Los números indican las páginas de las recetas del libro.")+'</p>'+toc+'</section>':'';
  const pages=sections.map((g,j)=>{
    const chapterPhoto='<img class="chapter-photo" src="'+esc(new URL(chapterArtwork(categories.find(c=>c.id===g.items[0]?.categoryId)?.he||g.name),window.location.origin).href)+'" alt="'+esc(g.name)+'">';
    const divider=book?'<section class="chapter sheet"><div class="chapter-frame"><span class="corner top-right" aria-hidden="true">'+cornerFlourish+'</span><span class="corner top-left" aria-hidden="true">'+cornerFlourish+'</span><span class="corner bottom-right" aria-hidden="true">'+cornerFlourish+'</span><span class="corner bottom-left" aria-hidden="true">'+cornerFlourish+'</span><div class="chapter-center">'+brand+'<span class="chapter-tagline" dir="ltr">L’ART DE LA CUISINE</span><div class="chapter-rule">'+ornament+'</div><div class="chapter-label">'+loc('פרק ','Capítulo ')+number(j+1)+'</div><h1>'+esc(g.name)+'</h1><div class="chapter-rule chapter-title-rule"></div><p class="chapter-count">'+g.items.length+(g.items.length===1?loc(" מתכון"," receta"):loc(" מתכונים"," recetas"))+'</p>'+(chapterPhoto?'<div class="chapter-photo-mat">'+chapterPhoto+'</div>':'')+'<div class="chapter-closing">'+ornament+'<span>'+loc('מתוך ספר המתכונים שלנו','De nuestro recetario')+'</span></div></div><span class="chapter-page-number"></span></div></section>':'';
    return divider+g.items.map(renderRecipe).join('');
  }).join('');
  const small=options.paper==='A5';
  const pageHeight=small?187:266;
  const pageWidth=small?124:180;
  const paperWidth=small?148:210, paperHeight=small?210:297;
  const css=`
@import url('https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500;600;700&family=Heebo:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,500;0,600;1,500&display=swap');
@page{size:${options.paper==='A5'?'A5':'A4'};margin:${small?'10mm 12mm 13mm':'14mm 15mm 17mm'};@bottom-center{content:counter(page);font:9pt Georgia;color:#77684f}}
*{box-sizing:border-box}html{background:#e8e4dd}body{margin:0;color:#2b2923;font-family:Heebo,Arial,sans-serif;font-size:10.5pt;line-height:1.65}h1,h2,h3,p{margin:0}h1,h2{font-family:${language===Language.ES?"'Playfair Display',Georgia,serif":"'Frank Ruhl Libre',David,Georgia,serif"}}a{color:inherit}button{font:inherit;cursor:pointer}.sheet{background:white;max-width:${options.paper==='A5'?'118mm':'180mm'};margin:0 auto;padding:0;break-before:page}.sheet:first-child{break-before:auto}.running{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #a69a7e;padding-bottom:3mm;margin-bottom:6mm;font-size:8pt;color:#74654f}.brand{font-family:'Playfair Display',Georgia,serif;letter-spacing:.11em;font-weight:600;font-size:9pt;white-space:nowrap}.brand i{color:#9d8050}.eyebrow{font-size:8pt;letter-spacing:.17em;color:#806a47;font-weight:600}.ornament{font-family:Georgia,serif;font-size:18pt;color:#a68c58;line-height:1}.rule{display:flex;align-items:center;justify-content:center;gap:3mm;margin:3mm auto;color:#b29a69}.rule:before,.rule:after{content:"";height:1px;background:#c4b38c;width:22mm}.cover{display:block;text-align:center;line-height:0}.cover-art{width:100%;height:100%;display:block;object-fit:cover}.no-photos .cover-art{display:block!important}.contents h1,.chapter h1{font-size:33pt;line-height:1.2;margin:3mm 0}.contents>.eyebrow,.contents>h1,.toc-note{text-align:center}.toc-note{font-size:8pt;color:#766e61;margin-bottom:6mm}.toc-group{margin:5mm 0}.toc-heading{display:flex;gap:3mm;align-items:baseline;border-bottom:1px solid #c4b38c;padding-bottom:1mm;break-after:avoid}.toc-heading span,.index{font:11pt Georgia;color:#9a8053}.toc-heading h2{font-size:19pt;color:#394338}.toc-row{display:flex;align-items:baseline;gap:2mm;text-decoration:none;padding:2mm 0;break-inside:avoid}.dots{flex:1;border-bottom:1px dotted #bcb3a1}.recipe-head{text-align:center;break-inside:avoid}.recipe-head h1{font-size:${options.paper==='A5'?'26pt':'34pt'};line-height:1.18;color:#333a31;margin:2mm 0}.intro{font-size:10.5pt;color:#5c554b;max-width:145mm;margin:0 auto 5mm;white-space:pre-wrap}.hero-photo{display:block;width:100%;height:${options.paper==='A5'?'44mm':'65mm'};object-fit:cover;object-position:center;margin:3mm 0 5mm;break-inside:avoid}.facts{display:flex;flex-wrap:wrap;justify-content:center;gap:4mm;border-block:1px solid #d5c9b1;padding:2mm 0;margin:4mm 0;break-inside:avoid}.facts div{min-width:18mm;text-align:center}.facts small{display:block;color:#806a47;font-size:8pt}.facts b{font-weight:500}.recipe-body{display:block}.recipe-body h2{font-size:19pt;color:#394338;border-bottom:1px solid #b6a17b;padding-bottom:2mm;margin:4mm 0 3mm;break-after:avoid}.recipe-body h2 span{font:10pt Georgia;color:#a68c58;margin-left:2mm}.recipe-body h3,.note h3{font-size:10pt;font-weight:700;color:#806a47;margin:3mm 0 1mm;break-after:avoid}.ingredients{margin-bottom:5mm}.ingredient-group{margin-bottom:3mm}.ingredient{display:flex;justify-content:space-between;align-items:baseline;gap:3mm;padding:1.3mm 0;border-bottom:1px dotted #d9d1c1;break-inside:avoid}.ingredient strong{white-space:nowrap;font-weight:600;font-variant-numeric:tabular-nums;color:#394338}.ingredient small{font-weight:400;font-size:9pt}.step{display:flex;gap:3mm;margin-bottom:3mm;break-inside:avoid}.step b{font:12pt Georgia;color:#9a8053;min-width:6mm;padding-top:1mm}.step p,.note p{white-space:pre-wrap;overflow-wrap:anywhere;orphans:2;widows:2}.notes{border-top:1px solid #b6a17b;margin-top:5mm;padding-top:2mm}.note{border-inline-start:2px solid #b6a17b;padding:1mm 3mm;margin:3mm 0;break-inside:avoid}.credit{font-size:8pt;color:#726b60;overflow-wrap:anywhere;margin-top:4mm}.recipe-footer{display:flex;align-items:center;justify-content:center;gap:3mm;border-top:1px solid #d5c9b1;margin-top:6mm;padding-top:3mm;color:#806a47;font-size:9pt;break-inside:avoid}.toolbar{position:sticky;top:0;background:#333a31;color:white;padding:12px;display:flex;justify-content:center;gap:12px;z-index:9}.toolbar button,.toolbar select{border:1px solid #c8b68e;background:white;color:#333a31;padding:6px 12px;border-radius:3px}.toolbar label{display:flex;align-items:center;gap:5px}.no-photos img{display:none!important}
@media screen{.sheet{max-width:${options.paper==='A5'?'148mm':'210mm'};margin:18px auto;padding:14mm 15mm;box-shadow:0 3px 18px #0002}.cover.sheet{width:100%;max-width:${options.paper==='A5'?'148mm':'210mm'};padding:0;background:#c29961}.cover-art{height:auto;aspect-ratio:${options.paper==='A5'?'148 / 210':'210 / 297'}}}
/* The preview and print pages have identical inner dimensions. Leave a 1mm
   buffer for browser rounding; JS reserves an additional 2mm before splitting. */
.book-page{display:flow-root;break-inside:avoid;page-break-inside:avoid}
.toc-row .index{min-width:3ch;text-align:left;white-space:nowrap}
.continued-title{font-size:18pt;color:#394338;margin-bottom:3mm}
.compact-hero .hero-photo{height:${options.paper==='A5'?'28mm':'40mm'}}
/* Classic storybook frontispiece: warm paper, gilt double border, and airy watercolor vignette. */
.chapter-frame{position:relative;border:1.4px solid #a9844f;outline:1px solid #c4a579;outline-offset:-3mm;background:transparent;color:#4b3828;height:${options.paper==='A5'?'188mm':'275mm'};margin:0;padding:${options.paper==='A5'?'10mm 8mm':'12mm 12mm'};display:flex;align-items:center;justify-content:center;text-align:center}
.chapter-frame .corner{position:absolute;width:${options.paper==='A5'?'9mm':'12mm'};height:${options.paper==='A5'?'9mm':'12mm'};z-index:1;line-height:0;pointer-events:none}
.chapter-frame .corner svg{width:100%;height:100%;display:block}
.corner.top-right{top:4mm;right:4mm;transform:rotate(90deg)}.corner.top-left{top:4mm;left:4mm}.corner.bottom-right{bottom:4mm;right:4mm;transform:rotate(180deg)}.corner.bottom-left{bottom:4mm;left:4mm;transform:rotate(270deg)}
.chapter-center{width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${options.paper==='A5'?'1.4mm':'2.1mm'};min-width:0}
.chapter-center .brand{font-size:${options.paper==='A5'?'11pt':'14pt'};letter-spacing:.13em;color:#5b4632}
.chapter-tagline{font: ${options.paper==='A5'?'6.5pt':'8pt'} Georgia,serif;letter-spacing:.23em;color:#947c58}
.chapter-rule{display:flex;align-items:center;justify-content:center;gap:3mm;margin:1mm auto;color:#b29a69}
.chapter-rule:before,.chapter-rule:after{content:"";height:1px;background:#b9a17a;width:${options.paper==='A5'?'14mm':'24mm'}}
.chapter-label{color:#947c58;font-size:${options.paper==='A5'?'8pt':'10pt'};letter-spacing:.18em}
.chapter-center h1{font-size:${options.paper==='A5'?'31pt':'44pt'};line-height:1.15;margin:0;color:#4b3828;overflow-wrap:anywhere}
.chapter-title-rule{gap:0;margin:0 auto}
.chapter-count{font-size:${options.paper==='A5'?'8pt':'10pt'};color:#806a4a}
.chapter-photo-mat{width:100%;max-width:${options.paper==='A5'?'112mm':'165mm'};margin:${options.paper==='A5'?'1mm 0':'2mm 0'};border:0;padding:0;background:transparent;box-shadow:none}
.chapter-photo{width:100%;height:${options.paper==='A5'?'99mm':'148mm'};object-fit:contain;display:block}
.chapter-closing{display:flex;flex-direction:column;align-items:center;gap:1mm;font-size:${options.paper==='A5'?'7pt':'9pt'};color:#947c58}
.no-photos .chapter-photo-mat{display:none}
.chapter-compact .chapter-frame{padding:8mm}
.chapter-compact .chapter-center{gap:1mm}.chapter-compact .chapter-center h1{font-size:${options.paper==='A5'?'25pt':'36pt'}}
.chapter-compact .chapter-photo{height:${options.paper==='A5'?'80mm':'124mm'}}
@media screen{.sheet.book-page{width:${paperWidth}mm;height:${paperHeight-1}mm;max-width:none;padding:${small?'10mm 12mm 13mm':'14mm 15mm 17mm'};}}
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

.chapter-page-number{position:absolute;bottom:6.5mm;left:0;right:0;text-align:center;font:9pt Georgia,serif;color:#947c58}
@page cookbook-chapter{size:${options.paper==='A5'?'A5':'A4'};background:#f7eddc;margin:0;@bottom-center{content:none}}
@media screen{.sheet.book-page.chapter{width:${paperWidth}mm;height:${paperHeight}mm;padding:9mm 8mm;background:#f7eddc}}
@media print{.sheet.book-page.chapter{page:cookbook-chapter;width:${paperWidth}mm;height:${paperHeight-1}mm;padding:9mm 8mm;background:#f7eddc;margin:0;max-width:none;break-inside:avoid}}
/* Inner edge receives additional space to accommodate hardcover binding. */
.sheet.book-page.chapter.binding-left{padding-left:12mm;padding-right:7mm}
.sheet.book-page.chapter.binding-right{padding-right:12mm;padding-left:7mm}
@media screen{.sheet.book-page:not(.chapter).binding-left{padding-left:${small?'14mm':'18mm'};padding-right:${small?'10mm':'12mm'}}.sheet.book-page:not(.chapter).binding-right{padding-right:${small?'14mm':'18mm'};padding-left:${small?'10mm':'12mm'}}}
@page cookbook-inner-left{size:${small?'A5':'A4'};margin:${small?'10mm 10mm 13mm 14mm':'14mm 12mm 17mm 18mm'};@bottom-center{content:counter(page);font:9pt Georgia;color:#77684f}}
@page cookbook-inner-right{size:${small?'A5':'A4'};margin:${small?'10mm 14mm 13mm 10mm':'14mm 18mm 17mm 12mm'};@bottom-center{content:counter(page);font:9pt Georgia;color:#77684f}}
@media print{.sheet.book-page:not(.chapter).binding-left{page:cookbook-inner-left}.sheet.book-page:not(.chapter).binding-right{page:cookbook-inner-right}}
.recipe.layout-spread .recipe-body{display:grid;grid-template-columns: minmax(0, .82fr) minmax(0,1.18fr);gap:6mm;align-items:start}
.recipe.layout-spread .recipe-body .ingredient{gap:1.5mm}
.recipe.layout-spread .ingredient strong{white-space:normal;text-align:left}
/* Compact tiers retain all ingredients, steps, and notes. Two-column ingredient groups
   are tried before reducing the text size. Readable type floors are 9pt/A4 and 8.5pt/A5. */
.recipe.layout-compact{font-size:10pt;line-height:1.4}
.recipe.layout-dense{font-size:${options.paper==='A5'?'9pt':'9.5pt'};line-height:1.32}
.recipe.layout-tight{font-size:${options.paper==='A5'?'8.5pt':'9pt'};line-height:1.25}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .running{margin-bottom:3mm;padding-bottom:1.5mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .recipe-head h1{font-size:${options.paper==='A5'?'21pt':'27pt'};margin:1mm 0}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .intro{font-size:inherit;margin-bottom:2mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .rule{margin:1.6mm auto}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .hero-photo{height:${options.paper==='A5'?'28mm':'43mm'};margin:2mm 0 2.5mm}
.recipe:is(.layout-dense,.layout-tight) .hero-photo{height:${options.paper==='A5'?'21mm':'32mm'};object-fit:contain;background:#f5efe3}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .facts{padding:1mm 0;margin:2mm 0}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .recipe-body h2{font-size:15pt;margin:2mm 0 1.5mm;padding-bottom:1mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .recipe-body h3,.recipe:is(.layout-compact,.layout-dense,.layout-tight) .note h3{font-size:inherit;margin:1.2mm 0 .6mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .ingredient{font-size:inherit;line-height:inherit;padding:.45mm 0;gap:1mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .ingredient-group,.recipe:is(.layout-compact,.layout-dense,.layout-tight) .ingredients{margin-bottom:1.5mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .step{line-height:inherit;margin-bottom:1.2mm;gap:1.6mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .step b{font-size:10pt;min-width:4.5mm;padding-top:.4mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .notes{margin-top:2mm;padding-top:1mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .note{margin:1mm 0;padding:.4mm 2mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .recipe-footer{margin-top:2mm;padding-top:1mm;font-size:8pt}
.recipe:is(.layout-dense,.layout-tight) .ingredient-group{column-count:2;column-gap:3mm}
.recipe:is(.layout-dense,.layout-tight) .ingredient-group h3{column-span:all}
.recipe:is(.layout-dense,.layout-tight) .ingredient strong{white-space:normal;text-align:left;flex-shrink:0;max-width:48%}
.recipe.layout-tight .step{margin-bottom:.65mm}
.recipe.layout-tight .ingredient{padding:.2mm 0}
.recipe.layout-tight .recipe-head h1{font-size:${options.paper==='A5'?'18pt':'23pt'}}
.recipe.layout-tight .hero-photo{height:${options.paper==='A5'?'17mm':'25mm'}}
.recipe.layout-tight .continued-title{font-size:14pt;margin-bottom:1mm}


/* Approved cookbook layout (6 and 6B). Uncropped photography; short
   recipes use right-hand photo/ingredients and left-hand directions.
   Long recipes use a dedicated photo/ingredient page and preparation page. */
.recipe .hero-photo{height:auto;aspect-ratio:var(--photo-ratio,1);max-height:${small?'66mm':'92mm'};object-fit:contain;object-position:center;margin:2mm auto 4mm;background:transparent}
.recipe.approved-recipe .recipe-head{text-align:start}
.recipe.approved-recipe .recipe-head .rule{justify-content:flex-start;margin-inline-start:0;margin-inline-end:auto}
.recipe.approved-recipe .recipe-head .rule:before{display:none}
.recipe.approved-recipe .intro{margin-inline-start:0;margin-inline-end:auto}
.recipe-photo-mat{border:1px solid #baaa88;padding:1.15mm;background:#fffdf9;break-inside:avoid}
.recipe-photo-mat .hero-photo{display:block;width:100%;margin:0!important;object-fit:contain}
.recipe.approved-recipe .ingredients{border:1px solid #d4c5a6;background:#f4eddf;padding:${small?'2mm 2.2mm':'3.4mm 3.4mm'};margin-bottom:0;overflow-wrap:anywhere}
.recipe.approved-recipe .ingredients h2{margin-top:0}
.recipe.approved-recipe .ingredient{gap:1.5mm}
.recipe.approved-recipe .ingredient strong{white-space:normal;text-align:left;flex-shrink:0;max-width:47%}
.recipe.photo-side .recipe-body{display:grid;grid-template-columns:minmax(0,1.22fr) minmax(0,.95fr);gap:${small?'3.4mm':'5.8mm'};align-items:start;margin-top:3mm}
.recipe-photo-column,.recipe-prep-column{min-width:0;display:flow-root}
.recipe-photo-column .recipe-photo-mat{margin-bottom:3.5mm}
.recipe.photo-side .recipe-photo-column .hero-photo{max-height:${small?'63mm':'91mm'}}
.recipe.photo-side .recipe-prep-column .directions h2{margin-top:0}
.recipe.photo-side .recipe-prep-column .step{line-height:1.6}
.recipe.photo-side .recipe-prep-column .notes{background:#f6f0e4;padding:1.2mm 2mm;border-top:0}
.recipe.photo-side .ingredient-group{column-count:1}
.recipe.photo-stacked .recipe-photo-mat{width:76%;margin:3mm auto 4mm}
.recipe.photo-stacked .recipe-photo-mat .hero-photo{max-height:var(--approved-photo-height,${small?'69mm':'106mm'})}
.recipe-ingredient-columns,.recipe-step-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:${small?'3.4mm':'6.5mm'};align-items:start}.recipe-print-column{min-width:0;display:flow-root}
.recipe-ingredient-columns .ingredient-group{column-count:1!important;break-inside:avoid}
.recipe-ingredient-columns .ingredient-group h3{break-after:avoid}
.recipe-step-columns .step-group{break-inside:auto;page-break-inside:auto}
.recipe-step-columns .step-group h3{break-after:avoid}
.recipe-step-columns .step{break-inside:avoid}
.recipe-preparation-page.single-prep-column .recipe-step-columns{display:block}
.recipe-preparation-page .notes{background:#f6f0e4;padding:1mm 2.2mm;border-top:0}
.recipe-preparation-page .recipe-head h1{font-size:${small?'24pt':'30pt'}}
.recipe:is(.layout-compact,.layout-dense,.layout-tight) .hero-photo{height:auto;aspect-ratio:var(--photo-ratio,1);object-fit:contain;max-height:${small?'52mm':'76mm'};background:transparent;margin:1mm auto 2mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight).photo-stacked .recipe-photo-mat .hero-photo{max-height:var(--approved-photo-height,${small?'58mm':'90mm'})}
.recipe:is(.layout-dense,.layout-tight).photo-stacked .recipe-photo-mat .hero-photo{max-height:var(--approved-photo-height,${small?'49mm':'75mm'})}
.recipe:is(.layout-compact,.layout-dense,.layout-tight).approved-recipe .ingredients{padding:1.6mm 2mm}
.recipe:is(.layout-compact,.layout-dense,.layout-tight).photo-side .recipe-prep-column .step{line-height:inherit}
.recipe:is(.layout-compact,.layout-dense,.layout-tight).photo-side .recipe-photo-column .hero-photo{max-height:${small?'58mm':'90mm'}}
.recipe.compact-hero .hero-photo{height:auto;max-height:${small?'42mm':'60mm'};object-fit:contain}
/* Exceptional long recipes still keep their entire photograph, using the
   largest fallback size that fits instead of cropping or losing text. */
.recipe.photo-fallback .hero-photo{max-height:var(--fallback-photo-height,${small?'44mm':'65mm'});height:auto;object-fit:contain}
/* The cover has its own page master: full bleed, with no footer/page number. */
@page cookbook-cover{size:${options.paper==='A5'?'A5':'A4'};margin:0;@bottom-center{content:none}}
@media print{
 html{background:white}.toolbar{display:none!important}.pagination-error main{display:none!important}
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
  w.document.write('<!doctype html><html lang="'+locale(language)+'" dir="'+direction(language)+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(book?'Sabor & Masoret':recipeContent(ordered[0],language).title)+'</title><style>'+css+'</style></head><body class="'+(photos?'':'no-photos')+'"><div class="toolbar"><button id="print">'+loc("הדפסה / שמירה כ-PDF","Imprimir / guardar PDF")+'</button><label><input type="checkbox" id="photos" '+(photos?'checked':'')+'> '+loc("תמונות","Fotos")+'</label><button id="close">'+loc("סגירה","Cerrar")+'</button></div><main>'+cover+pages+'</main></body></html>');
  w.document.close();
  const originals=Array.from(w.document.querySelectorAll<HTMLElement>('main > .sheet')).map(el=>el.cloneNode(true) as HTMLElement);
  let ready=false;
  const prepareBook=()=>{
    
    try {paginateBook(w,originals,options.paper||'A4');w.document.body.classList.remove('pagination-error');ready=true;return true;}
    catch (err) {ready=false;const main=w.document.querySelector('main')!;main.replaceChildren(...originals.map(el=>el.cloneNode(true)));w.document.body.classList.add('pagination-error');w.alert(loc("לא ניתן לעמד את הספר: ","No se pudo paginar el libro: ")+(err instanceof Error?err.message:String(err)));return false;}
  };
  const measurePhotos=async()=>{
    if(w.document.body.classList.contains('no-photos'))return;
    const images=originals.flatMap(el=>Array.from(el.querySelectorAll<HTMLImageElement>('.hero-photo')));
    await Promise.race([Promise.all(images.map(async img=>{try{await img.decode()}catch{}})),new Promise(resolve=>w.setTimeout(resolve,3500))]);
    for(const img of images){if(img.naturalWidth&&img.naturalHeight)img.style.setProperty('--photo-ratio',String(img.naturalWidth/img.naturalHeight));}
  };
  const initialize=async()=>{try{await w.document.fonts.ready}catch{};await measurePhotos();prepareBook();};
  void initialize();
  w.addEventListener('beforeprint',()=>{if(!ready)prepareBook();});
  w.document.getElementById('print')?.addEventListener('click',async()=>{
    if(book){
      const art=w.document.querySelector<HTMLImageElement>('.cover-art');
      if(art){
        try{await art.decode()}catch{w.alert(loc("טעינת תמונת השער נכשלה. נסי לפתוח מחדש את חלון ההדפסה.","No se pudo cargar la portada. Volvé a abrir la impresión."));return;}
      }
    }
    try{await w.document.fonts.ready}catch{}
    await measurePhotos();
    if(!prepareBook())return;
    if(book&&!w.document.body.classList.contains('no-photos')){try{await Promise.all(Array.from(w.document.querySelectorAll<HTMLImageElement>('.chapter-photo')).map(img=>img.decode()))}catch{w.alert(loc("טעינת תמונת פרק נכשלה. נסי לפתוח מחדש את חלון ההדפסה.","No se pudo cargar la ilustración del capítulo. Volvé a abrir la impresión."));return;}}
    w.print();
  });
  w.document.getElementById('close')?.addEventListener('click',()=>w.close());
  w.document.getElementById('photos')?.addEventListener('change',async e=>{w.document.body.classList.toggle('no-photos',!(e.target as HTMLInputElement).checked);ready=false;await measurePhotos();prepareBook();});
}
