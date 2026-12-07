(function () {
  "use strict";

  const TF = window.TableFlow;
  const $ = function (selector, root) { return (root || document).querySelector(selector); };
  const $$ = function (selector, root) { return Array.from((root || document).querySelectorAll(selector)); };
  function elapsedOrTime(dateString) {
    const minutes = TF.elapsedMinutes(dateString);
    return minutes < 1 ? "Just ordered" : minutes + " min ago";
  }
  let orderFilter = "active";
  let orderSearch = "";
  let complaintFilter = "open";

  function toast(message, type) {
    const element = document.createElement("div");
    element.className = "toast " + (type || "");
    element.innerHTML = TF.icon(type === "error" ? "alert" : "check", 19) + "<span>" + TF.escapeHTML(message) + "</span>";
    $("#toastRegion").appendChild(element);
    setTimeout(function () { element.remove(); }, 3400);
  }

  function isToday(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  }

  function statusBadge(order) {
    if (order.status === "completed") return '<span class="badge badge-neutral">Completed</span>';
    if (order.delayed) return '<span class="badge badge-amber">Delayed +' + order.delayMinutes + "m</span>";
    const labels = { received: ["badge-blue", "Received"], preparing: ["badge-orange", "Preparing"], ready: ["badge-green", "Ready"] };
    return '<span class="badge ' + labels[order.status][0] + '">' + labels[order.status][1] + "</span>";
  }

  function getVisibleOrders() {
    const query = orderSearch.toLowerCase().trim();
    return TF.getDB().orders.filter(function (order) {
      const filterMatch = orderFilter === "all" || orderFilter === "active" && order.status !== "completed" || orderFilter === "completed" && order.status === "completed" || orderFilter === "delayed" && order.delayed && order.status !== "completed";
      const haystack = (order.id + " table " + order.table + " " + order.guestName + " " + order.items.map(function (item) { return item.name; }).join(" ")).toLowerCase();
      return filterMatch && (!query || haystack.includes(query));
    }).sort(function (a, b) {
      if (a.status === "completed" && b.status !== "completed") return 1;
      if (b.status === "completed" && a.status !== "completed") return -1;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }

  function renderStats() {
    const db = TF.getDB();
    const active = db.orders.filter(function (order) { return order.status !== "completed"; });
    const completedToday = db.orders.filter(function (order) { return order.status === "completed" && isToday(order.servedAt || order.updatedAt); });
    $("#activeOrders").textContent = active.length;
    $("#todaySales").textContent = TF.formatMoney(completedToday.reduce(function (sum, order) { return sum + order.total; }, 0));
    $("#delayedOrders").textContent = active.filter(function (order) { return order.delayed; }).length;
    $("#openComplaints").textContent = db.complaints.filter(function (complaint) { return complaint.status === "open"; }).length;
  }

  function renderOrders() {
    const orders = getVisibleOrders();
    if (!orders.length) {
      $("#orderList").innerHTML = '<div class="empty-state"><div class="empty-icon">' + TF.icon("table", 26) + '</div><h3>No matching orders</h3><p>' + (orderSearch ? "Try a different order ID, table number, or guest name." : "Orders from all six tables will appear here in real time.") + "</p></div>";
      return;
    }
    $("#orderList").innerHTML = orders.map(function (order) {
      const itemSummary = order.items.map(function (item) { return item.quantity + "× " + item.name; }).join(", ");
      return '<article class="reception-order">' +
        '<div class="order-table-number">' + String(order.table).padStart(2, "0") + '</div><div class="order-main"><strong>' + TF.escapeHTML(order.guestName) + ' · ' + elapsedOrTime(order.createdAt) + '</strong><span class="order-id">' + TF.escapeHTML(order.id) + '</span><span class="order-items" title="' + TF.escapeHTML(itemSummary) + '">' + TF.escapeHTML(itemSummary) + "</span></div>" +
        '<div class="order-money"><strong>' + TF.formatMoney(order.total) + "</strong><span>" + TF.timeAgo(order.createdAt) + "</span></div>" +
        '<div class="order-state">' + statusBadge(order) + (order.rating ? '<span class="feedback-stars">' + "★".repeat(order.rating) + "</span>" : "") + "</div>" +
        '<div class="order-actions"><button class="icon-btn" type="button" data-view-order="' + TF.escapeHTML(order.id) + '" aria-label="View order ' + TF.escapeHTML(order.id) + '" title="View details">' + TF.icon("note", 16) + "</button>" +
        (order.status !== "completed" ? '<button class="icon-btn" type="button" data-delay-order="' + TF.escapeHTML(order.id) + '" aria-label="Flag delay for ' + TF.escapeHTML(order.id) + '" title="Flag delay">' + TF.icon("clock", 16) + '</button><button class="icon-btn complete-btn" type="button" data-complete-order="' + TF.escapeHTML(order.id) + '">Complete</button>' : "") +
        "</div></article>";
    }).join("");
  }

  function renderAttention() {
    const db = TF.getDB();
    const delayed = db.orders.filter(function (order) { return order.delayed && order.status !== "completed"; });
    const complaints = db.complaints.filter(function (complaint) { return complaint.status === "open"; });
    const items = delayed.map(function (order) {
      return { kind: "delay", title: "Table " + String(order.table).padStart(2, "0") + " · +" + order.delayMinutes + " min", text: order.id + " — " + order.delayReason, time: order.delayedAt || order.updatedAt, orderId: order.id };
    }).concat(complaints.map(function (complaint) {
      return { kind: "complaint", title: "Table " + String(complaint.table).padStart(2, "0") + " · " + complaint.type, text: complaint.message, time: complaint.createdAt, complaintId: complaint.id };
    })).sort(function (a, b) { return new Date(b.time) - new Date(a.time); });
    $("#attentionCount").textContent = items.length;
    $("#attentionList").innerHTML = items.length ? items.slice(0, 6).map(function (item) {
      return '<div class="attention-item"><span class="attention-icon ' + item.kind + '">' + TF.icon(item.kind === "delay" ? "clock" : "alert", 18) + '</span><div><h3>' + TF.escapeHTML(item.title) + '</h3><p>' + TF.escapeHTML(item.text) + '</p><time>' + TF.timeAgo(item.time) + (item.orderId ? ' · <button class="text-button" type="button" data-clear-delay="' + TF.escapeHTML(item.orderId) + '">Clear delay</button>' : ' · <button class="text-button" type="button" data-resolve-complaint="' + TF.escapeHTML(item.complaintId) + '">Resolve</button>') + "</time></div></div>";
    }).join("") : '<div class="empty-state" style="padding:30px 18px"><div class="empty-icon">' + TF.icon("check", 24) + '</div><h3>Everything looks good</h3><p>No delayed orders or open complaints right now.</p></div>';
  }

  function renderFeedback() {
    const feedback = TF.getDB().feedback;
    const average = feedback.length ? feedback.reduce(function (sum, entry) { return sum + Number(entry.rating); }, 0) / feedback.length : 0;
    $("#averageRating").textContent = feedback.length ? average.toFixed(1) + " average from " + feedback.length + " review" + (feedback.length === 1 ? "" : "s") : "No ratings yet";
    $("#feedbackStars").innerHTML = feedback.length ? '<span class="feedback-stars">' + "★".repeat(Math.round(average)) + "</span>" : "";
    $("#feedbackList").innerHTML = feedback.length ? feedback.slice(0, 4).map(function (entry) {
      return '<article class="feedback-item"><div class="feedback-item-top"><span class="feedback-stars">' + "★".repeat(entry.rating) + "☆".repeat(5 - entry.rating) + '</span><small>Table ' + String(entry.table).padStart(2, "0") + " · " + TF.timeAgo(entry.createdAt) + "</small></div>" + (entry.comment ? "<p>\"" + TF.escapeHTML(entry.comment) + "\"</p>" : '<p class="muted">Rated their visit ' + entry.rating + ' out of 5.</p>') + (entry.tags.length ? '<div class="dietary" style="margin:8px 0 0">' + entry.tags.map(function (tag) { return "<span>" + TF.escapeHTML(tag) + "</span>"; }).join("") + "</div>" : "") + "</article>";
    }).join("") : '<div class="empty-state" style="padding:28px 18px"><div class="empty-icon">' + TF.icon("star", 23) + '</div><h3>No feedback yet</h3><p>Guest ratings and comments will appear here.</p></div>';
  }

  function renderComplaints() {
    const complaints = TF.getDB().complaints.filter(function (complaint) { return complaint.status === complaintFilter; });
    $("#complaintCount").textContent = TF.getDB().complaints.filter(function (complaint) { return complaint.status === "open"; }).length + " open";
    $("#complaintList").innerHTML = complaints.length ? complaints.map(function (complaint) {
      return '<article class="complaint-card"><div class="complaint-head"><strong>Table ' + String(complaint.table).padStart(2, "0") + " · " + TF.escapeHTML(complaint.type) + '</strong><span class="badge ' + (complaint.status === "open" ? "badge-red" : "badge-green") + '">' + TF.escapeHTML(complaint.status) + '</span></div><p>' + TF.escapeHTML(complaint.message) + '</p><div class="complaint-foot"><small>' + TF.escapeHTML(complaint.guestName) + " · " + TF.timeAgo(complaint.createdAt) + (complaint.orderId ? " · " + TF.escapeHTML(complaint.orderId) : "") + "</small>" + (complaint.status === "open" ? '<button class="text-button" type="button" data-resolve-complaint="' + TF.escapeHTML(complaint.id) + '">Resolve</button>' : '<button class="text-button" type="button" data-view-resolution="' + TF.escapeHTML(complaint.id) + '">View resolution</button>') + "</div></article>";
    }).join("") : '<div class="empty-state" style="padding:30px 18px"><div class="empty-icon">' + TF.icon(complaintFilter === "open" ? "check" : "message", 23) + '</div><h3>No ' + complaintFilter + ' complaints</h3><p>' + (complaintFilter === "open" ? "Guest issues will appear here for a quick response." : "Resolved guest issues will be kept here for reference.") + "</p></div>";
  }

  function renderTables() {
    const db = TF.getDB();
    let occupied = 0;
    $("#tableOverview").innerHTML = [1,2,3,4,5,6].map(function (number) {
      const orders = db.orders.filter(function (order) { return order.table === number && order.status !== "completed"; });
      const complaints = db.complaints.filter(function (complaint) { return complaint.table === number && complaint.status === "open"; });
      if (orders.length) occupied += 1;
      const className = complaints.length ? "attention" : orders.length ? "occupied" : "";
      return '<div class="table-tile ' + className + '"><strong>Table ' + String(number).padStart(2, "0") + '</strong><span><i class="table-state-dot"></i>' + (complaints.length ? "Needs attention" : orders.length ? "Occupied" : "Available") + '</span><span>' + (orders.length ? orders.length + " active order" + (orders.length === 1 ? "" : "s") : "No active orders") + "</span></div>";
    }).join("");
    $("#occupancyText").textContent = occupied + " of 6 occupied";
  }

  function render() {
    renderStats();
    renderOrders();
    renderAttention();
    renderFeedback();
    renderComplaints();
    renderTables();
  }

  function openOrderDetails(id) {
    const order = TF.getDB().orders.find(function (entry) { return entry.id === id; });
    if (!order) return;
    const stageLabels = ["Received", "Preparing", "Ready", "Completed"];
    const stages = TF.ORDER_STAGES;
    $("#modalRoot").innerHTML = '<div class="modal-overlay" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="orderDetailTitle"><div class="modal-head"><div><span class="eyebrow">Table ' + String(order.table).padStart(2, "0") + ' · ' + TF.escapeHTML(order.guestName) + '</span><h2 id="orderDetailTitle">Order details</h2><p>' + TF.escapeHTML(order.id) + " · " + new Date(order.createdAt).toLocaleString() + '</p></div><button class="icon-btn" type="button" data-close-modal aria-label="Close">' + TF.icon("close", 19) + '</button></div>' +
      '<div class="detail-list"><div class="detail-row"><span>Current stage</span><strong>' + TF.escapeHTML(TF.stageLabels[order.status]) + '</strong></div><div class="detail-row"><span>Time at table</span><strong>' + TF.elapsedMinutes(order.createdAt) + ' minutes</strong></div>' + (order.delayed && order.status !== "completed" ? '<div class="detail-row"><span>Delay</span><strong>+' + order.delayMinutes + ' min · ' + TF.escapeHTML(order.delayReason) + "</strong></div>" : "") + "</div>" +
      '<div class="detail-items">' + order.items.map(function (item) { return '<div class="detail-item"><div>' + item.quantity + "× " + TF.escapeHTML(item.name) + (item.note ? "<small>" + TF.escapeHTML(item.note) + "</small>" : "") + '</div><strong>' + TF.formatMoney(item.price * item.quantity) + "</strong></div>"; }).join("") + (order.notes ? '<p class="small" style="margin:13px 0 0;color:var(--amber)"><strong>Kitchen note:</strong> ' + TF.escapeHTML(order.notes) + "</p>" : "") + "</div>" +
      '<div class="detail-list"><div class="detail-row"><span>Subtotal + service + tax</span><span>' + TF.formatMoney(order.subtotal + order.serviceCharge + order.tax) + '</span></div><div class="detail-row"><strong>Total</strong><strong>' + TF.formatMoney(order.total) + "</strong></div></div>" +
      '<div class="detail-list"><strong class="small">Stage history</strong>' + stages.map(function (stage, index) { return order.stageTimes[stage] ? '<div class="detail-row"><span>' + stageLabels[index] + '</span><span>' + new Date(order.stageTimes[stage]).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "</span></div>" : ""; }).join("") + "</div>" +
      '<div class="modal-actions"><button class="btn btn-secondary" type="button" data-close-modal>Close</button>' + (order.status !== "completed" ? '<button class="btn btn-accent" type="button" data-modal-delay="' + TF.escapeHTML(order.id) + '">Flag delay</button><button class="btn btn-primary" type="button" data-modal-complete="' + TF.escapeHTML(order.id) + '">Mark completed</button>' : "") + "</div></section></div>";
    document.body.classList.add("no-scroll");
  }

  function openDelay(id) {
    const order = TF.getDB().orders.find(function (entry) { return entry.id === id; });
    if (!order) return;
    $("#modalRoot").innerHTML = '<div class="modal-overlay" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="delayTitle"><div class="modal-head"><div><span class="eyebrow">Guest communication</span><h2 id="delayTitle">Flag order delay</h2><p>Table ' + String(order.table).padStart(2, "0") + " · " + TF.escapeHTML(order.id) + '</p></div><button class="icon-btn" type="button" data-close-modal aria-label="Close">' + TF.icon("close", 19) + '</button></div><form id="delayForm"><input type="hidden" name="orderId" value="' + TF.escapeHTML(order.id) + '"><div class="form-field"><label for="delayMinutes">Expected additional delay</label><select class="select" id="delayMinutes" name="minutes"><option value="5">5 minutes</option><option value="10" selected>10 minutes</option><option value="15">15 minutes</option><option value="20">20 minutes</option><option value="30">30 minutes</option></select></div><div class="form-field" style="margin-top:15px"><label for="delayReason">Reason</label><select class="select" id="delayReason" name="reason"><option>The kitchen is busier than usual</option><option>An ingredient is being restocked</option><option>Your dish needs a little more time</option><option>We are correcting part of your order</option></select></div><p class="small muted" style="margin:14px 0 0">The delay will appear on the guest’s live order tracker and kitchen ticket.</p><div class="modal-actions"><button class="btn btn-secondary" type="button" data-close-modal>Cancel</button><button class="btn btn-accent" type="submit">Notify guest</button></div></form></section></div>';
    document.body.classList.add("no-scroll");
  }

  function openResolve(id) {
    const complaint = TF.getDB().complaints.find(function (entry) { return entry.id === id; });
    if (!complaint) return;
    $("#modalRoot").innerHTML = '<div class="modal-overlay" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="resolveTitle"><div class="modal-head"><div><span class="eyebrow">Resolve guest issue</span><h2 id="resolveTitle">' + TF.escapeHTML(complaint.type) + '</h2><p>Table ' + String(complaint.table).padStart(2, "0") + " · " + TF.escapeHTML(complaint.guestName) + '</p></div><button class="icon-btn" type="button" data-close-modal aria-label="Close">' + TF.icon("close", 19) + '</button></div><div class="card" style="padding:14px;box-shadow:none"><p style="margin:0;font-size:13px">"' + TF.escapeHTML(complaint.message) + '"</p></div><form id="resolveForm" style="margin-top:17px"><input type="hidden" name="complaintId" value="' + TF.escapeHTML(complaint.id) + '"><div class="form-field"><label for="resolution">Resolution / action taken</label><textarea class="textarea" id="resolution" name="resolution" required minlength="3" maxlength="500" placeholder="e.g. Spoke with the guest and replaced the dish…"></textarea></div><div class="modal-actions"><button class="btn btn-secondary" type="button" data-close-modal>Cancel</button><button class="btn btn-primary" type="submit">Mark resolved</button></div></form></section></div>';
    document.body.classList.add("no-scroll");
  }

  function viewResolution(id) {
    const complaint = TF.getDB().complaints.find(function (entry) { return entry.id === id; });
    if (!complaint) return;
    $("#modalRoot").innerHTML = '<div class="modal-overlay" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="resolutionTitle"><div class="modal-head"><div><span class="eyebrow">Resolved complaint</span><h2 id="resolutionTitle">' + TF.escapeHTML(complaint.type) + '</h2><p>Table ' + String(complaint.table).padStart(2, "0") + " · " + TF.timeAgo(complaint.updatedAt) + '</p></div><button class="icon-btn" type="button" data-close-modal aria-label="Close">' + TF.icon("close", 19) + '</button></div><div class="card" style="padding:15px;box-shadow:none"><strong class="small">Guest message</strong><p style="margin:7px 0 0">' + TF.escapeHTML(complaint.message) + '</p></div><div class="card" style="margin-top:12px;padding:15px;box-shadow:none;background:var(--green-soft)"><strong class="small">Resolution</strong><p style="margin:7px 0 0">' + TF.escapeHTML(complaint.resolution || "Resolved by reception") + "</p></div><div class="modal-actions"><button class="btn btn-primary" type="button" data-close-modal>Done</button></div></section></div>';
    document.body.classList.add("no-scroll");
  }

  function completeOrder(id) {
    const order = TF.setOrderStatus(id, "completed");
    if (!order) return;
    closeModal();
    render();
    toast("Table " + String(order.table).padStart(2, "0") + " order completed · " + TF.formatMoney(order.total), "success");
  }

  function closeModal() {
    $("#modalRoot").innerHTML = "";
    document.body.classList.remove("no-scroll");
  }

  function exportReport() {
    const db = TF.getDB();
    const lines = [
      "Juniper & Flame — Service Report",
      "Generated," + new Date().toLocaleString(),
      "",
      "ORDER ID,TABLE,GUEST,STATUS,ITEMS,TOTAL,CREATED,DELAYED,RATING",
      ...db.orders.map(function (order) {
        return [order.id, order.table, '"' + order.guestName.replace(/"/g, '""') + '"', order.status, '"' + order.items.map(function (item) { return item.quantity + "x " + item.name; }).join("; ").replace(/"/g, '""') + '"', order.total.toFixed(2), order.createdAt, order.delayed ? "+" + order.delayMinutes + "m" : "No", order.rating || ""].join(",");
      }),
      "",
      "COMPLAINT ID,TABLE,TYPE,STATUS,MESSAGE,RESOLUTION",
      ...db.complaints.map(function (complaint) {
        return [complaint.id, complaint.table, complaint.type, complaint.status, '"' + complaint.message.replace(/"/g, '""') + '"', '"' + (complaint.resolution || "").replace(/"/g, '""') + '"'].join(",");
      })
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "juniper-flame-report-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    toast("Service report exported", "success");
  }

  document.addEventListener("click", function (event) {
    const view = event.target.closest("[data-view-order]");
    if (view) openOrderDetails(view.dataset.viewOrder);
    const complete = event.target.closest("[data-complete-order], [data-modal-complete]");
    if (complete) completeOrder(complete.dataset.completeOrder || complete.dataset.modalComplete);
    const delay = event.target.closest("[data-delay-order], [data-modal-delay]");
    if (delay) openDelay(delay.dataset.delayOrder || delay.dataset.modalDelay);
    const resolve = event.target.closest("[data-resolve-complaint]");
    if (resolve) openResolve(resolve.dataset.resolveComplaint);
    const resolution = event.target.closest("[data-view-resolution]");
    if (resolution) viewResolution(resolution.dataset.viewResolution);
    const clear = event.target.closest("[data-clear-delay]");
    if (clear) {
      TF.clearDelay(clear.dataset.clearDelay);
      render();
      toast("Delay notice cleared", "success");
    }
    const complaintTab = event.target.closest("[data-complaint-filter]");
    if (complaintTab) {
      complaintFilter = complaintTab.dataset.complaintFilter;
      $$(".tab-button").forEach(function (button) { button.classList.toggle("active", button === complaintTab); });
      renderComplaints();
    }
    const closeModalButton = event.target.closest("button[data-close-modal]");
    if (event.target.classList.contains("modal-overlay") || closeModalButton) closeModal();
    if (event.target.closest("#exportReport")) exportReport();
  });

  document.addEventListener("submit", function (event) {
    if (event.target.id === "delayForm") {
      event.preventDefault();
      const data = new FormData(event.target);
      TF.delayOrder(data.get("orderId"), data.get("minutes"), data.get("reason"));
      closeModal();
      render();
      toast("Delay posted to the guest and kitchen", "success");
    }
    if (event.target.id === "resolveForm") {
      event.preventDefault();
      const data = new FormData(event.target);
      TF.resolveComplaint(data.get("complaintId"), data.get("resolution"), "resolved");
      closeModal();
      render();
      toast("Complaint marked as resolved", "success");
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && $("#modalRoot").children.length) closeModal();
  });

  $("#orderFilter").addEventListener("change", function (event) { orderFilter = event.target.value; renderOrders(); });
  $("#orderSearch").addEventListener("input", function (event) { orderSearch = event.target.value; renderOrders(); });
  TF.subscribe(render);
  window.addEventListener("tableflow:change", render);
  setInterval(render, 30000);
  $("#statActiveIcon").innerHTML = TF.icon("table", 22);
  $("#statSalesIcon").innerHTML = TF.icon("bag", 21);
  $("#statDelayedIcon").innerHTML = TF.icon("clock", 22);
  $("#statComplaintIcon").innerHTML = TF.icon("alert", 22);
  $("#exportIcon").innerHTML = TF.icon("note", 17);
  $("#newOrderIcon").innerHTML = TF.icon("plus", 17);
  render();
})();