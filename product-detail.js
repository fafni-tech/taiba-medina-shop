/* Customer product detail; focused, local presentation only. */
(function () {
  "use strict";
  window.TAIBA_DETAIL = function (api) {
    const dlg=document.getElementById("item-detail"), q=s=>dlg.querySelector(s);
    const track=q(".td-track"), thumbs=q(".td-thumbs"), heading=q("#td-title"), copy=q(".td-copy"),
      desc=q(".td-description"), close=q(".td-close"), counter=q(".td-counter"), prev=q(".td-prev"), next=q(".td-next"),
      zoom=q(".td-zoom"), buy=q(".td-buy"), qty=q(".td-qty"), step=q(".td-step"), minus=q(".td-minus"), plus=q(".td-plus"),
      notice=q(".td-notice"), price=q(".td-price"), category=q(".td-category"), stock=q(".td-stock"), body=q(".td-scroll");
    let current="", list=[], at=0, sourceRoot=null, pos=null, limitTimer, refreshFrame, zoomFrame;
    const viewport=window.visualViewport;
    let touchStartedInScroll=false,backdropSwipe=false;
    function sizeSheet(){
      if(!pos||!viewport||viewport.scale!==1)return;
      dlg.style.setProperty("--td-visual-height",viewport.height+"px");
      dlg.style.setProperty("--td-visual-bottom",Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop)+"px");
    }
    // Keep old iOS WebViews from translating the background on backdrop swipes.
    // Do not cancel native scrolling or photo swipes within the sheet.
    function beginTouch(e){touchStartedInScroll=body.contains(e.target);backdropSwipe=false;}
    function containTouch(e){if(!touchStartedInScroll){backdropSwipe=true;if(e.cancelable)e.preventDefault();}}
    function enableLock(){
      sizeSheet();
      if(viewport){viewport.addEventListener("resize",sizeSheet);viewport.addEventListener("scroll",sizeSheet);}
      document.addEventListener("touchstart",beginTouch,{passive:true,capture:true});
      document.addEventListener("touchmove",containTouch,{passive:false,capture:true});
    }
    function disableLock(){
      if(viewport){viewport.removeEventListener("resize",sizeSheet);viewport.removeEventListener("scroll",sizeSheet);}
      document.removeEventListener("touchstart",beginTouch,true);document.removeEventListener("touchmove",containTouch,true);
      dlg.style.removeProperty("--td-visual-height");dlg.style.removeProperty("--td-visual-bottom");
      touchStartedInScroll=false;backdropSwipe=false;
    }
    const node=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
    function money(p){return api.price(p.price);}
    function updateControls(p) {
      if(!p) return;
      price.textContent=money(p);const count=api.count(current),allowed=api.canBuy(p);
      buy.hidden=!allowed||count>0;step.hidden=!allowed||count===0;stock.hidden=allowed;
      qty.textContent=String(count);qty.setAttribute("aria-label",count+" шт.");plus.disabled=count>=999;
    }
    function page(n) {
      at=Math.min(Math.max(0,n),Math.max(0,list.length-1));
      counter.textContent=(at+1)+" / "+list.length;
      Array.from(thumbs.children).forEach((t,i)=>t.setAttribute("aria-pressed",String(i===at)));
      prev.disabled=at===0;next.disabled=at>=list.length-1;
    }
    function go(n,smooth=false){
      cancelAnimationFrame(zoomFrame);
      const i=Math.max(0,Math.min(n,list.length-1));page(i);
      if(track.clientWidth)track.scrollTo({left:i*track.clientWidth,behavior:smooth&&!matchMedia("(prefers-reduced-motion: reduce)").matches?"smooth":"instant"});
    }
    function toggleZoom(on) {
      dlg.classList.toggle("td-expanded",on);zoom.setAttribute("aria-pressed",String(on));
      zoom.setAttribute("aria-label",on?"Вернуть описание":"Увеличить фотографию");
      zoom.title=zoom.getAttribute("aria-label");
      close.setAttribute("aria-label",on?"Вернуться в карточку":"Закрыть карточку товара");
      const i=at;zoomFrame=requestAnimationFrame(()=>go(i));
    }
    const makeImage=(src,alt)=>{const im=document.createElement("img");im.src=src;im.alt=alt;im.referrerPolicy="no-referrer";im.draggable=false;return im;};
    function gallery(p) {
      const paths=[...new Set([p.image,...(Array.isArray(p.images)?p.images:[])].filter(Boolean))];
      if(paths.length===list.length&&paths.every((v,i)=>v===list[i])&&track.childElementCount)return;
      const chosen=list[at];list=paths;track.replaceChildren();thumbs.replaceChildren();
      paths.forEach((url,i)=>{
        const slide=node("div","td-slide");
        const img=makeImage(url,i===0?p.imageAlt||p.name:p.name+", фото "+(i+1));
        img.addEventListener("error",()=>{const alt=node("span","td-missing");alt.textContent="Не удалось загрузить фото";slide.replaceChildren(alt);},{once:true});
        slide.append(img);track.append(slide);
        if(paths.length>1){const t=node("button","td-thumb");t.type="button";t.setAttribute("aria-label","Показать фото "+(i+1));t.append(makeImage(url,""));t.addEventListener("click",()=>go(i));thumbs.append(t);}
      });
      if(!paths.length){const fallback=node("div","td-missing");fallback.textContent="Фотографии пока нет";track.append(fallback);}
      counter.hidden=paths.length<2;prev.hidden=next.hidden=thumbs.hidden=paths.length<2;zoom.hidden=!paths.length;
      go(Math.max(0,paths.indexOf(chosen)));
    }
    function refresh(){
      if(!current)return;
      const p=api.get(current);if(!p){if(dlg.open)dlg.close();return;}
      heading.textContent=p.name;category.textContent=p.categoryName||"Каталог";
      desc.textContent=p.description||"";copy.hidden=!p.description;gallery(p);updateControls(p);
    }
    function open(id,root) {
      if(dlg.open||!api.get(id))return;
      sourceRoot=root;current=id;list=[];at=0;track.replaceChildren();notice.textContent="";
      dlg.classList.remove("td-expanded");zoom.setAttribute("aria-pressed","false");zoom.setAttribute("aria-label","Увеличить фотографию");
      close.setAttribute("aria-label","Закрыть карточку товара");pos={x:window.scrollX,y:window.scrollY};
      document.documentElement.style.setProperty("--td-offset",-pos.y+"px");document.documentElement.classList.add("td-locked");
      dlg.showModal();enableLock();body.scrollTop=0;refresh();close.focus({preventScroll:true});
    }
    function leave() {if(dlg.classList.contains("td-expanded"))toggleZoom(false);else dlg.close();}
    close.addEventListener("click",leave);
    dlg.addEventListener("cancel",e=>{if(dlg.classList.contains("td-expanded")){e.preventDefault();toggleZoom(false);}});
    dlg.addEventListener("pointerdown",e=>{if(e.pointerType!=="touch")backdropSwipe=false;});
    dlg.addEventListener("click",e=>{if(e.target===dlg&&!backdropSwipe)dlg.close();});
    dlg.addEventListener("close",()=>{
      const id=current;current="";clearTimeout(limitTimer);track.replaceChildren();thumbs.replaceChildren();list=[];
      disableLock();
      document.documentElement.classList.remove("td-locked");document.documentElement.style.removeProperty("--td-offset");
      if(pos){const h=document.documentElement,behavior=h.style.scrollBehavior;h.style.scrollBehavior="auto";window.scrollTo(pos.x,pos.y);h.style.scrollBehavior=behavior;pos=null;}
      const origin=sourceRoot&&sourceRoot.querySelector('[data-product-id="'+CSS.escape(id)+'"] .td-opener');
      if(origin&&origin.getClientRects().length)origin.focus({preventScroll:true});sourceRoot=null;
    });
    zoom.addEventListener("click",()=>toggleZoom(!dlg.classList.contains("td-expanded")));
    prev.addEventListener("click",()=>go(at-1,true));next.addEventListener("click",()=>go(at+1,true));
    dlg.addEventListener("keydown",e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();go(at+(e.key==="ArrowLeft"?-1:1));}});
    track.addEventListener("scroll",()=>{if(!track.clientWidth||!current)return;cancelAnimationFrame(refreshFrame);refreshFrame=requestAnimationFrame(()=>page(Math.round(track.scrollLeft/Math.max(1,track.clientWidth))));},{passive:true});
    if(window.ResizeObserver)new ResizeObserver(()=>{if(dlg.open&&list.length)go(at);}).observe(track);
    function act(delta){const p=api.get(current);if(!p||!api.canBuy(p))return;const count=api.count(current);
      if(delta>0&&!count&&api.full()){notice.textContent="Корзина переполнена";clearTimeout(limitTimer);limitTimer=setTimeout(()=>{notice.textContent="";},2200);return;}
      api.change(current,count+delta);updateControls(api.get(current));
      if(delta>0&&count===0)plus.focus({preventScroll:true});if(delta<0&&count===1)buy.focus({preventScroll:true});
    }
    buy.addEventListener("click",()=>act(1));plus.addEventListener("click",()=>act(1));minus.addEventListener("click",()=>act(-1));
    for(const root of api.roots){root.addEventListener("click",e=>{
      const card=e.target.closest("[data-product-id]");if(!card||!root.contains(card))return;
      if(e.target.closest("button:not(.td-opener),a,input,select,textarea"))return;
      open(card.dataset.productId,root);
    });}
    return {refresh};
  };
})();