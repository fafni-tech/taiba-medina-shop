(function(root){
  "use strict";
  function buildDraft({items,address,currency,formatMoney,recipient,preview=false}){
    const cleanAddress=String(address||"").trim();
    if(!cleanAddress||!Array.isArray(items)||!items.length) return null;
    let sum=0, unknown=false;
    const details=items.map((line,index)=>{
      const name=String(line.name||"Товар").replace(/[\r\n]+/g," ").trim();
      const q=Number(line.quantity);
      if(!Number.isSafeInteger(q)||q<1) throw Error("Некорректное количество");
      if(!Number.isFinite(line.price)){unknown=true;return (index+1)+". "+name+" — "+q+" шт. (цена по запросу)";}
      sum+=line.price*q;
      return (index+1)+". "+name+" — "+q+" шт. × "+formatMoney(line.price)+" = "+formatMoney(line.price*q);
    });
    const total=unknown ? (sum?formatMoney(sum)+" + уточнить":"Уточнить"):formatMoney(sum);
    const text=[preview?"ДЕМО — не реальный заказ":"Здравствуйте! Хочу оформить заказ в магазине Тыба.","","Валюта: "+currency,"",...details,"","Итого: "+total,"","Адрес доставки: "+cleanAddress].join("\n");
    const url="https://t.me/"+recipient+"?text="+encodeURIComponent(text);
    const tooLong=Array.from(text).length>3500||url.length>16000;
    return {text,url,tooLong,total};
  }
  const ORDER_ENDPOINT = "https://taiba-bot.msahbanov275.workers.dev/orders";
  const REQUEST_STORAGE = "taiba-order-request-ids-v1";
  const MAX_DISTINCT = 10;
  let requests = new Map();

  function orderError(code) {
    return Object.assign(new Error(code), {code});
  }

  function orderPayload({items,address,currency}) {
    const cleanAddress = String(address || "").trim();
    if (!cleanAddress || cleanAddress.length > 500 ||
        !Array.isArray(items) || items.length < 1 || items.length > MAX_DISTINCT ||
        !["RUB","SAR"].includes(currency)) throw orderError("invalid_order");
    const ids = new Set();
    const lines = items.map(item => {
      if (typeof item.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(item.id) ||
          ids.has(item.id) || !Number.isSafeInteger(item.quantity) ||
          item.quantity < 1 || item.quantity > 999 ||
          !Number.isFinite(item.price) || item.price < 0 || item.price > 99999999.99 || Math.abs(Math.round(item.price * 100) / 100 - item.price) >= 0.00000001)
        throw orderError("invalid_order");
      ids.add(item.id);
      return {id:item.id,quantity:item.quantity,unitPriceRub:item.price};
    }).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    return {items:lines,address:cleanAddress,currency};
  }

  function restoreRequests() {
    try {
      const saved = JSON.parse(root.localStorage.getItem(REQUEST_STORAGE) || "[]");
      if (Array.isArray(saved)) {
        for (const entry of saved) {
          if (Array.isArray(entry) && /^[a-f0-9]{64}$/.test(entry[0]) && /^[0-9a-f-]{36}$/i.test(entry[1]))
            requests.set(entry[0],entry[1]);
        }
      }
    } catch (_) { /* Continue in memory when persistent storage is unavailable. */ }
  }
  function persistRequests() {
    try { root.localStorage.setItem(REQUEST_STORAGE,JSON.stringify(Array.from(requests.entries()))); } catch (_) {}
  }

  async function prepareOrder(input,initData,expectedMode="test") {
    if (!["test","request"].includes(expectedMode)) throw orderError("mode_changed");
    if (typeof initData !== "string" || !initData.trim()) throw orderError("invalid_init_data");
    const payload = orderPayload(input);
    if (!root.crypto || !root.crypto.subtle || !root.crypto.randomUUID) throw orderError("unsafe_context");
    // Store only a digest and a random identifier, never the address or Telegram
    // authentication string. Retrying the same checkout after reload reuses the ID.
    // Preserve idempotency for existing test-mode retries; request mode is a
    // distinct semantic intent and must never replay a test submission.
    const fingerprint = (expectedMode === "request" ? "request:" : "") + JSON.stringify(payload);
    const bytes = await root.crypto.subtle.digest("SHA-256",new TextEncoder().encode(fingerprint));
    const key = Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,"0")).join("");
    restoreRequests();
    let requestId = requests.get(key);
    if (!requestId) {
      requestId = root.crypto.randomUUID();
      requests.set(key,requestId);
      // Do not indefinitely accumulate inactive request fingerprints.
      while (requests.size > 32) requests.delete(requests.keys().next().value);
      persistRequests();
    }
    return {key, expectedMode, body:{initData,requestId,expectedMode,...payload}};
  }

  function completeOrder(attempt) {
    if (requests.get(attempt.key) === attempt.body.requestId) requests.delete(attempt.key);
    persistRequests();
  }

  async function submitOrder(attempt) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(),25000);
    try {
      const response = await root.fetch(ORDER_ENDPOINT,{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(attempt.body),
        mode:"cors",credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",signal:controller.signal
      });
      const data = await response.json().catch(()=>null);
      if (!response.ok) throw orderError(data && typeof data.error === "string" ? data.error : "orders_unavailable");
      if ((response.status !== 200 && response.status !== 201) || !data || data.ok !== true ||
          !["sent","pending","partial"].includes(data.notification) ||
          !["string","number"].includes(typeof data.orderId) || !String(data.orderId).trim() ||
          !["request","test"].includes(data.mode) || !["string","number"].includes(typeof data.orderNumber) || !String(data.orderNumber).trim() ||
          typeof data.hasDemoItems !== "boolean" || data.paymentTaken !== false ||
          data.test !== (data.mode === "test") || data.requiresConfirmation !== (data.mode === "request") ||
          (data.mode === "request" && data.hasDemoItems !== false) ||
          !Number.isFinite(data.totalRub) || data.totalRub < 0 || data.currency !== attempt.body.currency)
        throw orderError("unconfirmed_order");
      if (data.mode !== attempt.expectedMode) throw orderError("mode_changed");
      return data;
    } catch (error) {
      if (error && error.code && typeof error.code === "string") throw error;
      throw orderError("network_error");
    } finally { clearTimeout(timer); }
  }

  const api={buildDraft,orderPayload,prepareOrder,submitOrder,completeOrder};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.TAIBA_ORDER_TRANSFER=api;
})(typeof window==="undefined"?globalThis:window);
