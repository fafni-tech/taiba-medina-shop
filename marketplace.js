/* Full-screen customer sections. Original catalogue, checkout and product panel remain authoritative. */
(function(){
  "use strict";
  const icon={
    home:'<path d="m3 10 9-7 9 7v10h-6v-7H9v7H3V10Z"/>',
    heart:'<path d="M20.8 4.6a5.2 5.2 0 0 0-7.4 0L12 6l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21l8.8-9a5.2 5.2 0 0 0 0-7.4Z"/>',
    bag:'<path d="M4.5 8h15l1 13h-17l1-13Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
    bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7.5-3 9h18c0-1.5-3-2-3-9ZM10 20a2.5 2.5 0 0 0 4 0"/>',
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',trash:'<path d="M4 6h16M9 6V3h6v3m3 0-.8 14H6.8L6 6m4 4v7m4-7v7"/>',
    check:'<path d="m4 12 5 5L20 6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>'
  };
  const svg=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">'+icon[name]+'</svg>';
  window.TAIBA_MARKETPLACE=function(api){
    const q=s=>document.querySelector(s), qa=s=>[...document.querySelectorAll(s)], E=api.escape;
    const pages={home:q("#market-home"),favorites:q("#market-favorites"),cart:q("#order"),events:q("#market-events")};
    const nav=q("#market-nav"), bell=q("#market-bell"), favorites=q("#market-favorite-grid"), inbox=q("#market-events-list"), wait=q("#market-wait-list"),
      cartBody=q("#market-cart-basket"), waitBody=q("#market-cart-wait"), cartCount=q("#market-cart-count"), waitCount=q("#market-wait-count"),
      badge=q("#market-nav-count"), unread=q("#market-unread"), toast=q("#market-feedback");
    const client=window.TAIBA_CUSTOMER_API;
    let route="home",tab="basket",previous="home",previousTab="basket",customer=null,status=client.hasAuthorization()?"loading":"guest",busy=false,inFlight=null,queued=false,attempt=0,timer;
    const scrolls=new Map();const consumedKey="taiba-customer-restock-handled-v1";let handled=new Set();
    try{let a=JSON.parse(localStorage.getItem(consumedKey)||"[]");if(Array.isArray(a))handled=new Set(a.filter(x=>typeof x==="string"&&/^r_[a-f0-9]{32}$/.test(x)).slice(-400));}catch(_){}
    const seen=id=>handled.has(id);
    function markHandled(id){handled.add(id);try{localStorage.setItem(consumedKey,JSON.stringify([...handled].slice(-400)))}catch(_){}}
    const stock=p=>Boolean(p&&p.available&&p.orderable&&!p.demo);
    const isUnavailable=p=>Boolean(p&&!p.available||p?.demo===true||(api.mode()==="request"&&p&&!p.orderable));
    const watched=id=>Boolean(customer?.waiting.includes(id)), loved=id=>Boolean(customer?.favorites.includes(id));
    const routeKey=(p=route,t=tab)=>p==="cart"?"cart:"+t:p;
    function feedback(msg){clearTimeout(timer);const detail=q("#item-detail");const note=q("#item-detail .td-notice");if(detail.open&&note){note.textContent=msg;timer=setTimeout(()=>{if(note.textContent===msg)note.textContent=""},2500);return}toast.textContent=msg;toast.hidden=false;timer=setTimeout(()=>{toast.hidden=true;toast.textContent=""},2500);}
    function unavailableMessage(){return status==="guest"?'Откройте магазин из Telegram, чтобы сохранить избранное и лист ожидания.':status==="loading"?'Загружаем ваши данные…':status==="error"?'Не удалось загрузить данные. Попробуйте снова.':"";
    }
    function statePanel(){const msg=unavailableMessage();return msg?'<div class="mk-state" role="status"><p>'+E(msg)+'</p>'+(status==="guest"?'<a class="mk-button" href="https://t.me/tiba_maba_bot">Открыть Telegram</a>':status==="error"?'<button class="mk-button" data-mk-retry>Повторить</button>':'')+'</div>':''}
    function heart(p){return '<button type="button" class="mk-heart'+(loved(p.id)?" selected":"")+'" data-mk-favorite="'+E(p.id)+'" aria-pressed="'+loved(p.id)+'" aria-label="'+(loved(p.id)?"Убрать из избранного: ":"В избранное: ")+E(p.name)+'"'+(busy?' disabled':'')+'>'+svg("heart")+'</button>'}
    function waitControl(p){if(!isUnavailable(p))return "";const yes=watched(p.id);return '<button type="button" class="mk-wait-action'+(yes?" selected":"")+'" '+(yes?'data-mk-route="wait"':'data-mk-wait="'+E(p.id)+'"')+' aria-label="'+(yes?"Открыть лист ожидания: ":"В лист ожидания: ")+E(p.name)+'"'+(busy||(!yes&&api.mode()!=="request")?' disabled':'')+'>'+svg(yes?"check":"bell")+(yes?"В листе ожидания":"В лист ожидания")+'</button>'}
    function detailControls(p){const panel=q("#market-detail-extra");panel.innerHTML=waitControl(p)+heart(p);panel.hidden=false}
    function fullDetail(p,root){if(!p||api.catalogStatus()!=="ready"){feedback("Товар сейчас недоступен.");return;}api.openDetail(p.id,root)}
    const productMap=()=>new Map(api.products().map(p=>[p.id,p]));
    function readyNotes(map){
      const newest=new Map();
      for(const n of customer?.notifications||[]){
        const p=map.get(n.itemId);
        if(n.kind==="restock"&&n.availableNow&&stock(p)&&!seen(n.id)&&!api.quantity(n.itemId)&&!newest.has(n.itemId))newest.set(n.itemId,n);
      }
      return [...newest.values()];
    }
    function rowPhoto(p){return p?.image?'<img class="mk-thumb" src="'+E(p.image)+'" alt="" referrerpolicy="no-referrer">':'<span class="mk-thumb mk-placeholder">'+svg("bag")+'</span>'}
    function name(p){return E(p?.name||"Недоступный товар")}
    function render(){
      const map=productMap();
      const activeWait=[...new Set(customer?.waiting||[])].map(id=>map.get(id)).filter(Boolean);
      const resting=readyNotes(map);
      const readyIds=new Set(resting.map(n=>n.itemId));
      const waitingProducts=activeWait.filter(p=>!readyIds.has(p.id)).concat(resting.map(n=>map.get(n.itemId)));
      cartCount.textContent=String(api.cartCount());waitCount.textContent=status==="ready"||customer?String(waitingProducts.length):"";
      badge.textContent=String(api.cartCount());badge.hidden=!api.cartCount();
      unread.textContent=String(customer?.unreadCount||0);unread.hidden=!(customer?.unreadCount>0);
      bell.setAttribute("aria-label","События магазина"+(unread.hidden?"":", непрочитанных: "+unread.textContent));
      const error=statePanel(),catalogReady=api.catalogStatus()==="ready";
      const favoriteItems=(customer?.favorites||[]).map(id=>map.get(id)).filter(Boolean);
      favorites.innerHTML=error+(catalogReady?(favoriteItems.length?'<div class="mk-fav-products catalog-grid">'+api.cards(favoriteItems,"")+'</div>':status==="ready"?'<div class="mk-state"><h3>Пока ничего нет</h3><p>Нажмите на сердечко на карточке товара.</p><button class="mk-button" data-mk-route="home">В каталог</button></div>':''):'<div class="mk-state">Проверяем каталог… <button data-mk-catalog-retry class="mk-link">Обновить</button></div>');
      api.restoreCards(favorites);
      const readyMap=new Map(resting.map(n=>[n.itemId,n]));
      wait.innerHTML=error+(catalogReady?(waitingProducts.length?waitingProducts.map(p=>{const n=readyMap.get(p.id),available=stock(p);return '<article class="mk-row'+(!available?" sold":"")+'" data-product-id="'+E(p.id)+'"><button class="td-opener mk-thumb-button" type="button" aria-label="Подробнее: '+name(p)+'">'+rowPhoto(p)+'</button><div class="mk-row-info"><span class="mk-category">'+E(p.categoryName||"")+'</span><button class="td-opener mk-name" type="button">'+name(p)+'</button><span class="mk-stock'+(available?' available':'')+'">'+(available?'Снова в наличии':'Ждём поступления · Нет в наличии')+'</span><div class="mk-row-end">'+(available?'<button class="mk-button" data-mk-move="'+E(p.id)+'"'+(api.checkoutBusy()?' disabled':'')+'>В корзину</button>':'<strong>'+E(api.price(p.price))+'</strong>')+'<button class="mk-trash" type="button" '+(n?'data-mk-dismiss="'+E(n.id)+'"':'data-mk-unwait="'+E(p.id)+'"')+' aria-label="Убрать из листа ожидания: '+name(p)+'"'+(busy?' disabled':'')+'>'+svg("trash")+'</button></div></div></article>'}).join(""):status==="ready"?'<div class="mk-state"><h3>Лист ожидания пуст</h3><p>Сохраните товары, которых пока нет в наличии.</p><button class="mk-button" data-mk-route="home">В каталог</button></div>':''):'<div class="mk-state">Проверяем наличие… <button data-mk-catalog-retry class="mk-link">Обновить</button></div>');
      const notes=customer?.notifications||[];
      inbox.innerHTML=error+(notes.length?notes.map(n=>{const p=map.get(n.itemId),valid=catalogReady&&Boolean(p);return '<button class="mk-event" type="button" data-mk-note="'+E(n.id)+'"'+(!valid?' disabled':'')+' aria-label="'+E((n.kind==="restock"?"Снова в наличии: ":"Новинка в Тыбе: ")+n.name)+'">'+rowPhoto(p)+'<div><span class="mk-category">'+(n.kind==="restock"?(n.availableNow?"Снова в наличии":"Поступление товара"):"Новинка в Тыбе")+'</span><strong>'+E(p?.name||n.name)+'</strong>'+(!valid?'<small>Товар пока недоступен</small>':'')+'</div>'+svg("arrow")+'</button>'}).join(""):status==="ready"?'<div class="mk-state">Событий пока нет.</div>':'');
      if(route==="events")inbox.setAttribute("aria-busy",String(busy||status==="loading"));
    }
    function updateAll(){api.repaint();render();api.refreshDetail()}
    function failure(error){if(error?.status===401||error?.code==="invalid_init_data"){customer=null;status="guest"}else status="error";}
    function errorText(e){return e?.status===401?"Откройте магазин заново через Telegram.":e?.code==="item_available"?"Товар уже в наличии.":e?.code==="limit_reached"?"Достигнут лимит списка.":e?.code==="item_not_found"?"Товар больше недоступен.":"Не удалось сохранить изменение. Попробуйте снова."}
    async function sync(readEvents=false){
      if(!client.hasAuthorization()){if(status!=="guest"||customer){customer=null;status="guest";updateAll()}return;}
      if(busy){queued=true;return false;}if(inFlight){queued=queued||readEvents;return inFlight;}
      const token=++attempt;inFlight=(async()=>{
        try{const s=await client.request("state");
          if(token!==attempt)return;customer=s;status="ready";
          if((readEvents||route==="events")&&s.unreadCount){customer=await client.request("readAll")}
        }catch(e){failure(e)}
        finally{if(token===attempt){inFlight=null;updateAll();if(queued){queued=false;void sync(route==="events")}}}
      })();
      return inFlight;
    }
    async function mutate(action,id,enabled){
      if(!client.hasAuthorization()||status==="guest"){feedback("Откройте магазин из Telegram.");return false}
      if(status!=="ready"||inFlight||busy){if(status==="error")void sync(route==="events");feedback(status==="error"?"Обновляем данные, повторите действие.":"Подождите, проверяем данные.");return false}
      busy=true;render();let ok=false;
      try{customer=await client.request(action,{id,enabled});status="ready";ok=true}
      catch(e){failure(e);feedback(errorText(e));if(e?.status===409||e?.status===404){void api.refreshCatalog();}}
      finally{busy=false;updateAll();if((queued||status==="error")&&client.hasAuthorization()){queued=false;void sync(route==="events")}}
      return ok;
    }
    function instantScroll(x,y){const old=document.documentElement.style.scrollBehavior;document.documentElement.style.scrollBehavior="auto";scrollTo(x,y);document.documentElement.style.scrollBehavior=old}
    function show(p,t="basket",fromHistory=false){
      const here=routeKey();scrolls.set(here,window.scrollY);clearTimeout(timer);toast.hidden=true;toast.textContent="";
      if(p==="events"&&route!=="events"){previous=route;previousTab=tab}
      route=p;tab=t;
      for(const [name,node] of Object.entries(pages))node.hidden=name!==route;
      q(".site-footer").hidden=route!=="home";
      cartBody.hidden=tab!=="basket";waitBody.hidden=tab!=="wait";
      qa("[data-mk-tab]").forEach(b=>{const on=b.dataset.mkTab===tab;b.setAttribute("aria-selected",String(on));b.classList.toggle("selected",on)});
      nav.querySelectorAll("[data-mk-route]").forEach(b=>{const on=b.dataset.mkRoute===route;b.classList.toggle("active",on);if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});
      if(!fromHistory&&here!==routeKey()){try{history.pushState({taibaMarket:true,route,tab},"",location.href)}catch(_){}}
      render();instantScroll(0,scrolls.get(routeKey())||0);
      window.TAIBA_PANEL_GESTURE?.("market",route!=="home");
      if(route==="events"){void api.refreshCatalog();void sync(true);}
      else if(route!=="home"&&status==="error")void sync();
      const bb=window.Telegram?.WebApp?.BackButton;try{if(route==="home")bb?.hide();else bb?.show()}catch(_){}
    }
    function focusReturn(){if(route==="home")bell.focus({preventScroll:true});else nav.querySelector("[aria-current=page]")?.focus({preventScroll:true})}function closeEvents(){if(route!=="events")return;show(previous,previousTab,true);try{history.replaceState({taibaMarket:true,route,tab},"",location.href)}catch(_){}focusReturn()}
    function closeOrBack(){const sheet=q("#item-detail");if(sheet.open){sheet.close();return}if(route==="events"){closeEvents();return}if(route!=="home")show("home");}
    try{history.replaceState({taibaMarket:true,route,tab},"",location.href)}catch(_){}
    window.addEventListener("popstate",e=>{const sheet=q("#item-detail");if(sheet.open)sheet.close();const leaving=route==="events",s=e.state;show(s?.taibaMarket&&pages[s.route]?s.route:"home",s?.tab==="wait"?"wait":"basket",true);if(leaving&&route!=="events")focusReturn()});
    const bb=window.Telegram?.WebApp?.BackButton;try{bb?.onClick(closeOrBack)}catch(_){}
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!q("#item-detail").open&&route==="events"){e.preventDefault();closeEvents()}});
    document.addEventListener("click",async e=>{
      const b=e.target.closest("button");if(!b||b.disabled)return;const ds=b.dataset;
      if(ds.mkRoute){e.preventDefault();if(ds.mkRoute==="wait")show("cart","wait");else show(ds.mkRoute);return}
      if(ds.mkTab){show("cart",ds.mkTab);return}
      if("mkClose" in ds){closeEvents();return}
      if("mkRetry" in ds){void sync(route==="events");return}
      if("mkCatalogRetry" in ds){void api.refreshCatalog();return}
      if(ds.mkFavorite){const yes=loved(ds.mkFavorite);if(await mutate("favorite",ds.mkFavorite,!yes))feedback(yes?"Убрано из избранного":"Сохранено в избранном");return}
      if(ds.mkWait){if(api.mode()!=="request"){feedback("Лист ожидания временно недоступен.");return}if(await mutate("wait",ds.mkWait,true))feedback("Добавлено в лист ожидания");return}
      if(ds.mkUnwait){if(await mutate("wait",ds.mkUnwait,false))feedback("Убрано из листа ожидания");return}
      if(ds.mkDismiss){markHandled(ds.mkDismiss);render();return}
      if(ds.mkMove){const p=productMap().get(ds.mkMove);if(!stock(p)||api.checkoutBusy())return;const before=api.quantity(p.id);api.change(p.id,before+1);if(api.quantity(p.id)>before){(customer?.notifications||[]).filter(n=>n.itemId===p.id&&n.kind==="restock").forEach(n=>markHandled(n.id));render();feedback("Добавлено в корзину");}return}
      if(ds.mkNote){const id=ds.mkNote;await api.refreshCatalog();const n=customer?.notifications.find(x=>x.id===id);if(n&&route==="events")fullDetail(productMap().get(n.itemId),inbox);return}
      if(ds.mkMoveUnavailable){const id=ds.mkMoveUnavailable,p=productMap().get(id);if(api.checkoutBusy()||api.mode()!=="request"||!isUnavailable(p))return;if(watched(id)||await mutate("wait",id,true)){// Only after the server confirms the waiting subscription.
          api.change(id,0);show("cart","wait");}return;}
    });
    window.addEventListener("online",()=>void sync(route==="events"));
    document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void sync(route==="events")});
    window.addEventListener("pageshow",e=>{if(e.persisted)void sync(route==="events")});
    const tg=window.Telegram?.WebApp;try{if(tg?.isVersionAtLeast?.("8.0"))tg.onEvent?.("activated",()=>void sync(route==="events"))}catch(_){}
    function start(){show("home","basket",true);void sync()}
    return {start,render,heart,waitControl,detailControls,isUnavailable,watched,show,closeCart:()=>show("home"),route:()=>route,svg};
  };
})();