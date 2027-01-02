(function () {
  "use strict";

  const MAX_DISTINCT_PRODUCTS = 10;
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
  const openTelegramOrder = document.getElementById("open-telegram-order");
  const checkoutStatus = document.getElementById("checkout-status");
  const addressHint = document.getElementById("delivery-address-hint");
  const modeNotice = document.getElementById("checkout-mode-note");
  let checkoutBusy = false;
  let ordersMode = "disabled";
  let lastKnownProducts = new Map();
  let detail;

  function ordersEnabled() { return ordersMode === "request" || ordersMode === "test"; }
  function canOrderProduct(item) {
    return Boolean(item && item.available && item.orderable && (ordersMode !== "request" || !item.demo));
  }
  function cartProductAvailable(item) {
    return Boolean(item && item.available && (!ordersEnabled() || canOrderProduct(item)));
  }

  function telegramAuthorization() {
    const app = window.Telegram && window.Telegram.WebApp;
    return app && typeof app.initData === "string" && app.initData.trim() ? app.initData : "";
  }
  function setCheckoutNotice(message,kind="") {
    checkoutStatus.textContent = message;
    checkoutStatus.dataset.kind = kind;
  }
  function syncCheckoutControls(enabled,reason) {
    const inside = Boolean(telegramAuthorization());
    const enabledMode = ordersEnabled();
    const testingOrders = ordersMode === "test";
    sendOrder.hidden = enabledMode && !inside;
    openTelegramOrder.hidden = !enabledMode || inside;
    addressHint.textContent = !enabledMode ? "Приём заказов временно недоступен." :
      inside ? "Укажите адрес доставки." : "Для оформления заказа откройте магазин через меню бота в Telegram.";
    sendOrder.disabled = !enabledMode || !inside || !enabled || checkoutBusy;
    sendOrder.setAttribute("aria-disabled",String(sendOrder.disabled));
    sendOrder.classList.toggle("is-disabled",sendOrder.disabled);
    sendOrder.title = !enabledMode ? "Приём заказов временно недоступен" : reason || "";
    sendOrder.textContent = checkoutBusy ? "Отправляем…" : "Заказать";
    deliveryAddress.disabled = checkoutBusy;
    orderPanel.setAttribute("aria-busy",String(checkoutBusy));
    modeNotice.hidden = !testingOrders || catalogStatus !== "ready";
    if (testingOrders) {
      const demo = checkoutItems().some(item => item && item.demo);
      modeNotice.textContent = "Тестовая заявка." + (demo ? " В корзине есть демонстрационные товары." : "");
    } else modeNotice.textContent = "";
    document.querySelectorAll("[data-currency], #catalog-grid [data-add], #catalog-grid [data-catalog-decrease], #catalog-dialog-products [data-add], #catalog-dialog-products [data-catalog-decrease], #order-items button")
      .forEach(el => { el.disabled = checkoutBusy; });
  }
  const mobileCartCount = document.getElementById("mobile-cart-count");
  const mobileCartTotal = document.getElementById("mobile-cart-total");
  const mobileCartButton = document.getElementById("mobile-cart-button");
  const mobileCartClose = document.getElementById("mobile-order-close");
  const desktopCartToggle = document.getElementById("desktop-cart-toggle");
  const desktopCartCount = document.getElementById("desktop-cart-count");
  const orderPanel = document.getElementById("order");
  const galleryDialogs = document.querySelectorAll("[data-gallery-dialog]");
  const cartToast = document.getElementById("cart-toast");
  const catalogCartToast = document.getElementById("catalog-cart-toast");
  const cartLimitWarning = document.getElementById("cart-limit-warning");
  let toastTimer;
  let toastFrame;
  function showCartFull() {
    clearTimeout(toastTimer);
    cancelAnimationFrame(toastFrame);
    const toast = catalogDialog.open ? catalogCartToast : cartToast;
    [catalogCartToast, cartToast].forEach(el => { el.textContent = ""; el.classList.remove("is-visible"); });
    // The live region is mounted before interaction. Clear it for repeated
    // announcements, then briefly show the same message without shifting layout.
    toastFrame = requestAnimationFrame(() => {
      toast.textContent = "Корзина переполнена";
      toast.classList.add("is-visible");
      toastTimer = setTimeout(() => { toast.classList.remove("is-visible"); toast.textContent = ""; }, 2000);
    });
  }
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
      const controls = !cartProductAvailable(item) ? '<span class="product-availability">Нет в наличии</span>' : quantity
        ? '<div class="product-stepper" aria-label="Количество товара в корзине">' +
          '<button class="product-step-button" type="button" data-catalog-decrease="' + itemId + '" aria-label="Уменьшить количество: ' + itemName + '">−</button>' +
          '<span class="product-step-count" aria-live="polite">' + quantity + '</span>' +
          '<button class="product-step-button" type="button" data-add="' + itemId + '" aria-label="Добавить ещё: ' + itemName + '">+</button>' +
          '</div>'
        : '<button class="add-button" type="button" data-add="' + itemId + '" aria-label="Добавить в корзину: ' + itemName + '">В корзину <span aria-hidden="true">+</span></button>';
      return '<article class="product-card" data-product-id="' + itemId + '">' +
        '<div class="product-photo">' + image + '</div>' +
        '<div class="product-details"><h4><button type="button" class="td-opener" aria-haspopup="dialog" aria-label="Подробнее: ' + itemName + '">' + itemName + '</button></h4>' +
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

  function checkoutItems() {
    const products = new Map(allProducts().map(p => [p.id,p]));
    return Array.from(cart.entries()).map(([id,quantity]) => {
      const item = products.get(id);
      return canOrderProduct(item) ? {...item,quantity} : null;
    });
  }

  function renderOrder() {
    cartLimitWarning.hidden = true;
    if (catalogStatus !== "ready") {
      // No authoritative product list yet. Do NOT prune or save the stored cart here.
      const waiting = catalogStatus === "loading";
      orderItems.innerHTML = waiting ? '<li class="order-empty">Проверяем товары корзины…</li>'
        : '<li class="order-empty">Не удалось проверить товары. Корзина сохранена. <button type="button" class="quantity-button" data-retry-catalog>Повторить</button></li>';
      orderTotal.textContent = waiting ? "Проверяем цены…" : "Цены пока недоступны";
      mobileCartCount.textContent = positionLabel(cart.size);
      mobileCartTotal.textContent = "";
      desktopCartCount.textContent = String(cart.size);
      syncCheckoutControls(false,"Каталог пока недоступен");
      return;
    }
    const products = allProducts();
    products.forEach(p => lastKnownProducts.set(p.id,p));
    const productById = new Map(products.map(p => [p.id,p]));
    let total = 0;
    let hasUnavailable = false;
    const lines = [];
    cart.forEach(function (quantity,productId) {
      const current = productById.get(productId);
      const product = current || lastKnownProducts.get(productId);
      const available = Boolean(cartProductAvailable(current) && Number.isFinite(current.price));
      const safeId = escapeHtml(productId);
      const safeName = escapeHtml(product && product.name || "Недоступный товар");
      if (available) total += current.price * quantity;
      else hasUnavailable = true;
      const price = available ? formatMoney(current.price * quantity) : "Нет в наличии";
      lines.push('<li class="order-line">' +
        '<div class="order-line-info"><span class="order-line-name">' + safeName + '</span>' +
        '<span class="order-line-price">' + price + '</span></div>' +
        '<div class="order-line-controls">' +
        (available ? '<button class="quantity-button" type="button" data-decrease="' + safeId + '" aria-label="Уменьшить количество: ' + safeName + '">−</button>' : "") +
        '<span class="order-quantity" aria-label="Количество">' + quantity + '</span>' +
        (available ? '<button class="quantity-button" type="button" data-increase="' + safeId + '" aria-label="Увеличить количество: ' + safeName + '">+</button>' : "") +
        '<button class="remove-button" type="button" data-remove="' + safeId + '" aria-label="Удалить ' + safeName + '">Удалить</button>' +
        '</div></li>');
    });
    orderItems.innerHTML = lines.length ? lines.join("") : '<li class="order-empty">Пока ничего нет. Добавьте товары из каталога.</li>';
    const totalLabel = hasUnavailable ? "Уточните состав" : formatMoney(total);
    orderTotal.textContent = cart.size ? totalLabel : "Добавьте товары";
    mobileCartCount.textContent = positionLabel(cart.size);
    mobileCartTotal.textContent = totalLabel;
    desktopCartCount.textContent = String(cart.size);
    const overLimit = cart.size > MAX_DISTINCT_PRODUCTS;
    cartLimitWarning.hidden = !overLimit;
    const validAddress = deliveryAddress.value.trim().length > 0 && deliveryAddress.value.trim().length <= 500;
    const reason = overLimit ? "Уберите лишние позиции из корзины" :
      hasUnavailable ? "Удалите недоступные товары из корзины" :
      !cart.size ? "Добавьте товары" :
      !validAddress ? "Укажите адрес доставки" : "";
    syncCheckoutControls(Boolean(cart.size && validAddress && !overLimit && !hasUnavailable),reason);
    if (hasUnavailable && !overLimit && !checkoutStatus.textContent)
      setCheckoutNotice("Некоторые товары сейчас недоступны. Удалите их, чтобы оформить заказ.","error");
  }

  function updateCart(productId, quantity) {
    if (checkoutBusy || catalogStatus !== "ready") return;
    if (quantity > 0 && !allProducts().some(item => item.id === productId && cartProductAvailable(item))) return;
    if (quantity > 0 && !cart.has(productId) && cart.size >= MAX_DISTINCT_PRODUCTS) {
      showCartFull();
      return;
    }
    setCheckoutNotice("");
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
      if (checkoutBusy) return;
      setCheckoutNotice("");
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

  deliveryAddress.addEventListener("input", function () {
    if (!checkoutBusy) { setCheckoutNotice(""); renderOrder(); }
  });

  const root = document.documentElement;
  const desktopMedia = window.matchMedia("(min-width: 761px)");
  const backdrop = document.getElementById("desktop-cart-backdrop");
  const viewport = window.visualViewport;
  let openedBy = null;
  let savedScroll = null;
  let background = [];
  let drag = null;
  let settling = null;
  const grip = orderPanel.querySelector(".order-heading");

  function sizeMobileCart() {
    if (!savedScroll || !viewport || viewport.scale !== 1) return;
    // A soft keyboard can shrink or pan the visible area without resizing the page.
    const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    root.style.setProperty("--cart-keyboard", covered + "px");
    root.style.setProperty("--cart-visible-height", viewport.height + "px");
  }

  function openCart(trigger) {
    if (openedBy) return;
    // A catalogue notice must not cover an input or the checkout inside the sheet.
    clearTimeout(toastTimer);
    cancelAnimationFrame(toastFrame);
    [cartToast,catalogCartToast].forEach(el => { el.classList.remove("is-visible"); el.textContent = ""; });
    openedBy = trigger;
    if (trigger === mobileCartButton) {
      savedScroll = {x: window.scrollX, y: window.scrollY};
      root.style.setProperty("--cart-page-top", -savedScroll.y + "px");
      root.classList.add("mobile-cart-open");
      sizeMobileCart();
      if (viewport) {
        viewport.addEventListener("resize", sizeMobileCart);
        viewport.addEventListener("scroll", sizeMobileCart);
      }
    } else {
      root.classList.add("desktop-cart-open");
    }
    background = Array.from(document.querySelectorAll("body > main, body > footer")).filter(el => !el.inert);
    background.forEach(el => { el.inert = true; });
    trigger.setAttribute("aria-expanded", "true");
    orderPanel.setAttribute("role", "dialog");
    orderPanel.setAttribute("aria-modal", "true");
    orderPanel.classList.add("is-open");
    orderPanel.querySelector(".order-scroll").scrollTop = 0;
    mobileCartClose.focus({preventScroll:true});
  }

  function closeCart() {
    if (!openedBy) return;
    drag = null;
    if (settling) { settling.onfinish = null; settling.cancel(); settling = null; }
    orderPanel.style.removeProperty("--cart-drag");
    const trigger = openedBy;
    openedBy = null;
    if (orderPanel.contains(document.activeElement)) document.activeElement.blur();
    trigger.setAttribute("aria-expanded", "false");
    orderPanel.classList.remove("is-open");
    orderPanel.removeAttribute("role");
    orderPanel.removeAttribute("aria-modal");
    background.forEach(el => { el.inert = false; });
    background = [];
    root.classList.remove("desktop-cart-open", "mobile-cart-open");
    if (savedScroll) {
      if (viewport) {
        viewport.removeEventListener("resize", sizeMobileCart);
        viewport.removeEventListener("scroll", sizeMobileCart);
      }
      for (const key of ["--cart-page-top", "--cart-keyboard", "--cart-visible-height"]) root.style.removeProperty(key);
      // This page normally uses smooth anchor scrolling. Returning to its saved
      // offset must be immediate, including on WebKit after releasing a fixed body.
      const previous = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      window.scrollTo(savedScroll.x, savedScroll.y);
      root.style.scrollBehavior = previous;
      savedScroll = null;
    }
    if (trigger.getClientRects().length) trigger.focus({preventScroll:true});
  }

  // The header is the grip. Starting a swipe over the list, textarea or ×
  // never captures that gesture, so native scrolling and editing remain intact.
  grip.addEventListener("pointerdown", function (event) {
    if (!savedScroll || drag || settling || !event.isPrimary || event.button !== 0 ||
        event.target.closest("button, a, textarea, input")) return;
    drag = {id:event.pointerId, y:event.clientY, t:event.timeStamp};
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener("pointermove", function (event) {
    if (!drag || drag.id !== event.pointerId) return;
    const distance = Math.max(0, event.clientY - drag.y);
    orderPanel.style.setProperty("--cart-drag", distance + "px");
  });
  function finishDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const distance = parseFloat(orderPanel.style.getPropertyValue("--cart-drag")) || 0;
    const speed = distance / Math.max(1, event.timeStamp - drag.t);
    const dismiss = event.type === "pointerup" && (distance >= 80 || (distance >= 36 && speed > .65));
    drag = null;
    const destination = dismiss ? orderPanel.offsetHeight + 48 : 0;
    if (!distance || matchMedia("(prefers-reduced-motion: reduce)").matches || !orderPanel.animate) {
      orderPanel.style.removeProperty("--cart-drag");
      if (dismiss) closeCart();
      return;
    }
    settling = orderPanel.animate([
      {transform:"translateY(" + distance + "px)"},
      {transform:"translateY(" + destination + "px)"}
    ], {duration:dismiss ? 170 : 150, easing:"ease-out", fill:"forwards"});
    settling.onfinish = function () {
      settling.cancel(); settling = null;
      orderPanel.style.removeProperty("--cart-drag");
      if (dismiss) closeCart();
    };
  }
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => grip.addEventListener(type, finishDrag));

  mobileCartButton.addEventListener("click", () => openCart(mobileCartButton));
  desktopCartToggle.addEventListener("click", () => openCart(desktopCartToggle));
  mobileCartClose.addEventListener("click", closeCart);
  backdrop.addEventListener("click", closeCart);
  desktopMedia.addEventListener("change", closeCart);
  document.addEventListener("keydown", function(event) {
    if (!openedBy) return;
    if (event.key === "Escape") { event.preventDefault(); closeCart(); return; }
    if (event.key !== "Tab") return;
    const controls = Array.from(orderPanel.querySelectorAll('button:not([disabled]),textarea:not([disabled]),a[href]:not([aria-disabled="true"])')).filter(el => el.getClientRects().length);
    if (!controls.length) return;
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || !orderPanel.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !orderPanel.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  });

  const CHECKOUT_ERRORS = {
    invalid_order:"Проверьте состав корзины и адрес доставки.",
    cart_limit:"В корзине больше 10 разных товаров. Удалите лишние позиции.",
    invalid_init_data:"Откройте магазин заново через меню бота в Telegram.",
    origin_forbidden:"Откройте официальный магазин через бот в Telegram.",
    orders_not_open:"Приём заказов временно недоступен. Корзина сохранена.",
    price_changed:"Цена изменилась. Проверьте новый итог и оформите заказ снова.",
    item_unavailable:"Наличие товаров изменилось. Проверьте состав корзины.",
    idempotency_conflict:"Не удалось подтвердить номер заказа. Свяжитесь с магазином в Telegram, прежде чем повторять заказ.",
    rate_limited:"Слишком много попыток. Подождите немного и повторите.",
    unsafe_context:"Откройте магазин через защищённую ссылку в Telegram.",
    orders_unavailable:"Приём заказов временно недоступен. Корзина сохранена, попробуйте позже.",
    unconfirmed_order:"Не удалось подтвердить ответ. Корзина сохранена, повторите попытку.",
    mode_changed:"Режим оформления изменился. Обновлённый каталог нужно проверить перед повторной отправкой.",
    network_error:"Нет подтверждения от сервера. Корзина сохранена, повторите попытку."
  };

  sendOrder.addEventListener("click", async function (event) {
    event.preventDefault();
    if (checkoutBusy || sendOrder.disabled || !ordersEnabled() || !telegramAuthorization()) return;
    const items = checkoutItems();
    if (items.some(item => !item)) { renderOrder(); return; }
    const input = {items,address:deliveryAddress.value,currency:activeCurrency};
    const submittedMode = ordersMode;
    checkoutBusy = true;
    setCheckoutNotice("");
    renderOrder();
    try {
      const transfer = window.TAIBA_ORDER_TRANSFER;
      const attempt = await transfer.prepareOrder(input,telegramAuthorization(),submittedMode);
      const result = await transfer.submitOrder(attempt);
      // A server-confirmed durable order is the only condition that clears the cart.
      // Never clear after a transport failure or an unknown response.
      cart.clear();
      saveCart();
      deliveryAddress.value = "";
      transfer.completeOrder(attempt);
      const sent = result.notification === "sent";
      const normal = result.mode === "request";
      const number = " №" + result.orderNumber;
      const summary = normal ? "Заказ" + number + (sent ? " отправлен." : " сохранён.") :
        "Тестовая заявка" + number + (sent ? " отправлена." : " сохранена.");
      const nextStep = sent ? (normal ? " Ожидайте подтверждения продавца." : "") :
        " Уведомление ожидает отправки.";
      setCheckoutNotice(summary + nextStep,"success");
      if (!openedBy) {
        clearTimeout(toastTimer);
        cartToast.textContent = summary;
        cartToast.classList.add("is-visible");
        toastTimer = setTimeout(() => { cartToast.classList.remove("is-visible"); cartToast.textContent = ""; },3000);
      }
    } catch (error) {
      const code = error && error.code || "network_error";
      setCheckoutNotice(CHECKOUT_ERRORS[code] || CHECKOUT_ERRORS.network_error,"error");
      if (code === "price_changed" || code === "item_unavailable" || code === "mode_changed") await refreshCatalog();
    } finally {
      checkoutBusy = false;
      renderCatalog();
      if (catalogDialog.open && activeCategoryId) renderCategoryProducts(activeCategoryId);
      renderOrder();
    }
  });

  function redrawCatalog() {
    if (detail) detail.refresh();
    renderFilters(); renderCatalog(); renderOrder();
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
      liveCategories = next.categories; ordersMode = next.ordersMode; snapshotKey = key; catalogStatus = "ready";
      redrawCatalog();
    } catch (_) {
      liveCategories = []; ordersMode = "disabled"; snapshotKey = null; catalogStatus = "error";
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
  detail=window.TAIBA_DETAIL({
    roots:[catalogRoot,catalogDialogProducts], get:id=>allProducts().find(p=>p.id===id),
    price:formatMoney, count:id=>cart.get(id)||0, canBuy:p=>!checkoutBusy&&catalogStatus==="ready"&&cartProductAvailable(p),
    full:()=>cart.size>=MAX_DISTINCT_PRODUCTS, change:updateCart
  });
  refreshCatalog();
})();
