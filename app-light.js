(function () {
  "use strict";

  const PREVIEW_ONLY = true;
  const CART_STORAGE_KEY = "taiba-preview-cart-v1";
  const CURRENCY_STORAGE_KEY = "taiba-preview-currency-v1";
  const catalogRoot = document.getElementById("catalog-grid");
  const catalogDialog = document.getElementById("catalog-dialog");
  const catalogDialogTitle = document.getElementById("catalog-dialog-title");
  const catalogDialogDescription = document.getElementById("catalog-dialog-description");
  const catalogDialogProducts = document.getElementById("catalog-dialog-products");
  const catalogDialogClose = document.getElementById("catalog-dialog-close");
  const orderItems = document.getElementById("order-items");
  const deliveryAddress = document.getElementById("delivery-address");
  const orderTotal = document.getElementById("order-total");
  const sendOrder = document.getElementById("send-order");
  const mobileCartCount = document.getElementById("mobile-cart-count");
  const mobileCartTotal = document.getElementById("mobile-cart-total");
  const mobileCartButton = document.getElementById("mobile-cart-button");
  const mobileCartClose = document.getElementById("mobile-order-close");
  const desktopCartToggle = document.getElementById("desktop-cart-toggle");
  const desktopCartCount = document.getElementById("desktop-cart-count");
  const orderPanel = document.getElementById("order");
  const galleryDialogs = document.querySelectorAll("[data-gallery-dialog]");
  let activeCategoryId = null;
  const RUB_PER_SAR = 81.904 / 3.75;
  const moneyFormats = {
    RUB: new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: "RUB",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }),
    SAR: new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: "SAR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })
  };

  let activeCurrency = "RUB";
  try {
    const savedCurrency = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    if (savedCurrency === "SAR" || savedCurrency === "RUB") activeCurrency = savedCurrency;
  } catch (error) {
    // Валюта будет переключаться в памяти, если хранилище недоступно.
  }

  function formatMoney(amount) {
    if (!Number.isFinite(amount)) return "Цена уточняется";
    const value = activeCurrency === "SAR" ? amount / RUB_PER_SAR : amount;
    return moneyFormats[activeCurrency].format(value);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[character];
    });
  }

  let liveCategories = [];
  let catalogStatus = "loading";
  let pendingRequest = null;
  let refreshTimer;
  let snapshotKey = null;
  function catalogCategories() { return liveCategories; }

  function allProducts() {
    return catalogCategories().reduce(function (products, category) {
      const items = category && Array.isArray(category.items) ? category.items : [];
      return products.concat(items.filter(function (item) {
        return item && typeof item.id === "string";
      }).map(function (item) {
        return Object.assign({ categoryName: category.name }, item);
      }));
    }, []);
  }

  function loadCart() {
    try {
      const saved = window.localStorage.getItem(CART_STORAGE_KEY);
      if (!saved) return new Map();

      const entries = JSON.parse(saved);
      if (!Array.isArray(entries)) throw new Error("Корзина должна быть списком");

      const restored = new Map();
      entries.forEach(function (entry) {
        if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" ||
            !Number.isSafeInteger(entry[1]) || entry[1] < 1 || entry[1] > 999 || restored.has(entry[0])) {
          throw new Error("Некорректная позиция корзины");
        }
        restored.set(entry[0], entry[1]);
      });
      return restored;
    } catch (error) {
      try {
        window.localStorage.removeItem(CART_STORAGE_KEY);
      } catch (storageError) {
        // Корзина продолжит работать в памяти, если хранилище недоступно.
      }
      return new Map();
    }
  }

  const cart = loadCart();

  function saveCart() {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(Array.from(cart.entries())));
    } catch (error) {
      // Корзина продолжит работать в памяти, если хранилище недоступно.
    }
  }

  function positionLabel(count) {
    const lastTwo = count % 100;
    const last = count % 10;
    if (lastTwo >= 11 && lastTwo <= 14) return count + " позиций";
    if (last === 1) return count + " позиция";
    if (last >= 2 && last <= 4) return count + " позиции";
    return count + " позиций";
  }

  function renderProductCards(items, categorySymbol) {
    return items.map(function (item) {
      const itemId = escapeHtml(item.id || "");
      const itemName = escapeHtml(item.name || "Товар");
      const price = formatMoney(item.price);
      const quantity = cart.get(item.id) || 0;
      const image = item.image
        ? '<img class="product-image" crossorigin="anonymous" referrerpolicy="no-referrer" src="' + escapeHtml(item.image) + '" alt="' + escapeHtml(item.imageAlt || item.name || "Товар") + '" loading="lazy">'
        : '<div class="product-image product-image-placeholder" aria-hidden="true">' + escapeHtml(categorySymbol || "✧") + '</div>';
      const controls = !item.available ? '<span class="product-availability">Нет в наличии</span>' : quantity
        ? '<div class="product-stepper" aria-label="Количество товара в корзине">' +
          '<button class="product-step-button" type="button" data-catalog-decrease="' + itemId + '" aria-label="Уменьшить количество: ' + itemName + '">−</button>' +
          '<span class="product-step-count" aria-live="polite">' + quantity + '</span>' +
          '<button class="product-step-button" type="button" data-add="' + itemId + '" aria-label="Добавить ещё: ' + itemName + '">+</button>' +
          '</div>'
        : '<button class="add-button" type="button" data-add="' + itemId + '" aria-label="Добавить в корзину: ' + itemName + '">В корзину <span aria-hidden="true">+</span></button>';
      return '<article class="product-card" data-product-id="' + itemId + '">' +
        '<div class="product-photo">' + image + '</div>' +
        '<div class="product-details"><h4>' + itemName + '</h4>' +
        (item.description ? '<p>' + escapeHtml(item.description) + '</p>' : "") +
        '<div class="product-buy"><strong>' + price + '</strong>' + controls + '</div></div>' +
        '</article>';
    }).join("");
  }

  function renderCategoryProducts(categoryId) {
    const category = catalogCategories().find(function (entry) { return entry.id === categoryId; });
    if (!category) return;

    activeCategoryId = category.id;
    catalogDialog.dataset.category = category.id;
    const items = Array.isArray(category.items) ? category.items : [];
    catalogDialogTitle.textContent = category.name || "Каталог";
    catalogDialogDescription.textContent = category.description || "Выберите товары для заказа.";
    catalogDialogProducts.innerHTML = items.length
      ? renderProductCards(items, category.symbol)
      : '<p class="category-empty">В этом разделе пока нет товаров. Напишите нам в Telegram, чтобы узнать наличие.</p>';
  }


  let activeFilterId = "";
  let searchText = "";
  const filterRoot = document.getElementById("catalog-filters");
  const searchField = document.getElementById("catalog-search");
  const resultCount = document.getElementById("catalog-count");

  function normalizeSearch(value) {
    return String(value || "").normalize("NFKC").toLocaleLowerCase("ru").replace(/ё/g, "е").trim();
  }

  function renderFilters() {
    const hasData = catalogStatus === "ready";
    searchField.disabled = !hasData;
    if (!hasData) { filterRoot.replaceChildren(); return; }
    const categories = catalogCategories();
    if (activeFilterId && !categories.some(category => category.id === activeFilterId)) activeFilterId = "";
    const filters = [{id:"", name:"Все товары"}].concat(categories);
    filterRoot.innerHTML = filters.map(function(category) {
      return '<button class="catalog-filter" type="button" data-filter="' + escapeHtml(category.id) +
        '" aria-pressed="' + (activeFilterId === category.id) + '">' + escapeHtml(category.name) + '</button>';
    }).join("");
  }

  function renderCatalog() {
    if (catalogStatus !== "ready") {
      resultCount.textContent = "";
      catalogRoot.setAttribute("aria-busy", String(catalogStatus === "loading"));
      catalogRoot.innerHTML = catalogStatus === "loading"
        ? '<p class="catalog-loading">Загружаем каталог…</p>'
        : '<div class="catalog-empty"><h3>Не удалось загрузить товары</h3><p>Проверьте подключение и попробуйте ещё раз.</p><button type="button" data-retry-catalog>Повторить</button></div>';
      return;
    }
    catalogRoot.setAttribute("aria-busy", "false");
    const categories = catalogCategories();
    const tokens = normalizeSearch(searchText).split(/\s+/).filter(Boolean);
    let count = 0;
    let markup = "";
    categories.forEach(function(category) {
      if (activeFilterId && category.id !== activeFilterId) return;
      const items = (Array.isArray(category.items) ? category.items : []).filter(function(item) {
        const text = normalizeSearch([item.name, item.description, category.name].join(" "));
        return tokens.every(token => text.includes(token));
      });
      count += items.length;
      markup += renderProductCards(items, category.symbol);
    });
    resultCount.textContent = positionLabel(count);
    if (!markup && !searchText.trim() && (!activeFilterId || !categories.find(c => c.id === activeFilterId)?.items.length)) {
      catalogRoot.innerHTML = '<div class="catalog-empty"><h3>' + (activeFilterId ? 'В этой категории пока нет товаров' : 'В каталоге пока нет товаров') + '</h3></div>';
      return;
    }
    catalogRoot.innerHTML = markup || '<div class="catalog-empty"><h3>Товары не найдены</h3><p>Выберите другую категорию или измените запрос.</p><button type="button" data-reset-filter>Показать все товары</button></div>';
  }

  filterRoot.addEventListener("click", function(event) {
    const btn = event.target.closest("[data-filter]");
    if (!btn) return;
    activeFilterId = btn.getAttribute("data-filter");
    filterRoot.querySelectorAll("[data-filter]").forEach(function(button) {
      button.setAttribute("aria-pressed", button.getAttribute("data-filter") === activeFilterId ? "true" : "false");
    });
    renderCatalog();
  });
  searchField.addEventListener("input", function() { searchText = searchField.value; renderCatalog(); });
  catalogRoot.addEventListener("click", function(event) {
    if (event.target.closest("[data-retry-catalog]")) { refreshCatalog(); return; }
    if (event.target.closest("[data-reset-filter]")) {
      activeFilterId = ""; searchText = ""; searchField.value = ""; renderFilters(); renderCatalog(); return;
    }
    const add = event.target.closest("[data-add]");
    const minus = event.target.closest("[data-catalog-decrease]");
    if (add) {
      const id = add.getAttribute("data-add");
      updateCart(id, (cart.get(id) || 0) + 1);
    } else if (minus) {
      const id = minus.getAttribute("data-catalog-decrease");
      updateCart(id, (cart.get(id) || 0) - 1);
    }
  });

  function renderOrder() {
    if (catalogStatus !== "ready") {
      // No authoritative product list yet. Do NOT prune or save the stored cart here.
      const waiting = catalogStatus === "loading";
      orderItems.innerHTML = waiting ? '<li class="order-empty">Проверяем товары корзины…</li>'
        : '<li class="order-empty">Не удалось проверить товары. Корзина сохранена. <button type="button" class="quantity-button" data-retry-catalog>Повторить</button></li>';
      orderTotal.textContent = waiting ? "Проверяем цены…" : "Цены пока недоступны";
      mobileCartCount.textContent = "Корзина";
      mobileCartTotal.textContent = "";
      desktopCartCount.textContent = "…";
      sendOrder.dataset.orderDraft = ""; sendOrder.dataset.telegramUrl = "";
      sendOrder.href = "#order"; sendOrder.setAttribute("aria-disabled", "true"); sendOrder.classList.add("is-disabled");
      sendOrder.title = "Каталог пока недоступен";
      return;
    }
    const products = allProducts();
    const productById = new Map(products.map(function (product) { return [product.id, product]; }));
    let count = 0;
    let total = 0;
    let hasUnknownPrice = false;
    let removedStaleEntry = false;
    const lines = [];

    cart.forEach(function (quantity, productId) {
      const product = productById.get(productId);
      if (!product || !product.available) {
        cart.delete(productId);
        removedStaleEntry = true;
        return;
      }

      count += quantity;
      const lineTotal = Number.isFinite(product.price) ? product.price * quantity : null;
      if (lineTotal === null) hasUnknownPrice = true;
      else total += lineTotal;

      const safeId = escapeHtml(product.id);
      const safeName = escapeHtml(product.name || "Товар");
      lines.push('<li class="order-line">' +
        '<div class="order-line-info"><span class="order-line-name">' + safeName + '</span>' +
        '<span class="order-line-price">' + (lineTotal === null ? "Цена уточняется" : formatMoney(lineTotal)) + '</span></div>' +
        '<div class="order-line-controls">' +
        '<button class="quantity-button" type="button" data-decrease="' + safeId + '" aria-label="Уменьшить количество: ' + safeName + '">−</button>' +
        '<span class="order-quantity" aria-label="Количество">' + quantity + '</span>' +
        '<button class="quantity-button" type="button" data-increase="' + safeId + '" aria-label="Увеличить количество: ' + safeName + '">+</button>' +
        '<button class="remove-button" type="button" data-remove="' + safeId + '" aria-label="Удалить ' + safeName + '">Удалить</button>' +
        '</div></li>');
    });

    if (removedStaleEntry) saveCart();
    orderItems.innerHTML = lines.length ? lines.join("") : '<li class="order-empty">Пока ничего нет. Добавьте товары из каталога.</li>';

    const totalLabel = hasUnknownPrice
      ? (total ? formatMoney(total) + " + уточнить" : "Уточним в Telegram")
      : formatMoney(total);
    orderTotal.textContent = count ? totalLabel : "Добавьте товары";
    mobileCartCount.textContent = positionLabel(count);
    mobileCartTotal.textContent = totalLabel;
    desktopCartCount.textContent = String(count);

    const draft = window.TAIBA_ORDER_TRANSFER.buildDraft({
      items:Array.from(cart.entries()).map(([id,quantity])=>({...productById.get(id),quantity})),
      address:deliveryAddress.value, currency:activeCurrency, formatMoney, recipient:"VOP_Q", preview:PREVIEW_ONLY
    });
    sendOrder.dataset.orderDraft = draft ? draft.text : "";
    sendOrder.dataset.telegramUrl = draft && !draft.tooLong ? draft.url : "";
    if (!draft || draft.tooLong || PREVIEW_ONLY) {
      sendOrder.classList.add("is-disabled");
      sendOrder.setAttribute("aria-disabled","true");
      sendOrder.href="#order";
      sendOrder.title=draft && draft.tooLong ? "Заказ слишком длинный; оформите его частями." : "Предпросмотр: отправка отключена";
      return;
    }
    sendOrder.classList.remove("is-disabled");
    sendOrder.removeAttribute("aria-disabled");
    sendOrder.title="";
    sendOrder.href=draft.url;

  }

  function updateCart(productId, quantity) {
    if (catalogStatus !== "ready" || !allProducts().some(item => item.id === productId && item.available)) return;
    if (quantity <= 0) cart.delete(productId);
    else cart.set(productId, Math.min(quantity, 999));
    saveCart();
    renderCatalog();
    renderOrder();
    if (catalogDialog.open && activeCategoryId) renderCategoryProducts(activeCategoryId);
  }

  catalogRoot.addEventListener("click", function (event) {
    const button = event.target.closest("[data-open-category]");
    if (!button) return;
    renderCategoryProducts(button.getAttribute("data-open-category"));
    if (typeof catalogDialog.showModal === "function") catalogDialog.showModal();
  });

  catalogRoot.addEventListener("keydown", function (event) {
    const categoryCard = event.target.closest("[data-open-category]");
    if (!categoryCard || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    renderCategoryProducts(categoryCard.getAttribute("data-open-category"));
    if (typeof catalogDialog.showModal === "function") catalogDialog.showModal();
  });

  catalogDialogProducts.addEventListener("click", function (event) {
    const addButton = event.target.closest("[data-add]");
    if (addButton) {
      const productId = addButton.getAttribute("data-add");
      updateCart(productId, (cart.get(productId) || 0) + 1);
      return;
    }

    const decreaseButton = event.target.closest("[data-catalog-decrease]");
    if (decreaseButton) {
      const productId = decreaseButton.getAttribute("data-catalog-decrease");
      updateCart(productId, (cart.get(productId) || 0) - 1);
    }
  });

  catalogDialogClose.addEventListener("click", function () { catalogDialog.close(); });
  catalogDialog.addEventListener("click", function (event) {
    if (event.target === catalogDialog) catalogDialog.close();
  });

  document.querySelectorAll("[data-currency]").forEach(function (button) {
    button.setAttribute("aria-pressed", button.getAttribute("data-currency") === activeCurrency ? "true" : "false");
    button.addEventListener("click", function () {
      activeCurrency = button.getAttribute("data-currency");
      try {
        window.localStorage.setItem(CURRENCY_STORAGE_KEY, activeCurrency);
      } catch (error) {
        // Переключатель продолжит работать в памяти, если хранилище недоступно.
      }
      document.querySelectorAll("[data-currency]").forEach(function (currencyButton) {
        currencyButton.setAttribute("aria-pressed", currencyButton.getAttribute("data-currency") === activeCurrency ? "true" : "false");
      });
      renderCatalog();
      renderOrder();
      if (catalogDialog.open && activeCategoryId) renderCategoryProducts(activeCategoryId);
    });
  });

  galleryDialogs.forEach(function (gallery) {
    const closeButton = gallery.querySelector(".gallery-close");
    if (closeButton) closeButton.addEventListener("click", function () { gallery.close(); });
    gallery.addEventListener("click", function (event) {
      if (event.target === gallery) gallery.close();
    });
  });

  orderItems.addEventListener("click", function (event) {
    if (event.target.closest("[data-retry-catalog]")) { refreshCatalog(); return; }
    const plus = event.target.closest("[data-increase]");
    const minus = event.target.closest("[data-decrease]");
    const remove = event.target.closest("[data-remove]");
    if (plus) {
      const productId = plus.getAttribute("data-increase");
      updateCart(productId, (cart.get(productId) || 0) + 1);
      return;
    }
    if (minus) {
      const productId = minus.getAttribute("data-decrease");
      updateCart(productId, (cart.get(productId) || 0) - 1);
      return;
    }
    if (remove) updateCart(remove.getAttribute("data-remove"), 0);
  });

  deliveryAddress.addEventListener("input", renderOrder);

  mobileCartButton.addEventListener("click", function () {
    const isOpen = !orderPanel.classList.contains("is-open");
    orderPanel.classList.toggle("is-open", isOpen);
    mobileCartButton.setAttribute("aria-expanded", isOpen ? "true" : "false");
  });

  mobileCartClose.addEventListener("click", function () {
    orderPanel.classList.remove("is-open");
    mobileCartButton.setAttribute("aria-expanded", "false");
    mobileCartButton.focus();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || !orderPanel.classList.contains("is-open")) return;
    orderPanel.classList.remove("is-open");
    mobileCartButton.setAttribute("aria-expanded", "false");
  });

  const desktopMedia = window.matchMedia("(min-width: 761px)");
  const backdrop = document.getElementById("desktop-cart-backdrop");
  function setDesktopCartOpen(isOpen) {
    orderPanel.classList.toggle("is-open", isOpen);
    desktopCartToggle.setAttribute("aria-expanded", String(isOpen));
    document.documentElement.classList.toggle("desktop-cart-open", isOpen);
    if (isOpen) {
      orderPanel.setAttribute("role", "dialog");
      orderPanel.setAttribute("aria-modal", "true");
      mobileCartClose.focus();
    } else {
      orderPanel.removeAttribute("role");
      orderPanel.removeAttribute("aria-modal");
    }
  }
  desktopCartToggle.addEventListener("click", function () {
    setDesktopCartOpen(!orderPanel.classList.contains("is-open"));
  });
  function closeDesktopCart() {
    if (!desktopMedia.matches) return;
    setDesktopCartOpen(false);
    desktopCartToggle.focus({preventScroll:true});
  }
  backdrop.addEventListener("click", closeDesktopCart);
  mobileCartClose.addEventListener("click", closeDesktopCart);
  document.addEventListener("keydown", function(event) {
    if (!desktopMedia.matches || !document.documentElement.classList.contains("desktop-cart-open")) return;
    if (event.key === "Escape") closeDesktopCart();
    if (event.key === "Tab") {
      const controls = Array.from(orderPanel.querySelectorAll('button:not([disabled]),textarea,a[href]:not([aria-disabled="true"])')).filter(el=>el.getClientRects().length);
      if (!controls.length) return;
      const first=controls[0], last=controls[controls.length-1];
      if (event.shiftKey && (document.activeElement===first || !orderPanel.contains(document.activeElement))) {event.preventDefault();last.focus();}
      else if (!event.shiftKey && (document.activeElement===last || !orderPanel.contains(document.activeElement))) {event.preventDefault();first.focus();}
    }
  });
  desktopMedia.addEventListener("change", function () {
    document.documentElement.classList.remove("desktop-cart-open");
    orderPanel.classList.remove("is-open");
    orderPanel.removeAttribute("role");
    orderPanel.removeAttribute("aria-modal");
    desktopCartToggle.setAttribute("aria-expanded", "false");
    mobileCartButton.setAttribute("aria-expanded", "false");
  });


  sendOrder.addEventListener("click", function (event) {
    if (sendOrder.getAttribute("aria-disabled") === "true") {
      event.preventDefault();
      document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
    }
  });

  function redrawCatalog() {
    renderFilters(); renderOrder(); renderCatalog();
    if (catalogDialog.open) {
      if (catalogStatus === "ready" && catalogCategories().some(c => c.id === activeCategoryId)) renderCategoryProducts(activeCategoryId);
      else catalogDialog.close();
    }
  }
  async function performRefresh() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      if (catalogStatus !== "ready") { catalogStatus = "loading"; redrawCatalog(); }
      const next = await window.TAIBA_CATALOG_API.read(controller.signal);
      const key = JSON.stringify(next);
      if (catalogStatus === "ready" && key === snapshotKey) return;
      liveCategories = next; snapshotKey = key; catalogStatus = "ready";
      redrawCatalog();
    } catch (_) {
      liveCategories = []; snapshotKey = null; catalogStatus = "error";
      redrawCatalog();
    } finally { clearTimeout(timeout); }
  }
  function refreshCatalog() {
    if (!pendingRequest) pendingRequest = performRefresh().finally(() => { pendingRequest = null; });
    return pendingRequest;
  }
  function scheduleRefresh() {
    if (document.visibilityState === "hidden") return;
    clearTimeout(refreshTimer); refreshTimer = setTimeout(refreshCatalog, 100);
  }
  document.addEventListener("visibilitychange", scheduleRefresh);
  window.addEventListener("pageshow", event => { if (event.persisted) scheduleRefresh(); });
  window.addEventListener("online", scheduleRefresh);
  const tg = window.Telegram && window.Telegram.WebApp;
  if (tg && typeof tg.isVersionAtLeast === "function" && tg.isVersionAtLeast("8.0") && typeof tg.onEvent === "function") {
    tg.onEvent("activated", scheduleRefresh);
  }
  refreshCatalog();
})();
