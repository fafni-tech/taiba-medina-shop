/* Customer product detail; focused, local presentation only. */
(function () {
  "use strict";
  window.TAIBA_DETAIL = function (api) {
    const dlg=document.getElementById("item-detail"), q=s=>dlg.querySelector(s);
    const track=q(".td-track"), thumbs=q(".td-thumbs"), heading=q("#td-title"), copy=q(".td-copy"),
      desc=q(".td-description"), close=q(".td-close"), counter=q(".td-counter"),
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
      qty.textContent=String(count);qty.setAttribute("aria-label",count+" шт.");plus.disabled=count>=999;api.customerControls?.(p);
    }
    function page(n) {
      at=Math.min(Math.max(0,n),Math.max(0,list.length-1));
      counter.textContent=(at+1)+" / "+list.length;
      Array.from(thumbs.children).forEach((t,i)=>t.setAttribute("aria-pressed",String(i===at)));
      counter.setAttribute("aria-label","Фото "+(at+1)+" из "+list.length+". Показать следующее");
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
      counter.hidden=thumbs.hidden=paths.length<2;zoom.hidden=!paths.length;
      go(Math.max(0,paths.indexOf(chosen)));
    }
    function refresh(){
      if(!current)return;
      const p=api.get(current);if(!p){if(dlg.open)dlg.close();return;}
      heading.textContent=p.name;category.textContent=p.categoryName||"Каталог";
      desc.textContent=p.description||"";copy.hidden=!p.description;gallery(p);updateControls(p);
    }
    function open(id,root,photoIndex=0) {
      if(dlg.open||!api.get(id))return;
      sourceRoot=root;current=id;list=[];at=0;track.replaceChildren();notice.textContent="";
      dlg.classList.remove("td-expanded");zoom.setAttribute("aria-pressed","false");zoom.setAttribute("aria-label","Увеличить фотографию");
      close.setAttribute("aria-label","Закрыть карточку товара");pos={x:window.scrollX,y:window.scrollY};
      document.documentElement.style.setProperty("--td-offset",-pos.y+"px");document.documentElement.classList.add("td-locked");
      dlg.showModal();window.TAIBA_PANEL_GESTURE?.("detail",true);enableLock();body.scrollTop=0;refresh();if(photoIndex)go(photoIndex);close.focus({preventScroll:true});
    }
    // Only the dedicated grip owns the vertical dismiss gesture. This deliberately
    // uses the same threshold, quick flick and easing as the cart.
    const grip=q(".td-grip");let pull=null,settle=null;
    function resetGrip(){pull=null;if(settle){settle.onfinish=null;settle.cancel();settle=null;}dlg.style.removeProperty("--td-drag");}
    grip.addEventListener("pointerdown",e=>{
      if(!dlg.open||!e.isPrimary||e.button!==0||settle||pull||!matchMedia("(max-width:760px)").matches)return;
      pull={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,d:0};grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener("pointermove",e=>{
      if(!pull||pull.id!==e.pointerId)return;
      const dy=e.clientY-pull.y,dx=e.clientX-pull.x;
      if(!pull.d&&Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)){pull=null;return;}
      pull.d=Math.max(0,dy);dlg.style.setProperty("--td-drag",pull.d+"px");
    });
    function release(e){
      if(!pull||pull.id!==e.pointerId)return;
      const {d,t}=pull;pull=null;
      const hide=e.type==="pointerup"&&(d>=80||(d>=36&&d/Math.max(1,e.timeStamp-t)>.65));
      const finish=()=>{resetGrip();if(hide&&dlg.open)dlg.close();};
      if(!d||!dlg.animate||matchMedia("(prefers-reduced-motion:reduce)").matches){finish();return;}
      settle=dlg.animate([{transform:"translateY("+d+"px)"},{transform:"translateY("+(hide?dlg.offsetHeight+48:0)+"px)"}],
        {duration:hide?170:150,easing:"ease-out",fill:"forwards"});
      settle.onfinish=finish;
    }
    for(const event of ["pointerup","pointercancel","lostpointercapture"])grip.addEventListener(event,release);
    function leave() {if(dlg.classList.contains("td-expanded"))toggleZoom(false);else dlg.close();}
    close.addEventListener("click",leave);
    dlg.addEventListener("cancel",e=>{if(dlg.classList.contains("td-expanded")){e.preventDefault();toggleZoom(false);}});
    dlg.addEventListener("pointerdown",e=>{if(e.pointerType!=="touch")backdropSwipe=false;});
    dlg.addEventListener("click",e=>{if(e.target===dlg&&!backdropSwipe)dlg.close();});
    dlg.addEventListener("close",()=>{
      const id=current;current="";clearTimeout(limitTimer);track.replaceChildren();thumbs.replaceChildren();list=[];
      resetGrip();disableLock();window.TAIBA_PANEL_GESTURE?.("detail",false);
      document.documentElement.classList.remove("td-locked");document.documentElement.style.removeProperty("--td-offset");
      if(pos){const h=document.documentElement,behavior=h.style.scrollBehavior;h.style.scrollBehavior="auto";window.scrollTo(pos.x,pos.y);h.style.scrollBehavior=behavior;pos=null;}
      const origin=sourceRoot&&sourceRoot.querySelector('[data-product-id="'+CSS.escape(id)+'"] .td-opener');
      if(origin&&origin.getClientRects().length)origin.focus({preventScroll:true});sourceRoot=null;
    });
    zoom.addEventListener("click",()=>toggleZoom(!dlg.classList.contains("td-expanded")));
    counter.addEventListener("click",()=>{if(list.length>1)go((at+1)%list.length,true);});
    dlg.addEventListener("keydown",e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();go(at+(e.key==="ArrowLeft"?-1:1));}});
    track.addEventListener("scroll",()=>{if(!track.clientWidth||!current)return;cancelAnimationFrame(refreshFrame);refreshFrame=requestAnimationFrame(()=>page(Math.round(track.scrollLeft/Math.max(1,track.clientWidth))));},{passive:true});
    if(window.ResizeObserver)new ResizeObserver(()=>{if(dlg.open&&list.length)go(at);}).observe(track);
    function act(delta){const p=api.get(current);if(!p||!api.canBuy(p))return;const count=api.count(current);
      if(delta>0&&!count&&api.full()){notice.textContent="Корзина переполнена";clearTimeout(limitTimer);limitTimer=setTimeout(()=>{notice.textContent="";},2200);return;}
      api.change(current,count+delta);updateControls(api.get(current));
      if(delta>0&&count===0)plus.focus({preventScroll:true});if(delta<0&&count===1)buy.focus({preventScroll:true});
    }
    buy.addEventListener("click",()=>act(1));plus.addEventListener("click",()=>act(1));minus.addEventListener("click",()=>act(-1));
    // A product keeps its selected image through a cart change, search or refresh.
    // Store URLs rather than positions, so changed gallery order cannot pick a wrong image.
    const selected=new Map();
    const cardOf=el=>el.closest("[data-product-id]");
    function indexOfTrack(el){return el.clientWidth?Math.max(0,Math.min(el.children.length-1,Math.round(el.scrollLeft/el.clientWidth))):0;}
    function mark(el,i){
      const chip=el.nextElementSibling,im=el.children[i]?.querySelector("img");if(!chip||!im)return;
      selected.set(cardOf(el).dataset.productId,im.getAttribute("src"));
      chip.textContent=(i+1)+" / "+el.children.length;
      chip.setAttribute("aria-label","Фото "+(i+1)+" из "+el.children.length+". Показать следующее");
    }
    function restoreCards(root){for(const el of root.querySelectorAll(".tc-track")){
      const url=selected.get(cardOf(el).dataset.productId);
      const i=url?[...el.children].findIndex(frame=>frame.querySelector("img").getAttribute("src")===url):0;
      if(i>0&&el.clientWidth)el.scrollLeft=i*el.clientWidth;
      mark(el,Math.max(0,i));
    }}
    function turn(el,i){el.scrollTo({left:Math.max(0,Math.min(el.children.length-1,i))*el.clientWidth,behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"});}
    for(const root of api.roots){
      let touch=null,skip=null;
      root.addEventListener("scroll",e=>{const el=e.target;if(el.classList?.contains("tc-track"))mark(el,indexOfTrack(el));},true);
      root.addEventListener("touchstart",e=>{
        skip=null;touch=null;
        if(e.touches.length!==1||e.target.closest("button,a,input,select,textarea"))return;
        const card=cardOf(e.target),el=card?.querySelector(".tc-track");if(!el)return;
        touch={card,el,native:el.contains(e.target),x:e.touches[0].clientX,y:e.touches[0].clientY,i:indexOfTrack(el),axis:""};
      },{passive:true});
      root.addEventListener("touchmove",e=>{
        if(!touch)return;if(e.touches.length!==1){touch=null;return;}
        const dx=e.touches[0].clientX-touch.x,dy=e.touches[0].clientY-touch.y;
        if(!touch.axis&&Math.max(Math.abs(dx),Math.abs(dy))>9)touch.axis=Math.abs(dx)>Math.abs(dy)*1.15?"x":"y";
        if(touch.axis==="x")skip=touch.card;
      },{passive:true});
      root.addEventListener("touchend",e=>{
        if(touch&&touch.axis==="x"&&!touch.native){
          const d=e.changedTouches[0].clientX-touch.x;if(Math.abs(d)>=30)turn(touch.el,touch.i+(d<0?1:-1));
        }
        touch=null;
      },{passive:true});
      root.addEventListener("touchcancel",()=>{touch=null;},{passive:true});
      root.addEventListener("pointerdown",()=>{skip=null;},{passive:true});
      root.addEventListener("keydown",e=>{if(!e.target.closest(".tc-index")||!["ArrowLeft","ArrowRight"].includes(e.key))return;
        e.preventDefault();const el=cardOf(e.target).querySelector(".tc-track");turn(el,indexOfTrack(el)+(e.key==="ArrowRight"?1:-1));
      });
      root.addEventListener("click",e=>{
      const card=e.target.closest("[data-product-id]");if(!card||!root.contains(card))return;
      if(e.detail&&card===skip){skip=null;return;}
      const el=card.querySelector(".tc-track");if(e.target.closest(".tc-index")&&el){turn(el,(indexOfTrack(el)+1)%el.children.length);return;}
      if(e.target.closest("button:not(.td-opener),a,input,select,textarea"))return;
      open(card.dataset.productId,root,el?indexOfTrack(el):0);
    });}
    return {refresh,restoreCards,open};
  };
})();