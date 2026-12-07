(function () {
  "use strict";

  const TF = window.TableFlow;
  const $ = function (selector, root) { return (root || document).querySelector(selector); };
  const $$ = function (selector, root) { return Array.from((root || document).querySelectorAll(selector)); };
  let filter = "active";
  let knownOrderIds = null;
  let lastRendered = Date.now();

  function toast(message, type) {
    const element = document.createElement("div");
    element.className = "toast " + (type || "");
    element.innerHTML = TF.icon(type === "error" ? "alert" : "check", 19) + "<span>" + TF.escapeHTML(message) + "</span>";
    $("#toastRegion").appendChild(element);
    setTimeout(function () { element.remove(); }, 3200);
  }

  function beep() {
    if (!TF.getDB().settings.sound) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      const context = new AudioContext();
      [0, .16].forEach(function (delay, index) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = index ? 880 : 660;
        oscillator.type = "sine";
        gain.gain.setValueAtTime(.0001, context.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(.14, context.currentTime + delay + .02);
        gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + delay + .15);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(context.currentTime + delay);
        oscillator.stop(context.currentTime + delay + .17);
      });
      setTimeout(function () { context.close(); }, 600);
    } catch (_) {
      // Sound is optional; visual live updates always work.
    }
  }

  function orderSort(a, b) {
    const stageWeight = { received: 0, preparing: 1, ready: 2, completed: 3 };
    if (a.status !== b.status) return stageWeight[a.status] - stageWeight[b.status];
    return new Date(a.createdAt) - new Date(b.createdAt);
  }

  function visibleOrders() {
    const orders = TF.getDB().orders.slice().sort(orderSort);
    if (filter === "active") return orders.filter(function (order) { return order.status !== "completed"; });
    return orders.filter(function (order) { return order.status === filter; });
  }

  function stageBadge(order) {
    const map = {
      received: ["badge-blue", "New order"],
      preparing: ["badge-orange", "Preparing"],
      ready: ["badge-green", "Ready to serve"],
      completed: ["badge-neutral", "Completed"]
    };
    return '<span class="badge ' + map[order.status][0] + '">' + map[order.status][1] + "</span>";
  }

  function nextStage(status) {
    return { received: "preparing", preparing: "ready", ready: "completed" }[status];
  }

  function stageButtonLabel(status) {
    return { received: "Start preparing", preparing: "Mark ready", ready: "Complete order" }[status];
  }

  function renderTicket(order) {
    const elapsed = TF.elapsedMinutes(order.stageTimes[order.status] || order.updatedAt || order.createdAt);
    const totalElapsed = TF.elapsedMinutes(order.createdAt);
    const urgent = order.status !== "completed" && totalElapsed >= 20;
    const itemCount = order.items.reduce(function (sum, item) { return sum + item.quantity; }, 0);
    return '<article class="ticket ' + (urgent ? "urgent" : "") + (order.delayed ? " delayed" : "") + '" data-order-card="' + TF.escapeHTML(order.id) + '">' +
      '<div class="ticket-head"><div><div class="ticket-table">Table ' + String(order.table).padStart(2, "0") + '</div><span class="ticket-id">' + TF.escapeHTML(order.id) + '</span></div><div class="ticket-age ' + (urgent ? "urgent" : "") + '"><strong>' + totalElapsed + 'm</strong><span>' + (urgent ? "Attention" : "Elapsed") + "</span></div></div>" +
      '<div class="ticket-guest"><span>' + TF.escapeHTML(order.guestName) + " · " + itemCount + ' item' + (itemCount === 1 ? "" : "s") + '</span><span>' + new Date(order.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "</span></div>" +
      '<ul class="ticket-items">' + order.items.map(function (item) { return '<li class="ticket-item"><span class="ticket-qty">' + item.quantity + '×</span><div><span class="ticket-item-name">' + TF.escapeHTML(item.name) + "</span>" + (item.note ? '<span class="ticket-item-note">' + TF.escapeHTML(item.note) + "</span>" : "") + "</div></li>"; }).join("") + "</ul>" +
      (order.notes ? '<div class="ticket-note"><strong>Kitchen note:</strong> ' + TF.escapeHTML(order.notes) + "</div>" : "") +
      (order.delayed && order.status !== "completed" ? '<div class="ticket-delay">Delay flagged: +' + order.delayMinutes + 'm · ' + TF.escapeHTML(order.delayReason) + "</div>" : "") +
      '<div class="ticket-foot"><div class="ticket-status">' + stageBadge(order) + '<span class="small muted">' + elapsed + 'm in stage</span></div>' +
      (order.status !== "completed" ? '<div class="ticket-actions"><button class="btn btn-primary" type="button" data-next="' + TF.escapeHTML(order.id) + '">' + TF.icon(order.status === "ready" ? "check" : "arrow", 16) + stageButtonLabel(order.status) + '</button><button class="icon-btn" type="button" data-delay="' + TF.escapeHTML(order.id) + '" aria-label="Flag delay for ' + TF.escapeHTML(order.id) + '" title="Flag a delay">' + TF.icon("clock", 17) + "</button></div>" : '<div class="small muted">Served at ' + new Date(order.servedAt || order.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "</div>") +
      "</div></article>";
  }

  function renderStats() {
    const db = TF.getDB();
    const active = db.orders.filter(function (order) { return order.status !== "completed"; });
    const received = db.orders.filter(function (order) { return order.status === "received"; });
    const preparing = db.orders.filter(function (order) { return order.status === "preparing"; });
    const ready = db.orders.filter(function (order) { return order.status === "ready"; });
    const completed = db.orders.filter(function (order) { return order.status === "completed"; });
    $("#receivedCount").textContent = received.length;
    $("#preparingCount").textContent = preparing.length;
    $("#readyCount").textContent = ready.length;
    $("#activeFilterCount").textContent = active.length;
    $("#receivedFilterCount").textContent = received.length;
    $("#preparingFilterCount").textContent = preparing.length;
    $("#readyFilterCount").textContent = ready.length;
    $("#completedFilterCount").textContent = completed.length;
    const average = active.length ? Math.round(active.reduce(function (sum, order) { return sum + TF.elapsedMinutes(order.createdAt); }, 0) / active.length) : 0;
    $("#averageTime").textContent = average + "m";
  }

  function render() {
    renderStats();
    const orders = visibleOrders();
    $("#kitchenGrid").innerHTML = orders.length ? orders.map(renderTicket).join("") : '<div class="kitchen-empty empty-state"><div><div class="empty-icon">' + TF.icon(filter === "completed" ? "check" : "chef", 29) + '</div><h3>' + (filter === "active" ? "All caught up" : "No " + filter + " orders") + '</h3><p>' + (filter === "active" ? "New customer orders will appear here automatically." : "Orders will show here when they reach this stage.") + "</p></div></div>";
    $("#lastUpdated").textContent = "Updated " + new Date(lastRendered).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const soundOn = TF.getDB().settings.sound;
    $("#soundToggle").setAttribute("aria-pressed", String(soundOn));
    $("#soundToggle").innerHTML = TF.icon("bell", 17) + (soundOn ? "Sound on" : "Sound off");
  }

  function advanceOrder(id) {
    const order = TF.getDB().orders.find(function (entry) { return entry.id === id; });
    if (!order) return;
    const next = nextStage(order.status);
    if (!next) return;
    TF.setOrderStatus(id, next);
    lastRendered = Date.now();
    render();
    toast("Table " + String(order.table).padStart(2, "0") + " · " + TF.stageLabels[next], "success");
  }

  function openDelay(id) {
    const order = TF.getDB().orders.find(function (entry) { return entry.id === id; });
    if (!order) return;
    $("#modalRoot").innerHTML = '<div class="modal-overlay" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="delayTitle"><div class="modal-head"><div><span class="eyebrow">Keep guests informed</span><h2 id="delayTitle">Flag a delay</h2><p>Table ' + String(order.table).padStart(2, "0") + " · " + TF.escapeHTML(order.id) + '</p></div><button class="icon-btn" type="button" data-close-modal aria-label="Close">' + TF.icon("close", 19) + '</button></div><form id="delayForm"><input type="hidden" name="orderId" value="' + TF.escapeHTML(order.id) + '"><div class="form-field"><label for="delayMinutes">Additional time needed</label><select class="select" id="delayMinutes" name="minutes"><option value="5">5 minutes</option><option value="10" selected>10 minutes</option><option value="15">15 minutes</option><option value="20">20 minutes</option><option value="30">30 minutes</option></select></div><div class="form-field" style="margin-top:15px"><label for="delayReason">Reason shown to the guest</label><select class="select" id="delayReason" name="reason"><option>The kitchen is busier than usual</option><option>An ingredient is being restocked</option><option>Your dish needs a little more time</option><option>We are correcting part of your order</option></select></div><div class="modal-actions"><button class="btn btn-secondary" type="button" data-close-modal>Cancel</button><button class="btn btn-accent" type="submit">Flag delay</button></div></form></section></div>';
    document.body.classList.add("no-scroll");
  }

  function closeModal() {
    $("#modalRoot").innerHTML = "";
    document.body.classList.remove("no-scroll");
  }

  function confirmReset() {
    $("#modalRoot").innerHTML = '<div class="modal-overlay" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="resetTitle"><div class="modal-head"><div><span class="eyebrow">Demo controls</span><h2 id="resetTitle">Reset all order data?</h2><p>This clears all orders, feedback, complaints, and delay notices on every screen.</p></div><button class="icon-btn" type="button" data-close-modal aria-label="Close">' + TF.icon("close", 19) + '</button></div><div class="modal-actions"><button class="btn btn-secondary" type="button" data-close-modal>Keep my data</button><button class="btn btn-danger" id="confirmReset" type="button">Reset everything</button></div></section></div>';
    document.body.classList.add("no-scroll");
  }

  function refresh(showToast) {
    lastRendered = Date.now();
    render();
    if (showToast) toast("Kitchen display refreshed", "success");
  }

  document.addEventListener("click", function (event) {
    const filterButton = event.target.closest("[data-filter]");
    if (filterButton) {
      filter = filterButton.dataset.filter;
      $$(".filter-tab").forEach(function (button) { button.classList.toggle("active", button === filterButton); });
      render();
    }
    const next = event.target.closest("[data-next]");
    if (next) advanceOrder(next.dataset.next);
    const delay = event.target.closest("[data-delay]");
    if (delay) openDelay(delay.dataset.delay);
    const closeModalButton = event.target.closest("button[data-close-modal]");
    if (event.target.classList.contains("modal-overlay") || closeModalButton) closeModal();
    if (event.target.closest("#refreshOrders")) refresh(true);
    if (event.target.closest("#resetDemo")) confirmReset();
    if (event.target.closest("#confirmReset")) {
      TF.resetDemo();
      knownOrderIds = new Set();
      closeModal();
      refresh(false);
      toast("Demo data has been reset", "success");
    }
    if (event.target.closest("#soundToggle")) {
      const enabled = !TF.getDB().settings.sound;
      TF.setSetting("sound", enabled);
      render();
      toast(enabled ? "New-order sound enabled" : "New-order sound muted", "success");
      if (enabled) beep();
    }
  });

  document.addEventListener("submit", function (event) {
    if (event.target.id !== "delayForm") return;
    event.preventDefault();
    const data = new FormData(event.target);
    TF.delayOrder(data.get("orderId"), data.get("minutes"), data.get("reason"));
    closeModal();
    lastRendered = Date.now();
    render();
    toast("Delay shared with the guest and reception", "success");
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && $("#modalRoot").children.length) closeModal();
  });

  function handleChange() {
    const db = TF.getDB();
    const currentIds = new Set(db.orders.map(function (order) { return order.id; }));
    if (knownOrderIds) {
      const hasNew = db.orders.some(function (order) { return !knownOrderIds.has(order.id) && order.status === "received"; });
      if (hasNew) {
        beep();
        toast("New order received", "success");
      }
    }
    knownOrderIds = currentIds;
    lastRendered = Date.now();
    render();
  }

  TF.subscribe(handleChange);
  window.addEventListener("tableflow:change", handleChange);
  setInterval(function () { lastRendered = Date.now(); render(); }, 30000);
  $("#refreshIcon").innerHTML = TF.icon("arrow", 16);
  $("#statReceivedIcon").innerHTML = TF.icon("bell", 21);
  $("#statPreparingIcon").innerHTML = TF.icon("chef", 22);
  $("#statReadyIcon").innerHTML = TF.icon("check", 22);
  $("#statTimeIcon").innerHTML = TF.icon("clock", 22);
  knownOrderIds = new Set(TF.getDB().orders.map(function (order) { return order.id; }));
  render();
})();