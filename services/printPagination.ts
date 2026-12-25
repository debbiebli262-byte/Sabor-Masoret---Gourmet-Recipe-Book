/** Explicitly paginate the printable book using the same measured content area
 * as the PDF. Browser print fragmentation cannot provide target page numbers. */
export function paginateBook(w: Window, source: HTMLElement[], paper: 'A4'|'A5') {
  const doc=w.document, main=doc.querySelector('main')!;
  const clone=(el:Element)=>el.cloneNode(true) as HTMLElement;
  const make=(tag:string,cls:string)=>{const e=doc.createElement(tag);e.className=cls;return e;};
  const safePx=2*96/25.4;
  const fits=(page:HTMLElement)=>{
    const css=w.getComputedStyle(page), bottom=page.getBoundingClientRect().bottom-(parseFloat(css.paddingBottom)||0)-safePx;
    return Array.from(page.children).every(el=>{
      const s=w.getComputedStyle(el);return el.getBoundingClientRect().bottom+(parseFloat(s.marginBottom)||0)<=bottom+0.5;
    });
  };
  const addPage=(el:HTMLElement)=>{el.classList.add('book-page', (main.children.length+1)%2?'binding-right':'binding-left');main.append(el);return el;};
  const pageNo=()=>main.children.length;
  const displayNo=(n:number)=>String(n).padStart(2,'0');
  const actual=new Map<string,number>();
  main.replaceChildren();
  // Cover always has its own full-bleed page master.
  const cover=source.find(x=>x.classList.contains('cover'));
  if(cover)main.append(clone(cover));
  const toc=source.find(x=>x.classList.contains('contents'));
  if(toc){
    const headings=Array.from(toc.children).filter(x=>!x.classList.contains('toc-group'));
    let p=addPage(make('section','contents sheet'));
    const start=()=>{const next=addPage(make('section','contents sheet'));headings.forEach(h=>next.append(clone(h)));return next;};
    headings.forEach(h=>p.append(clone(h)));
    for(const g of Array.from(toc.querySelectorAll(':scope > .toc-group'))){
      const heading=g.querySelector('.toc-heading')!;
      const create=()=>{const n=make('div','toc-group');n.append(clone(heading));p.append(n);return n;};
      let group=create();
      for(const row of Array.from(g.querySelectorAll('.toc-row'))){
        let r=clone(row);group.append(r);
        if(!fits(p)){
          r.remove();if(group.children.length===1)group.remove();
          p=start();group=create();r=clone(row);group.append(r);
          if(!fits(p))throw new Error('שורה ארוכה מדי בתוכן העניינים');
        }
      }
    }
  }
  for(const original of source.filter(x=>x.classList.contains('chapter')||x.classList.contains('recipe'))){
    if(original.classList.contains('chapter')){
      const chapter=addPage(clone(original));
      chapter.querySelector('.chapter-page-number')!.textContent=displayNo(pageNo());
      const chapterFits=()=>{
        if(!fits(chapter))return false;
        const frame=chapter.querySelector('.chapter-frame')!.getBoundingClientRect();
        const center=chapter.querySelector('.chapter-center')!;
        const footer=chapter.querySelector('.chapter-page-number')!.getBoundingClientRect();
        return Array.from(center.children).every(c=>{
          const r=c.getBoundingClientRect();return r.height===0||r.top>=frame.top+safePx&&r.bottom<=footer.top-safePx;
        });
      };
      if(!chapterFits())chapter.classList.add('chapter-compact');
      if(!chapterFits())throw new Error('עמוד קטגוריה ארוך מדי');
      continue;
    }
    const id=original.id;
    const title=original.querySelector('h1')?.textContent||'';
    const running=original.querySelector('.running')!;
    const firstPage=main.children.length;
    actual.set(id,firstPage+1);
    const hasPhoto=!!original.querySelector('.hero-photo')&&!doc.body.classList.contains('no-photos');
    const setRunning=(page:HTMLElement)=>{const span=page.querySelector('.running > span');if(span)span.textContent=(span.textContent||'').replace(/\s*\/\s*\d+$/,'')+' / '+displayNo(pageNo());};
    const placePhoto=(page:HTMLElement)=>{
      const photo=page.querySelector('.hero-photo'),ingredients=page.querySelector('.recipe-body > .ingredients');
      if(!photo||!ingredients||!hasPhoto)return;
      const pair=make('div','recipe-photo-pair');
      ingredients.before(pair);pair.append(ingredients,photo);
      page.classList.add('photo-side');
    };
    // Preferred spread: no ingredient or instruction is dropped, and the
    // first page contains the full photograph and ingredient list together.
    const preferredSpread=(layout:string,side:boolean)=>{
      const front=addPage(clone(original));
      if(layout)front.classList.add(...layout.split(' '));
      front.classList.add(side?'photo-side-long':'photo-stacked');
      front.querySelector('.directions')?.remove();
      front.querySelectorAll('.notes,.credit,.recipe-footer').forEach(el=>el.remove());
      if(side)placePhoto(front);
      setRunning(front);
      if(!fits(front))throw new Error('עמוד מצרכים אינו מספיק');
      const back=addPage(make('article','recipe sheet'));
      if(layout)back.classList.add(...layout.split(' '));
      back.append(clone(running));setRunning(back);
      const h=make('h2','continued-title');h.textContent=title+' · המשך';back.append(h);
      const body=make('div','recipe-body');back.append(body);
      body.append(clone(original.querySelector('.directions')!));
      for(const el of Array.from(original.children).filter(el=>el.matches('.notes,.credit,.recipe-footer')))back.append(clone(el));
      if(!fits(back))throw new Error('עמוד הכנה אינו מספיק');
    };
    const render=(layout:string,onlyOne=false,side=false,fallbackHeight?:number)=>{
    let p=addPage(clone(original));
    if(layout)p.classList.add(...layout.split(' '));
    if(side)placePhoto(p);
    const applyFallback=(page:HTMLElement)=>{if(fallbackHeight){page.classList.add('photo-fallback');page.style.setProperty('--fallback-photo-height',fallbackHeight+'mm');}};
    applyFallback(p);
    setRunning(p);
    if(fits(p))return;
    p.remove();
    if(onlyOne)throw new Error('עמוד אחד אינו מספיק');
    const newRecipePage=(continued=false)=>{
      if(main.children.length>=firstPage+2)throw new Error('שני עמודים אינם מספיקים');
      const p=addPage(make('article','recipe sheet'));
      if(layout)p.classList.add(...layout.split(' '));
      applyFallback(p);p.append(clone(running));setRunning(p);
      if(continued){const h=make('h2','continued-title');h.textContent=title+' · המשך';p.append(h);}else p.id=id;
      return p;
    };
    p=newRecipePage();
    for(const child of Array.from(original.children)){
      if(child.classList.contains('running')||child.classList.contains('recipe-body')||child.classList.contains('notes')||child.classList.contains('credit')||child.classList.contains('recipe-footer'))continue;
      p.append(clone(child));
    }
    if(!fits(p))p.classList.add('compact-hero');
    if(!fits(p))throw new Error('כותרת מתכון ארוכה מדי: '+title);
    const body=()=>p.querySelector('.recipe-body') as HTMLElement||(()=>{const b=make('div','recipe-body');p.append(b);return b;})();
    const nextPage=()=>{p=newRecipePage(true);};
    // Return a section element containing only the original section heading.
    const sectionShell=(section:HTMLElement)=>{const s=make('section',section.className);s.append(clone(section.querySelector(':scope > h2')!));body().append(s);return s;};
    const cleanup=(g:HTMLElement,s:HTMLElement)=>{if(!g.querySelector('.ingredient,.step'))g.remove();if(!s.querySelector('.ingredient,.step')){const b=s.parentElement;s.remove();if(b&&!b.children.length)b.remove();}};
    for(const section of Array.from(original.querySelectorAll<HTMLElement>('.recipe-body > section'))){
      let whole=clone(section);body().append(whole);
      if(fits(p))continue;
      whole.classList.add('compact');if(fits(p))continue;
      if(section.classList.contains('ingredients')){whole.classList.add('dense');if(fits(p))continue;whole.classList.add('columns');if(fits(p))continue;p.classList.add('compact-hero');if(fits(p))continue;}
      whole.remove();const b=p.querySelector('.recipe-body');if(b&&!b.children.length)b.remove();
      let s=sectionShell(section);s.classList.add('compact');if(section.classList.contains('ingredients'))s.classList.add('dense');
      for(const group of Array.from(section.querySelectorAll<HTMLElement>(':scope > .ingredient-group,:scope > .step-group'))){
        const groupHeading=group.querySelector(':scope > h3');
        const groupShell=()=>{const g=make('div',group.className);if(groupHeading)g.append(clone(groupHeading));s.append(g);return g;};
        let g=groupShell();
        const items=Array.from(group.children).filter(x=>x.matches('.ingredient,.step'));
        for(const item of items){
          let row=clone(item);g.append(row);
          if(fits(p))continue;
          row.remove();cleanup(g,s);nextPage();s=sectionShell(section);s.classList.add('compact');if(section.classList.contains('ingredients'))s.classList.add('dense');g=groupShell();row=clone(item);g.append(row);
          if(fits(p))continue;
          // Very long instructions must split instead of creating an invisible overflow.
          const content=row.querySelector('p');
          if(!content)throw new Error('מצרך ארוך מדי: '+title);
          let words=(content.textContent||'').split(/\s+/);
          let textNode=content;
          while(words.length){
            let lo=1,hi=words.length,best=0;
            while(lo<=hi){const mid=Math.floor((lo+hi)/2);textNode.textContent=words.slice(0,mid).join(' ');if(fits(p)){best=mid;lo=mid+1;}else hi=mid-1;}
            if(!best)throw new Error('שלב ארוך מדי: '+title);
            textNode.textContent=words.slice(0,best).join(' ');words=words.slice(best);if(!words.length)break;
            nextPage();s=sectionShell(section);s.classList.add('compact');g=groupShell();row=clone(item);g.append(row);
            textNode=row.querySelector('p')!;
            const num=row.querySelector('b');if(num)num.textContent='…';
          }
        }
      }
    }
    const appendBlock=(child:HTMLElement)=>{let x=clone(child);p.append(x);if(fits(p))return;x.remove();nextPage();x=clone(child);p.append(x);if(!fits(p))throw new Error('הערה ארוכה מדי: '+title);};
    const notes=original.querySelector('.notes');if(notes)for(const note of Array.from(notes.children))appendBlock(note as HTMLElement);
    for(const child of Array.from(original.children))if(child.matches('.credit'))appendBlock(child as HTMLElement);
    const footer=original.querySelector('.recipe-footer');if(footer){const end=clone(footer);p.append(end);if(!fits(p))end.remove();}
    };
    let packed=false;
    const attempt=(run:()=>void)=>{
      if(packed)return;
      try{run();packed=true;}
      catch{while(main.children.length>firstPage)main.lastElementChild!.remove();}
    };
    if(hasPhoto){
      for(const layout of ['', 'layout-compact'])attempt(()=>render(layout,true,true));
      for(const layout of ['', 'layout-compact','layout-dense','layout-tight']){
        attempt(()=>preferredSpread(layout,false));attempt(()=>preferredSpread(layout,true));
      }
    }
    const candidates:[string,boolean][]=[['',true],['layout-compact',true]];
    if(paper==='A4')candidates.splice(1,0,['layout-spread',true],['layout-spread layout-compact',true]);
    if(hasPhoto){
      // The ordinary split path can use both pages for long directions.
      // Keep the largest possible uncropped photo before reducing it further.
      for(const height of paper==='A5'?[52,44,36,28,21,17]:[76,65,52,43,32,25]){
        for(const layout of ['','layout-compact','layout-dense','layout-tight'])attempt(()=>render(layout,false,false,height));
      }
    }else{
      candidates.push(['',false],['layout-compact',false],['layout-dense',false],['layout-tight',false]);
      for(const [layout,onlyOne] of candidates)attempt(()=>render(layout,onlyOne));
    }
    if(!packed)throw new Error('המתכון "'+title+'" ארוך מדי לשני עמודים בגודל '+paper+'. '+(paper==='A5'?'בחרי A4.':'יש לקצר את הטקסט לפני ההדפסה.'));
  }
  for(const row of Array.from(main.querySelectorAll<HTMLAnchorElement>('.toc-row'))){const id=row.getAttribute('href')?.slice(1)||'';const n=actual.get(id);if(n!=null)row.querySelector('.index')!.textContent=displayNo(n);}
  return {pages:main.children.length,recipePages:actual};
}
