(function () {
  "use strict";

  const CART_STORAGE_KEY = "taiba-cart-v1";
  const CURRENCY_STORAGE_KEY = "taiba-currency-v1";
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
      maximumFractionDigits: 0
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

  function catalogCategories() {
    return Array.isArray(window.TAIBA_CATALOG) ? window.TAIBA_CATALOG : [];
  }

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
        ? '<img class="product-image" src="' + escapeHtml(item.image) + '" alt="' + escapeHtml(item.imageAlt || item.name || "Товар") + '" loading="lazy">'
        : '<div class="product-image product-image-placeholder" aria-hidden="true">' + escapeHtml(categorySymbol || "✧") + '</div>';
      const controls = quantity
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

  function renderCatalog() {
    const categories = catalogCategories();
    if (!categories.length) {
      catalogRoot.innerHTML = '<p class="catalog-loading">Каталог пока не заполнен.</p>';
      return;
    }

    catalogRoot.innerHTML = categories.map(function (category, index) {
      const items = category && Array.isArray(category.items) ? category.items : [];
      return '<section class="category-card category-card-' + escapeHtml(category.id || "") + '" id="category-' + escapeHtml(category.id || index) + '" data-open-category="' + escapeHtml(category.id || "") + '" role="button" tabindex="0" aria-label="Открыть каталог: ' + escapeHtml(category.name || "Раздел") + '" aria-labelledby="category-title-' + index + '">' +
        '<div class="category-visual" aria-hidden="true"><span class="category-visual-symbol">' + escapeHtml(category.symbol || "✧") + '</span></div>' +
        '<div class="category-body"><div class="category-top"><p class="eyebrow">ИЗ МЕДИНЫ</p></div>' +
        '<h3 id="category-title-' + index + '">' + escapeHtml(category.name || "Раздел") + '</h3>' +
        '<p class="category-description">' + escapeHtml(category.description || "") + '</p>' +
        '</div></section>';
    }).join("");
  }

  function renderOrder() {
    const products = allProducts();
    const productById = new Map(products.map(function (product) { return [product.id, product]; }));
    let count = 0;
    let total = 0;
    let hasUnknownPrice = false;
    let removedStaleEntry = false;
    const lines = [];

    cart.forEach(function (quantity, productId) {
      const product = productById.get(productId);
      if (!product) {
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

    if (!count || !deliveryAddress.value.trim()) {
      sendOrder.classList.add("is-disabled");
      sendOrder.setAttribute("aria-disabled", "true");
      sendOrder.href = "https://t.me/VOP_Q";
      return;
    }

    sendOrder.classList.remove("is-disabled");
    sendOrder.removeAttribute("aria-disabled");
    const message = ["Здравствуйте! Хочу оформить заказ:", "", "Адрес доставки: " + deliveryAddress.value.trim(), "", ...Array.from(cart.entries()).map(function (entry) {
      const product = productById.get(entry[0]);
      return product ? "• " + product.name + " — " + entry[1] + " шт." : "";
    }).filter(Boolean), "", "Подскажите, пожалуйста, по наличию и отправке в Дагестан."].join("\n");
    sendOrder.href = "https://t.me/VOP_Q?text=" + encodeURIComponent(message);
  }

  function updateCart(productId, quantity) {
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

  let desktopCartPinned = false;
  let desktopCartHovered = false;
  let desktopCartCloseTimer = null;

  function setDesktopCartOpen(isOpen) {
    orderPanel.classList.toggle("is-open", isOpen);
    desktopCartToggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }

  function scheduleDesktopCartClose() {
    window.clearTimeout(desktopCartCloseTimer);
    desktopCartCloseTimer = window.setTimeout(function () {
      if (!desktopCartPinned && !desktopCartHovered) setDesktopCartOpen(false);
    }, 280);
  }

  desktopCartToggle.addEventListener("mouseenter", function () {
    window.clearTimeout(desktopCartCloseTimer);
    desktopCartHovered = true;
    setDesktopCartOpen(true);
  });

  desktopCartToggle.addEventListener("mouseleave", function () {
    desktopCartHovered = false;
    scheduleDesktopCartClose();
  });

  desktopCartToggle.addEventListener("click", function () {
    desktopCartPinned = !desktopCartPinned;
    if (desktopCartPinned) {
      window.clearTimeout(desktopCartCloseTimer);
      setDesktopCartOpen(true);
    } else {
      desktopCartHovered = false;
      window.clearTimeout(desktopCartCloseTimer);
      setDesktopCartOpen(false);
    }
  });

  desktopCartToggle.addEventListener("focus", function () {
    desktopCartHovered = true;
    setDesktopCartOpen(true);
  });

  desktopCartToggle.addEventListener("blur", function (event) {
    if (event.relatedTarget && orderPanel.contains(event.relatedTarget)) return;
    desktopCartHovered = false;
    scheduleDesktopCartClose();
  });

  orderPanel.addEventListener("mouseenter", function () {
    window.clearTimeout(desktopCartCloseTimer);
    desktopCartHovered = true;
  });

  orderPanel.addEventListener("mouseleave", function () {
    desktopCartHovered = false;
    scheduleDesktopCartClose();
  });

  orderPanel.addEventListener("focusin", function () {
    desktopCartHovered = true;
    setDesktopCartOpen(true);
  });

  orderPanel.addEventListener("focusout", function (event) {
    if (event.relatedTarget && (orderPanel.contains(event.relatedTarget) || event.relatedTarget === desktopCartToggle)) return;
    desktopCartHovered = false;
    scheduleDesktopCartClose();
  });

  sendOrder.addEventListener("click", function (event) {
    if (sendOrder.getAttribute("aria-disabled") === "true") {
      event.preventDefault();
      document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
    }
  });

  renderCatalog();
  renderOrder();
})();
