/* Public catalogue adapter. Does not send Telegram identity, cookies or credentials. */
(function(root) {
  "use strict";
  const worker = "https://taiba-bot.msahbanov275.workers.dev";
  const pages = "https://fafni-tech.github.io";
  const legacyPhotos = new Set(["accessory-01.jpg","accessory-02.jpg","accessory-03.jpg","bukhury-01.jpg","bukhury-02.jpg","bukhury-03.jpg","bukhury-04.jpg","perfume-01.jpg","perfume-02.jpg","perfume-03.jpg","perfume-04.jpg","perfume-05.jpg"]);
  const localRoot = (()=>{try{const url=new URL("assets/catalog/",root.document?.currentScript?.src||root.location?.href);return /^https?:$/.test(url.protocol)&&(!root.location?.origin||url.origin===root.location.origin)?url:null;}catch(_){return null;}})();
  function invalid() { throw new Error("Некорректный ответ каталога"); }
  function plain(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
  function id(value) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) invalid();
    return value;
  }
  function name(value) {
    if (typeof value !== "string" || !value.trim()) invalid();
    return value.trim();
  }
  function optional(value) { return typeof value === "string" ? value : ""; }
  function photo(value) {
    if (typeof value !== "string" || !value) return "";
    try {
      const u = new URL(value);
      if (u.username || u.password || u.hash) return "";
      if (u.origin === worker && /^\/photo\/[a-zA-Z0-9_-]{1,150}$/.test(u.pathname) &&
          [...u.searchParams.keys()].every(k => k === "v")) return u.href;
      if (u.origin === worker && /^\/gallery-photo\/[0-9a-f]{16}$/.test(u.pathname) && /^\?v=[0-9a-f]{16}$/.test(u.search)) return u.href;
      // Existing GitHub-hosted photo references map to their exact bundled copy.
      // Accept current-origin static photo URLs only for known included filenames.
      if(u.origin===pages && /^\/taiba-medina-shop\/assets\/catalog\/[a-zA-Z0-9._-]+\.(?:jpe?g|png|webp|avif)$/i.test(u.pathname)&&!u.search){
        const file=u.pathname.split("/").pop();
        return localRoot&&legacyPhotos.has(file)?new URL(file,localRoot).href:u.href;
      }
      if(localRoot&&u.origin===localRoot.origin&&!u.search&&u.pathname.startsWith(localRoot.pathname)){
        const file=u.pathname.slice(localRoot.pathname.length);
        if(legacyPhotos.has(file)&&u.pathname===localRoot.pathname+file)return u.href;
      }
    } catch (_) { /* Invalid photo should not hide other catalogue items. */ }
    return "";
  }
  function parse(payload) {
    if (!plain(payload) || !Array.isArray(payload.categories)) invalid();
    const categoryIds = new Set(), productIds = new Set();
    return payload.categories.map(c => {
      if (!plain(c) || !Array.isArray(c.items)) invalid();
      const key = id(c.id);
      if (categoryIds.has(key)) invalid();
      categoryIds.add(key);
      return {id:key, name:name(c.name), description:optional(c.description), symbol:optional(c.symbol),
        items:c.items.map(p => {
          if (!plain(p)) invalid();
          const key = id(p.id);
          if (productIds.has(key) || !Number.isFinite(p.price) || p.price < 0 ||
              p.price > Number.MAX_SAFE_INTEGER / 100 || typeof p.available !== "boolean") invalid();
          productIds.add(key);
          return {id:key, name:name(p.name), description:optional(p.description), price:p.price,
            image:photo(p.image), images:[...new Set([p.image,...(Array.isArray(p.images)?p.images.slice(0,10):[])].map(photo).filter(Boolean))].slice(0,5), imageAlt:optional(p.imageAlt) || optional(p.alt), available:p.available,
            orderable:p.orderable === true, demo:p.demo === true};
        })
      };
    });
  }
  async function read(signal) {
    const response = await fetch(worker + "/catalog", {method:"GET", credentials:"omit",
      mode:"cors", redirect:"error", cache:"no-store", referrerPolicy:"no-referrer", signal});
    if (!response.ok) throw new Error("Каталог временно недоступен");
    const payload = await response.json();
    return {categories:parse(payload),ordersMode:["request","test"].includes(payload.ordersMode) ? payload.ordersMode : "disabled"};
  }
  root.TAIBA_CATALOG_API = Object.freeze({read, parse});
})(typeof window !== "undefined" ? window : globalThis);
