/** Explicitly paginate the printable book using the same measured content area
 * as the PDF. Browser print fragmentation cannot provide target page numbers. */
export function paginateBook(w: Window, source: HTMLElement[], paper: 'A4'|'A5') {
  const doc=w.document, main=doc.querySelector('main')!;
  const es=doc.documentElement.lang==='es-AR';const loc=(he:string,sp:string)=>es?sp:he;
  const clone=(el:Element)=>el.cloneNode(true) as HTMLElement;
  const make=(tag:string,cls:string)=>{const e=doc.createElement(tag);e.className=cls;return e;};
  const safePx=2*96/25.4;
  const fits=(page:HTMLElement)=>{
    const css=w.getComputedStyle(page), bottom=page.getBoundingClientRect().bottom-(parseFloat(css.paddingBottom)||0)-safePx;
    return Array.from(page.children).every(el=>{
      const s=w.getComputedStyle(el);return el.getBoundingClientRect().bottom+(parseFloat(s.marginBottom)||0)<=bottom+0.5;
    });
  };
  // In a left-bound Spanish book, odd-numbered pages open to the right.
  // Hebrew is right-bound, so the physical inside margin is reversed.
  const addPage=(el:HTMLElement)=>{const odd=(main.children.length+1)%2===1;const rightBinding=es?!odd:odd;el.classList.add('book-page',rightBinding?'binding-right':'binding-left');main.append(el);return el;};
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
          if(!fits(p))throw new Error(loc("שורה ארוכה מדי בתוכן העניינים","Una fila del índice es demasiado larga"));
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
      if(!chapterFits())throw new Error(loc("עמוד קטגוריה ארוך מדי","La página del capítulo es demasiado larga"));
      continue;
    }
    const id=original.id;
    const title=original.querySelector('h1')?.textContent||'';
    const running=original.querySelector('.running')!;
    const firstPage=main.children.length;
    actual.set(id,firstPage+1);
    const hasPhoto=!!original.querySelector('.hero-photo')&&!doc.body.classList.contains('no-photos');
    const setRunning=(page:HTMLElement)=>{const span=page.querySelector('.running > span');if(span)span.textContent=(span.textContent||'').replace(/\s*\/\s*\d+$/,'')+' / '+displayNo(pageNo());};
    const matPhoto=(photo:HTMLElement)=>{
      const mat=make('div','recipe-photo-mat');photo.before(mat);mat.append(photo);return mat;
    };
    // Option 6: the photograph and ingredients form a single right-hand
    // column, alongside the preparation instructions on the left.
    const placePhoto=(page:HTMLElement)=>{
      const photo=page.querySelector<HTMLElement>('.hero-photo'),ingredients=page.querySelector<HTMLElement>('.recipe-body > .ingredients'),directions=page.querySelector<HTMLElement>('.recipe-body > .directions');
      if(!photo||!ingredients||!directions||!hasPhoto)return;
      const right=make('div','recipe-photo-column'),left=make('div','recipe-prep-column');
      ingredients.before(right);directions.before(left);
      right.append(matPhoto(photo),ingredients);left.append(directions);
      const notes=page.querySelector('.notes');if(notes)left.append(notes);
      page.classList.add('photo-side','approved-recipe');
    };
    const columnGroups=(section:HTMLElement,selector:string,cls:string)=>{
      const list=make('div',cls), cols=[make('div','recipe-print-column'),make('div','recipe-print-column')];
      list.append(...cols);
      const groups=Array.from(section.querySelectorAll<HTMLElement>(':scope > '+selector));
      const rows=groups.flatMap((g,groupIndex)=>Array.from(g.children).filter(el=>el.matches('.ingredient,.step')).map(el=>{
        const chars=selector==='.step-group'?(paper==='A5'?27:43):(paper==='A5'?22:36);
        const weight=Math.max(1,Math.ceil((el.textContent||'').length/chars))+0.4;
        return {el,groupIndex,weight};
      }));
      const total=rows.reduce((n,r)=>n+r.weight,0);
      let split=Math.max(1,Math.ceil(rows.length/2)),best=Infinity,sum=0;
      // Favor the boundary between sub-recipes when it remains reasonably
      // balanced, otherwise divide between complete ingredient/step rows.
      for(let i=1;i<rows.length;i++){
        sum+=rows[i-1].weight;
        const inside=rows[i-1].groupIndex===rows[i].groupIndex;
        const cost=Math.abs(sum-total/2)+(inside?total*.08:0);
        if(cost<best){best=cost;split=i;}
      }
      for(const [index,subset] of [rows.slice(0,split),rows.slice(split)].entries()){
        let current=-1,container:HTMLElement|null=null;
        for(const row of subset){
          if(current!==row.groupIndex){
            current=row.groupIndex;container=make('div',groups[current].className);
            const heading=groups[current].querySelector(':scope > h3');if(heading)container.append(clone(heading));
            cols[index].append(container);
          }
          container!.append(row.el);
        }
      }
      groups.forEach(g=>g.remove());
      section.append(list);return list;
    };
    // Option 6B: a full first page dedicated to the photograph and all
    // ingredients, followed by a separate preparation page. Adjust the front
    // and back independently so a long list cannot shrink the other page.
    const preferredSpread=()=>{
      const tiers=['','layout-compact','layout-dense','layout-tight'];
      const front=addPage(clone(original));
      front.classList.add('photo-stacked','approved-recipe');
      front.querySelector('.directions')?.remove();
      front.querySelectorAll('.notes,.credit,.recipe-footer').forEach(el=>el.remove());
      const frontPhoto=front.querySelector<HTMLElement>('.hero-photo')!;
      matPhoto(frontPhoto);
      const ingredients=front.querySelector<HTMLElement>('.ingredients')!;
      columnGroups(ingredients,'.ingredient-group','recipe-ingredient-columns');
      setRunning(front);
      const applyTier=(p:HTMLElement,tier:string)=>{p.classList.remove('layout-compact','layout-dense','layout-tight');if(tier)p.classList.add(tier);};
      let frontFits=false;
      for(const tier of tiers){applyTier(front,tier);if(fits(front)){frontFits=true;break;}}
      if(!frontFits){
        for(const height of paper==='A5'?[48,39,30,22,17]:[70,58,45,32,25]){
          front.style.setProperty('--approved-photo-height',height+'mm');
          for(const tier of tiers){applyTier(front,tier);if(fits(front)){frontFits=true;break;}}
          if(frontFits)break;
        }
      }
      if(!frontFits)throw new Error(loc("עמוד מצרכים אינו מספיק","La página de ingredientes no es suficiente"));
      const back=addPage(make('article','recipe sheet approved-recipe recipe-preparation-page'));
      back.append(clone(running));setRunning(back);
      const head=clone(original.querySelector('.recipe-head')!);
      const h=head.querySelector('h1')!;h.textContent=title+loc(' · המשך',' · continuación');
      head.querySelector('.intro')?.remove();back.append(head);
      const body=make('div','recipe-body');back.append(body);
      const directions=clone(original.querySelector('.directions')!);
      body.append(directions);
      columnGroups(directions,'.step-group','recipe-step-columns');
      for(const el of Array.from(original.children).filter(el=>el.matches('.notes,.credit,.recipe-footer')))back.append(clone(el));
      for(const tier of tiers){
        applyTier(back,tier);
        back.classList.remove('single-prep-column');if(fits(back))return;
        back.classList.add('single-prep-column');if(fits(back))return;
      }
      // A decorative closing line is optional, the recipe content is not.
      back.querySelector('.recipe-footer')?.remove();
      if(!fits(back)){back.classList.remove('single-prep-column');if(!fits(back))throw new Error(loc("עמוד הכנה אינו מספיק","La página de preparación no es suficiente"));}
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
    if(onlyOne)throw new Error(loc("עמוד אחד אינו מספיק","Una página no es suficiente"));
    const newRecipePage=(continued=false)=>{
      if(main.children.length>=firstPage+2)throw new Error(loc("שני עמודים אינם מספיקים","Dos páginas no son suficientes"));
      const p=addPage(make('article','recipe sheet'));
      if(layout)p.classList.add(...layout.split(' '));
      applyFallback(p);p.append(clone(running));setRunning(p);
      if(continued){const h=make('h2','continued-title');h.textContent=title+loc(' · המשך',' · continuación');p.append(h);}else p.id=id;
      return p;
    };
    p=newRecipePage();
    for(const child of Array.from(original.children)){
      if(child.classList.contains('running')||child.classList.contains('recipe-body')||child.classList.contains('notes')||child.classList.contains('credit')||child.classList.contains('recipe-footer'))continue;
      p.append(clone(child));
    }
    if(!fits(p))p.classList.add('compact-hero');
    if(!fits(p))throw new Error(loc("כותרת מתכון ארוכה מדי: ","Título demasiado largo: ")+title);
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
          if(!content)throw new Error(loc("מצרך ארוך מדי: ","Ingrediente demasiado largo: ")+title);
          let words=(content.textContent||'').split(/\s+/);
          let textNode=content;
          while(words.length){
            let lo=1,hi=words.length,best=0;
            while(lo<=hi){const mid=Math.floor((lo+hi)/2);textNode.textContent=words.slice(0,mid).join(' ');if(fits(p)){best=mid;lo=mid+1;}else hi=mid-1;}
            if(!best)throw new Error(loc("שלב ארוך מדי: ","Paso demasiado largo: ")+title);
            textNode.textContent=words.slice(0,best).join(' ');words=words.slice(best);if(!words.length)break;
            nextPage();s=sectionShell(section);s.classList.add('compact');g=groupShell();row=clone(item);g.append(row);
            textNode=row.querySelector('p')!;
            const num=row.querySelector('b');if(num)num.textContent='…';
          }
        }
      }
    }
    const appendBlock=(child:HTMLElement)=>{let x=clone(child);p.append(x);if(fits(p))return;x.remove();nextPage();x=clone(child);p.append(x);if(!fits(p))throw new Error(loc("הערה ארוכה מדי: ","Nota demasiado larga: ")+title);};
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
      attempt(preferredSpread);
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
    if(!packed)throw new Error(loc('המתכון "','La receta "')+title+loc('" ארוך מדי לשני עמודים בגודל ','" no cabe en dos páginas de tamaño ')+paper+'. '+(paper==='A5'?loc('בחרי A4.','Elegí A4.'):loc('יש לקצר את הטקסט לפני ההדפסה.','Hay que ajustar el texto antes de imprimir.')));
  }
  for(const row of Array.from(main.querySelectorAll<HTMLAnchorElement>('.toc-row'))){const id=row.getAttribute('href')?.slice(1)||'';const n=actual.get(id);if(n!=null)row.querySelector('.index')!.textContent=displayNo(n);}
  return {pages:main.children.length,recipePages:actual};
}
