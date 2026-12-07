(function () {
  "use strict";

  const TF = window.TableFlow;
  const $ = function (selector, root) { return (root || document).querySelector(selector); };
  const $$ = function (selector, root) { return Array.from((root || document).querySelectorAll(selector)); };
  const params = new URLSearchParams(window.location.search);
  const requestedTable = Number(params.get("table"));
  let table = requestedTable >= 1 && requestedTable <= 6 ? requestedTable : Number(localStorage.getItem("jf_table") || 1);
  if (table < 1 || table > 6) table = 1;
  let category = "All";
  let search = "";
  let cart = [];
  try {
    cart = JSON.parse(localStorage.getItem("jf_cart_table_" + table) || "[]");
    if (!Array.isArray(cart)) cart = [];
  } catch (_) { cart = []; }

  function toast(message, type) {
    const element = document.createElement("div");
    element.className = "toast " + (type || "");
    element.innerHTML = TF.icon(type === "error" ? "alert" : "check", 19) + "<span>" + TF.escapeHTML(message) + "</span>";
    $("#toastRegion").appendChild(element);
    setTimeout(function () { element.remove(); }, 3500);
  }

  function saveCart() {
    localStorage.setItem("jf_cart_table_" + table, JSON.stringify(cart));
    renderCartCount();
  }

  function loadCart() {
    try {
      cart = JSON.parse(localStorage.getItem("jf_cart_table_" + table) || "[]");
      if (!Array.isArray(cart)) cart = [];
    } catch (_) { cart = []; }
    renderCartCount();
  }

  function cartTotals() {
    const subtotal = cart.reduce(function (sum, item) { return sum + item.price * item.quantity; }, 0);
    const service = subtotal * .05;
    const tax = subtotal * .08;
    return { subtotal: subtotal, service: service, tax: tax, total: subtotal + service + tax };
  }

  function renderCartCount() {
    const count = cart.reduce(function (sum, item) { return sum + item.quantity; }, 0);
    $("#cartCount").textContent = count;
  }

  function renderCategories() {
    const db = TF.getDB();
    const categories = ["All"].concat(Array.from(new Set(db.menu.map(function (item) { return item.category; }))));
    $("#categoryTabs").innerHTML = categories.map(function (name) {
      return '<button class="category-tab ' + (name === category ? "active" : "") + '" type="button" role="tab" aria-selected="' + (name === category) + '" data-category="' + TF.escapeHTML(name) + '">' + TF.escapeHTML(name) + "</button>";
    }).join("");
  }

  function renderMenu() {
    const db = TF.getDB();
    const query = search.toLowerCase().trim();
    const items = db.menu.filter(function (item) {
      const categoryMatch = category === "All" || item.category === category;
      const haystack = (item.name + " " + item.description + " " + item.dietary.join(" ")).toLowerCase();
      return categoryMatch && (!query || haystack.includes(query));
    });
    if (!items.length) {
      $("#menuGrid").innerHTML = '<div class="empty-state no-results"><div class="empty-icon">' + TF.icon("search", 26) + '</div><h3>No dishes found</h3><p>Try another search or browse a different category.</p></div>';
      return;
    }
    $("#menuGrid").innerHTML = items.map(function (item) {
      return '<article class="menu-card">' +
        '<div class="menu-image-wrap">' +
          '<img class="menu-image" src="' + TF.escapeHTML(item.image) + '" alt="' + TF.escapeHTML(item.name) + '" loading="lazy">' +
          (item.badge ? '<span class="menu-badge">' + TF.escapeHTML(item.badge) + "</span>" : "") +
        "</div>" +
        '<div class="menu-content">' +
          '<div class="menu-title-row"><h3 class="menu-title">' + TF.escapeHTML(item.name) + '</h3><span class="menu-price">' + TF.formatMoney(item.price) + "</span></div>" +
          '<p class="menu-description">' + TF.escapeHTML(item.description) + "</p>" +
          (item.dietary.length ? '<div class="dietary">' + item.dietary.map(function (tag) { return "<span>" + TF.escapeHTML(tag) + "</span>"; }).join("") + "</div>" : "") +
          '<div class="menu-footer"><span class="prep-time">' + TF.icon("clock", 14) + item.prep + ' min</span><button class="btn btn-secondary add-button" type="button" data-add="' + item.id + '" aria-label="Add ' + TF.escapeHTML(item.name) + ' to order">' + TF.icon("plus", 16) + "Add</button></div>" +
        "</div></article>";
    }).join("");
  }

  function addToCart(id) {
    const item = TF.getDB().menu.find(function (entry) { return entry.id === id; });
    if (!item) return;
    const existing = cart.find(function (entry) { return entry.id === id && !entry.note; });
    if (existing) existing.quantity += 1;
    else cart.push({ id: item.id, name: item.name, price: item.price, image: item.image, quantity: 1, note: "" });
    saveCart();
    toast(item.name + " added to your order", "success");
    const button = document.querySelector('[data-add="' + id + '"]');
    if (button) {
      button.innerHTML = TF.icon("check", 16) + "Added";
      setTimeout(function () { button.innerHTML = TF.icon("plus", 16) + "Add"; }, 900);
    }
  }

  function changeQuantity(index, change) {
    if (!cart[index]) return;
    cart[index].quantity += change;
    if (cart[index].quantity <= 0) cart.splice(index, 1);
    saveCart();
    renderCart();
  }

  function openCart() {
    renderCart();
    document.body.classList.add("no-scroll");
  }

  function closeCart() {
    $("#drawerRoot").innerHTML = "";
    document.body.classList.remove("no-scroll");
  }

  function renderCart() {
    const totals = cartTotals();
    const content = cart.length ? cart.map(function (item, index) {
      return '<div class="cart-item">' +
        '<img class="cart-thumb" src="' + TF.escapeHTML(item.image) + '" alt="">' +
        '<div><p class="cart-item-name">' + TF.escapeHTML(item.name) + '</p><span class="cart-item-price">' + TF.formatMoney(item.price) + ' each</span>' +
          '<div class="quantity-control"><button type="button" data-qty="-1" data-index="' + index + '" aria-label="Decrease quantity">' + TF.icon("minus", 13) + '</button><span>' + item.quantity + '</span><button type="button" data-qty="1" data-index="' + index + '" aria-label="Increase quantity">' + TF.icon("plus", 13) + "</button></div></div>" +
        '<div style="text-align:right"><span class="cart-line-total">' + TF.formatMoney(item.price * item.quantity) + '</span><br><button class="remove-item" type="button" data-remove="' + index + '">Remove</button></div></div>';
    }).join("") : '<div class="cart-empty"><div class="empty-icon">' + TF.icon("bag", 30) + '</div><h3>Your table is waiting</h3><p>Add something delicious from the menu and it will appear here.</p></div>';

    $("#drawerRoot").innerHTML = '<div class="drawer-backdrop" data-close-cart></div><aside class="cart-drawer" role="dialog" aria-modal="true" aria-label="Your order">' +
      '<div class="drawer-head"><h2>Your order</h2><button class="icon-btn" type="button" data-close-cart aria-label="Close order">' + TF.icon("close", 20) + "</button></div>" +
      '<div class="drawer-body"><div class="cart-context">' + TF.icon("table", 19) + "Table " + String(table).padStart(2, "0") + ' · Sent directly to the kitchen</div>' + content +
      (cart.length ? '<div class="form-field cart-note"><label for="orderNotes">Note for the kitchen <span class="muted">(optional)</span></label><textarea class="textarea" id="orderNotes" maxlength="300" placeholder="Allergies, dietary needs, or special requests…"></textarea></div>' : "") +
      "</div>" +
      (cart.length ? '<div class="drawer-footer"><div class="total-row"><span>Subtotal</span><span>' + TF.formatMoney(totals.subtotal) + '</span></div><div class="total-row"><span>Service (5%)</span><span>' + TF.formatMoney(totals.service) + '</span></div><div class="total-row"><span>Tax (8%)</span><span>' + TF.formatMoney(totals.tax) + '</span></div><div class="total-row grand"><span>Total</span><span>' + TF.formatMoney(totals.total) + '</span></div><button class="btn btn-accent btn-block" id="placeOrder" type="button">' + TF.icon("chef", 19) + "Send order to kitchen</button></div>" : '<div class="drawer-footer"><button class="btn btn-secondary btn-block" data-close-cart type="button">Browse the menu</button></div>') +
      "</aside>";
  }

  function placeOrder() {
    if (!cart.length) return;
    const notes = $("#orderNotes") ? $("#orderNotes").value : "";
    const guestName = localStorage.getItem("jf_guest_name") || "Guest";
    const order = TF.createOrder({ table: table, guestName: guestName, items: cart, notes: notes });
    localStorage.setItem("jf_last_order_table_" + table, order.id);
    cart = [];
    saveCart();
    closeCart();
    renderTracker();
    toast("Order " + order.id + " sent to the kitchen", "success");
    $("#orderTracker").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function latestTableOrder() {
    const db = TF.getDB();
    const lastId = localStorage.getItem("jf_last_order_table_" + table);
    let order = db.orders.find(function (entry) { return entry.id === lastId && entry.table === table; });
    if (!order) {
      order = db.orders.filter(function (entry) { return entry.table === table && entry.status !== "completed"; }).sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); })[0];
    }
    return order || null;
  }

  function renderTracker() {
    const order = latestTableOrder();
    const tracker = $("#orderTracker");
    if (!order) {
      tracker.hidden = true;
      return;
    }
    const stages = ["received", "preparing", "ready", "completed"];
    const labels = ["Received", "Preparing", "Ready", "Served"];
    const activeIndex = stages.indexOf(order.status);
    tracker.hidden = false;
    const trackerHeadings = { received: "The kitchen has your order", preparing: "Your order is being prepared", ready: "Your order is ready to serve", completed: "Your order is complete" };
    tracker.innerHTML = '<div class="tracker-head"><div><h3>' + trackerHeadings[order.status] + '</h3><p>Table ' + String(table).padStart(2, "0") + " · " + order.items.reduce(function (sum, item) { return sum + item.quantity; }, 0) + " items · " + TF.formatMoney(order.total) + '</p></div><span class="tracker-id">' + TF.escapeHTML(order.id) + "</span></div>" +
      '<div class="stage-track">' + stages.map(function (stage, index) {
        const className = index < activeIndex ? "done" : index === activeIndex ? "current" : "";
        return '<div class="stage-step ' + className + '"><span class="stage-dot">' + (index < activeIndex || stage === "completed" && activeIndex === 3 ? TF.icon("check", 14) : index + 1) + "</span>" + labels[index] + "</div>";
      }).join("") + "</div>" +
      (order.delayed && order.status !== "completed" ? '<div class="delay-banner">' + TF.icon("clock", 18) + "<span><strong>Running about " + order.delayMinutes + " minutes behind.</strong><br>" + TF.escapeHTML(order.delayReason) + " Thanks for your patience.</span></div>" : "") +
      (order.status === "completed" ? '<div style="margin-top:17px;text-align:center"><button class="btn btn-secondary" id="rateCompleted" type="button">' + TF.icon("star", 17) + "Rate this order</button></div>" : "");
  }

  function closeModal() {
    $("#modalRoot").innerHTML = "";
    document.body.classList.remove("no-scroll");
  }

  function openFeedback(orderId) {
    const order = orderId ? TF.getDB().orders.find(function (entry) { return entry.id === orderId; }) : latestTableOrder();
    const targetOrder = order || null;
    $("#modalRoot").innerHTML = '<div class="modal-overlay" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="feedbackTitle"><div class="modal-head"><div><span class="eyebrow">Your voice matters</span><h2 id="feedbackTitle">How was everything?</h2><p>' + (targetOrder ? "Order " + TF.escapeHTML(targetOrder.id) + " · Table " + String(targetOrder.table).padStart(2, "0") : "Table " + String(table).padStart(2, "0")) + '</p></div><button class="icon-btn" type="button" data-close-modal aria-label="Close feedback">' + TF.icon("close", 19) + '</button></div>' +
      '<form id="feedbackForm"><input type="hidden" name="orderId" value="' + TF.escapeHTML(targetOrder ? targetOrder.id : "") + '"><div class="form-field"><span class="field-label">Your rating</span><div class="rating-input">' +
      [5,4,3,2,1].map(function (rating) { return '<input type="radio" name="rating" value="' + rating + '" id="rating' + rating + '"' + (rating === 5 ? " checked" : "") + '><label for="rating' + rating + '" aria-label="' + rating + ' stars">' + TF.icon("star", 34) + "</label>"; }).join("") +
      '</div></div><div class="form-field" style="margin-top:18px"><span class="field-label">What stood out?</span><div class="feedback-tags">' +
      ["Delicious food", "Fast service", "Friendly team", "Great atmosphere", "Good value"].map(function (tag) { return '<label><input type="checkbox" name="tags" value="' + TF.escapeHTML(tag) + '"><span>' + TF.escapeHTML(tag) + "</span></label>"; }).join("") +
      '</div></div><div class="form-field" style="margin-top:18px"><label for="feedbackComment">Anything else? <span class="muted">(optional)</span></label><textarea class="textarea" id="feedbackComment" name="comment" maxlength="500" placeholder="Tell us about your experience…"></textarea></div><div class="modal-actions"><button class="btn btn-secondary" type="button" data-close-modal>Cancel</button><button class="btn btn-primary" type="submit">Send feedback</button></div></form></section></div>';
    document.body.classList.add("no-scroll");
  }

  function submitFeedback(form) {
    const data = new FormData(form);
    TF.addFeedback({ orderId: data.get("orderId"), table: table, rating: data.get("rating"), comment: data.get("comment"), tags: data.getAll("tags") });
    closeModal();
    toast("Thank you — your feedback was sent", "success");
  }

  function openComplaint() {
    const order = latestTableOrder();
    $("#modalRoot").innerHTML = '<div class="modal-overlay" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="complaintTitle"><div class="modal-head"><div><span class="eyebrow">We’ll make it right</span><h2 id="complaintTitle">Report an issue</h2><p>This goes directly to our reception team.</p></div><button class="icon-btn" type="button" data-close-modal aria-label="Close issue form">' + TF.icon("close", 19) + '</button></div>' +
      '<form id="complaintForm"><div class="form-grid"><div class="form-field"><label for="guestName">Your name <span class="muted">(optional)</span></label><input class="input" id="guestName" name="guestName" maxlength="50" value="' + TF.escapeHTML(localStorage.getItem("jf_guest_name") || "") + '" placeholder="Guest"></div><div class="form-field"><label for="complaintType">Issue type</label><select class="select" id="complaintType" name="type"><option>Food quality</option><option>Service</option><option>Order delay</option><option>Incorrect order</option><option>Cleanliness</option><option>Other</option></select></div></div>' +
      '<div class="form-field" style="margin-top:15px"><label for="complaintMessage">What happened?</label><textarea class="textarea" id="complaintMessage" name="message" required minlength="5" maxlength="600" placeholder="Please give us a few details so the team can help…"></textarea></div>' +
      '<input type="hidden" name="orderId" value="' + TF.escapeHTML(order ? order.id : "") + '"><div class="modal-actions"><button class="btn btn-secondary" type="button" data-close-modal>Cancel</button><button class="btn btn-accent" type="submit">Send to reception</button></div></form></section></div>';
    document.body.classList.add("no-scroll");
  }

  function submitComplaint(form) {
    const data = new FormData(form);
    const guestName = String(data.get("guestName") || "Guest").trim() || "Guest";
    localStorage.setItem("jf_guest_name", guestName);
    TF.addComplaint({ orderId: data.get("orderId"), table: table, guestName: guestName, type: data.get("type"), message: data.get("message"), priority: data.get("type") === "Order delay" ? "high" : "normal" });
    closeModal();
    toast("Reception has been notified. We’ll be with you shortly.", "success");
  }

  function initIcons() {
    $("#cartIcon").innerHTML = TF.icon("bag", 18);
    $("#clockIcon").innerHTML = TF.icon("clock", 16);
    $("#searchIcon").innerHTML = TF.icon("search", 18);
    $("#feedbackIcon").innerHTML = TF.icon("star", 17);
    $("#complaintIcon").innerHTML = TF.icon("message", 17);
  }

  document.addEventListener("click", function (event) {
    const add = event.target.closest("[data-add]");
    if (add) addToCart(add.dataset.add);
    const categoryButton = event.target.closest("[data-category]");
    if (categoryButton) {
      category = categoryButton.dataset.category;
      renderCategories();
      renderMenu();
    }
    if (event.target.closest("[data-close-cart]")) closeCart();
    const closeModalButton = event.target.closest("button[data-close-modal]");
    if (event.target.classList.contains("modal-overlay") || closeModalButton) closeModal();
    const quantity = event.target.closest("[data-qty]");
    if (quantity) changeQuantity(Number(quantity.dataset.index), Number(quantity.dataset.qty));
    const remove = event.target.closest("[data-remove]");
    if (remove) {
      cart.splice(Number(remove.dataset.remove), 1);
      saveCart();
      renderCart();
    }
    if (event.target.closest("#placeOrder")) placeOrder();
    if (event.target.closest("#openFeedback") || event.target.closest("#rateCompleted")) openFeedback(event.target.closest("#rateCompleted") && latestTableOrder() ? latestTableOrder().id : "");
    if (event.target.closest("#openComplaint")) openComplaint();
  });

  document.addEventListener("submit", function (event) {
    if (event.target.id === "feedbackForm") {
      event.preventDefault();
      submitFeedback(event.target);
    }
    if (event.target.id === "complaintForm") {
      event.preventDefault();
      submitComplaint(event.target);
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    if ($("#drawerRoot").children.length) closeCart();
    if ($("#modalRoot").children.length) closeModal();
  });

  $("#tableSelect").value = String(table);
  $("#tableSelect").addEventListener("change", function (event) {
    table = Number(event.target.value);
    localStorage.setItem("jf_table", table);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("table", table);
      window.history.replaceState({}, "", url);
    } catch (_) {
      // Table selection still works when opened in a restricted file preview.
    }
    loadCart();
    renderTracker();
    closeCart();
    toast("Now ordering for Table " + String(table).padStart(2, "0"), "success");
  });
  $("#menuSearch").addEventListener("input", function (event) {
    search = event.target.value;
    renderMenu();
  });
  $("#openCart").addEventListener("click", openCart);

  TF.subscribe(function () {
    renderMenu();
    renderTracker();
  });
  window.addEventListener("tableflow:change", function () { renderTracker(); });
  setInterval(renderTracker, 30000);
  initIcons();
  renderCategories();
  renderMenu();
  renderCartCount();
  renderTracker();
})();