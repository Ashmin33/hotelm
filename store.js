(function () {
  "use strict";

  const DB_KEY = "tableflow_db_v1";
  const CHANNEL_NAME = "tableflow_realtime";
  const ORDER_STAGES = ["received", "preparing", "ready", "completed"];
  const COLLECTIONS = {
    orders: "orders",
    orderEvents: "order-events",
    feedback: "feedback",
    complaints: "complaints",
    complaintEvents: "complaint-events"
  };
  const DEFAULT_OWNER_PIN = "1234";
  const stageLabels = {
    received: "Order received",
    preparing: "Being prepared",
    ready: "Ready to serve",
    completed: "Completed"
  };

  const ergo = window.ergo || null;
  let sharedMode = Boolean(
    ergo && ergo.shared &&
    typeof ergo.shared.add === "function" &&
    typeof ergo.shared.list === "function"
  );
  let channel = null;
  try {
    channel = "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL_NAME) : null;
  } catch (_) {
    channel = null;
  }

  let legacyMemory = null;
  let recordSets = emptyRecordSets();
  const pending = {};
  Object.keys(COLLECTIONS).forEach(function (name) { pending[name] = new Map(); });
  const queued = new Set();
  let sharedState = emptySharedState();
  let deviceSettings = { sound: true, kitchenFilter: "all" };
  let writeChain = Promise.resolve();
  let refreshInFlight = null;
  let resetting = false;
  let lastSignature = "";
  let resolveReady;
  const ready = new Promise(function (resolve) { resolveReady = resolve; });

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function emptyRecordSets() {
    return {
      orders: new Map(),
      orderEvents: new Map(),
      feedback: new Map(),
      complaints: new Map(),
      complaintEvents: new Map()
    };
  }

  function createMenu() {
    return [
      {
        id: "m1",
        name: "Garden Harvest Bowl",
        description: "Roasted seasonal vegetables, herbed grains, avocado and lemon tahini.",
        price: 14.5,
        category: "Mains",
        prep: 15,
        badge: "Popular",
        dietary: ["Vegetarian", "Gluten free"],
        image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m2",
        name: "Firewood Margherita",
        description: "San Marzano tomato, fior di latte, basil and cold-pressed olive oil.",
        price: 16,
        category: "Mains",
        prep: 18,
        badge: "Wood fired",
        dietary: ["Vegetarian"],
        image: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m3",
        name: "Citrus Herb Salmon",
        description: "Pan-roasted salmon, charred greens, crushed potatoes and herb butter.",
        price: 24,
        category: "Mains",
        prep: 22,
        badge: "Chef's pick",
        dietary: ["Gluten free"],
        image: "https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m4",
        name: "Truffle Smash Burger",
        description: "Dry-aged beef, aged cheddar, pickles, truffle mayo and brioche.",
        price: 19.5,
        category: "Mains",
        prep: 20,
        badge: "",
        dietary: [],
        image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m5",
        name: "Crispy Calamari",
        description: "Lemon pepper calamari, smoked paprika and roasted garlic aioli.",
        price: 12,
        category: "Starters",
        prep: 10,
        badge: "To share",
        dietary: [],
        image: "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m6",
        name: "Whipped Feta & Flatbread",
        description: "Creamy whipped feta, hot honey, thyme and warm sourdough flatbread.",
        price: 11,
        category: "Starters",
        prep: 8,
        badge: "Vegetarian",
        dietary: ["Vegetarian"],
        image: "https://images.unsplash.com/photo-1572695157366-5e585ab2b69f?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m7",
        name: "Burrata & Heirloom Tomato",
        description: "Creamy burrata, heirloom tomatoes, basil oil and aged balsamic.",
        price: 13.5,
        category: "Starters",
        prep: 8,
        badge: "Fresh",
        dietary: ["Vegetarian", "Gluten free"],
        image: "https://images.unsplash.com/photo-1608897013039-887f21d8c804?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m8",
        name: "Brown Butter Gnocchi",
        description: "Pillowy gnocchi, wild mushrooms, brown butter, sage and parmesan.",
        price: 18,
        category: "Mains",
        prep: 16,
        badge: "",
        dietary: ["Vegetarian"],
        image: "https://images.unsplash.com/photo-1551183053-bf91a1d81141?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m9",
        name: "Charred Broccolini",
        description: "Tenderstem broccoli, chili crunch, toasted almonds and lemon.",
        price: 8.5,
        category: "Sides",
        prep: 9,
        badge: "Vegan",
        dietary: ["Vegan", "Gluten free"],
        image: "https://images.unsplash.com/photo-1584270354949-c26b0d5b4a0c?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m10",
        name: "Parmesan Truffle Fries",
        description: "Crisp golden fries, parmesan, parsley and truffle sea salt.",
        price: 7.5,
        category: "Sides",
        prep: 10,
        badge: "Popular",
        dietary: ["Vegetarian"],
        image: "https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m11",
        name: "Basque Cheesecake",
        description: "Caramelized baked cheesecake with macerated seasonal berries.",
        price: 9.5,
        category: "Desserts",
        prep: 5,
        badge: "House favorite",
        dietary: ["Vegetarian"],
        image: "https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m12",
        name: "Dark Chocolate Fondant",
        description: "Molten dark chocolate cake, vanilla bean gelato and cocoa nib.",
        price: 10.5,
        category: "Desserts",
        prep: 12,
        badge: "",
        dietary: ["Vegetarian"],
        image: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m13",
        name: "Blood Orange Spritz",
        description: "Blood orange, rosemary, sparkling citrus and a whisper of vanilla.",
        price: 7,
        category: "Drinks",
        prep: 4,
        badge: "Zero proof",
        dietary: ["Vegan", "Gluten free"],
        image: "https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m14",
        name: "Cold Brew Tonic",
        description: "Single-origin cold brew, artisan tonic, orange oils and ice.",
        price: 6.5,
        category: "Drinks",
        prep: 3,
        badge: "",
        dietary: ["Vegan", "Gluten free"],
        image: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80"
      },
      {
        id: "m15",
        name: "Berry Mint Cooler",
        description: "Mixed berries, fresh mint, lime and lightly sparkling spring water.",
        price: 7.5,
        category: "Drinks",
        prep: 4,
        badge: "Refreshing",
        dietary: ["Vegan", "Gluten free"],
        image: "https://images.unsplash.com/photo-1546173159-315724a31696?auto=format&fit=crop&w=800&q=80"
      }
    ];
  }

  function initialDB() {
    return {
      version: 1,
      restaurant: "Juniper & Flame",
      menu: createMenu(),
      orders: [],
      feedback: [],
      complaints: [],
      sequence: 1040,
      settings: { sound: true, kitchenFilter: "all" }
    };
  }

  function emptySharedState() {
    return {
      version: 1,
      restaurant: "Juniper & Flame",
      menu: createMenu(),
      orders: [],
      feedback: [],
      complaints: [],
      sequence: 1040,
      settings: { sound: true, kitchenFilter: "all" }
    };
  }

  function normalizeOrder(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const now = new Date().toISOString();
    const status = ORDER_STAGES.includes(source.status) ? source.status : "received";
    const items = (Array.isArray(source.items) ? source.items : []).map(function (item) {
      return {
        id: String(item.id || ""),
        name: String(item.name || "Menu item").slice(0, 100),
        price: Math.max(0, Number(item.price) || 0),
        quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
        note: String(item.note || "").slice(0, 180)
      };
    });
    const calculatedSubtotal = items.reduce(function (sum, item) {
      return sum + item.price * item.quantity;
    }, 0);
    const subtotal = Number.isFinite(Number(source.subtotal)) ? Number(source.subtotal) : calculatedSubtotal;
    const serviceCharge = Number.isFinite(Number(source.serviceCharge)) ? Number(source.serviceCharge) : subtotal * 0.05;
    const tax = Number.isFinite(Number(source.tax)) ? Number(source.tax) : subtotal * 0.08;
    const createdAt = source.createdAt || now;
    const stageTimes = source.stageTimes && typeof source.stageTimes === "object" ? { ...source.stageTimes } : {};
    if (!stageTimes.received) stageTimes.received = createdAt;
    return {
      id: String(source.id || "JF-ORDER-" + Date.now().toString(36).toUpperCase()),
      table: Math.min(6, Math.max(1, Number(source.table) || 1)),
      guestName: String(source.guestName || "Guest").slice(0, 50),
      items: items,
      notes: String(source.notes || "").slice(0, 300),
      status: status,
      createdAt: createdAt,
      updatedAt: source.updatedAt || createdAt,
      stageTimes: stageTimes,
      subtotal: subtotal,
      serviceCharge: serviceCharge,
      tax: tax,
      total: Number.isFinite(Number(source.total)) ? Number(source.total) : subtotal + serviceCharge + tax,
      delayed: status !== "completed" && Boolean(source.delayed),
      delayMinutes: Math.max(0, Number(source.delayMinutes) || 0),
      delayReason: String(source.delayReason || "").slice(0, 160),
      delayedAt: source.delayedAt || null,
      delayHistory: Array.isArray(source.delayHistory) ? source.delayHistory : [],
      complaintIds: Array.isArray(source.complaintIds) ? source.complaintIds : [],
      rating: source.rating == null ? null : Math.min(5, Math.max(1, Number(source.rating) || 1)),
      servedAt: source.servedAt || (status === "completed" ? source.updatedAt || createdAt : null)
    };
  }

  function normalizeComplaint(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const now = new Date().toISOString();
    return {
      id: String(source.id || "C-" + Date.now().toString(36).toUpperCase()),
      orderId: String(source.orderId || ""),
      table: Math.min(6, Math.max(0, Number(source.table) || 0)),
      guestName: String(source.guestName || "Guest").slice(0, 50),
      type: String(source.type || "Service").slice(0, 50),
      message: String(source.message || "").slice(0, 600),
      status: source.status === "resolved" ? "resolved" : "open",
      priority: source.priority === "high" ? "high" : "normal",
      createdAt: source.createdAt || now,
      updatedAt: source.updatedAt || source.createdAt || now,
      resolvedAt: source.resolvedAt || null,
      resolution: String(source.resolution || "").slice(0, 500)
    };
  }

  function normalizeFeedback(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    return {
      id: String(source.id || "F-" + Date.now().toString(36).toUpperCase()),
      orderId: String(source.orderId || ""),
      table: Math.min(6, Math.max(0, Number(source.table) || 0)),
      rating: Math.min(5, Math.max(1, Number(source.rating) || 5)),
      comment: String(source.comment || "").trim().slice(0, 500),
      tags: Array.isArray(source.tags) ? source.tags.slice(0, 5) : [],
      createdAt: source.createdAt || new Date().toISOString()
    };
  }

  function normalizeDB(raw) {
    const base = initialDB();
    if (!raw || typeof raw !== "object") return base;
    return {
      ...base,
      ...raw,
      menu: Array.isArray(raw.menu) && raw.menu.length ? raw.menu : base.menu,
      orders: Array.isArray(raw.orders) ? raw.orders.map(normalizeOrder) : [],
      feedback: Array.isArray(raw.feedback) ? raw.feedback.map(normalizeFeedback) : [],
      complaints: Array.isArray(raw.complaints) ? raw.complaints.map(normalizeComplaint) : [],
      settings: { ...base.settings, ...(raw.settings || {}) },
      sequence: Number(raw.sequence) || base.sequence
    };
  }

  function readLegacy() {
    if (legacyMemory) return clone(legacyMemory);
    try {
      const stored = localStorage.getItem(DB_KEY);
      legacyMemory = stored ? normalizeDB(JSON.parse(stored)) : initialDB();
    } catch (_) {
      legacyMemory = initialDB();
    }
    return clone(legacyMemory);
  }

  function persistLegacy(db, action) {
    legacyMemory = normalizeDB(db);
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(legacyMemory));
    } catch (_) {
      // The app remains usable in restricted/private browsing contexts.
    }
    const detail = { action: action || "update", at: Date.now() };
    if (channel) {
      try { channel.postMessage(detail); } catch (_) {}
    }
    emitChange(action || "update");
    return clone(legacyMemory);
  }

  function updateLegacy(mutator, action) {
    const db = readLegacy();
    const result = mutator(db);
    persistLegacy(db, action);
    return result === undefined ? clone(db) : clone(result);
  }

  function generateLegacyOrderId(db, tableNumber) {
    db.sequence += 1;
    return "JF-T" + String(tableNumber).padStart(2, "0") + "-" + db.sequence;
  }

  function buildOrder(payload, id) {
    const now = new Date().toISOString();
    const table = Math.min(6, Math.max(1, Number(payload.table) || 1));
    const items = (payload.items || []).map(function (item) {
      return {
        id: String(item.id || ""),
        name: String(item.name || "").slice(0, 100),
        price: Math.max(0, Number(item.price) || 0),
        quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
        note: String(item.note || "").slice(0, 180)
      };
    }).filter(function (item) { return item.quantity > 0 && item.name; });
    const subtotal = items.reduce(function (sum, item) {
      return sum + item.price * item.quantity;
    }, 0);
    const serviceCharge = subtotal * 0.05;
    const tax = subtotal * 0.08;
    return normalizeOrder({
      id: id,
      table: table,
      guestName: String(payload.guestName || "Guest").trim().slice(0, 50) || "Guest",
      items: items,
      notes: String(payload.notes || "").trim().slice(0, 300),
      status: "received",
      createdAt: now,
      updatedAt: now,
      stageTimes: { received: now },
      subtotal: subtotal,
      serviceCharge: serviceCharge,
      tax: tax,
      total: subtotal + serviceCharge + tax,
      delayed: false,
      delayMinutes: 0,
      delayReason: "",
      delayHistory: [],
      complaintIds: [],
      rating: null,
      servedAt: null
    });
  }

  function createSharedOrderId(table) {
    let id;
    do {
      const time = Date.now().toString(36).slice(-6).toUpperCase();
      const random = Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, "X");
      id = "JF-T" + String(table).padStart(2, "0") + "-" + time + random;
    } while (sharedState.orders.some(function (order) { return order.id === id; }));
    return id;
  }

  function eventId(prefix) {
    return prefix + "-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 8).toUpperCase();
  }

  function recordValue(entry) {
    if (entry && typeof entry === "object" && Object.prototype.hasOwnProperty.call(entry, "value")) {
      return entry.value;
    }
    return entry;
  }

  function recordKey(collection, entry, value) {
    if (value && value.id) return String(value.id);
    if (entry && entry.key) return String(entry.key);
    return collection + "-" + Math.random().toString(36).slice(2);
  }

  function sortedByDate(items, field) {
    return items.slice().sort(function (a, b) {
      return new Date(a[field] || 0) - new Date(b[field] || 0);
    });
  }

  function rebuildShared() {
    const orders = Array.from(recordSets.orders.values()).map(normalizeOrder);
    const orderMap = new Map(orders.map(function (order) { return [order.id, order]; }));
    const orderEvents = sortedByDate(Array.from(recordSets.orderEvents.values()), "at");

    orderEvents.forEach(function (event) {
      const order = orderMap.get(event.orderId);
      if (!order) return;
      const at = event.at || new Date().toISOString();
      if (event.kind === "status" && ORDER_STAGES.includes(event.status)) {
        order.status = event.status;
        order.updatedAt = at;
        order.stageTimes = order.stageTimes || {};
        order.stageTimes[event.status] = event.stageAt || at;
        if (event.status === "completed") {
          order.servedAt = event.stageAt || at;
          order.delayed = false;
        }
      }
      if (event.kind === "delay" && order.status !== "completed") {
        order.delayed = true;
        order.delayMinutes = Math.max(1, Number(event.minutes) || 10);
        order.delayReason = String(event.reason || "Kitchen is busy").slice(0, 160);
        order.delayedAt = at;
        order.updatedAt = at;
        order.delayHistory = order.delayHistory || [];
        order.delayHistory.push({
          id: event.id,
          minutes: order.delayMinutes,
          reason: order.delayReason,
          at: at,
          clearedAt: null
        });
      }
      if (event.kind === "delay-clear") {
        order.delayed = false;
        order.delayMinutes = 0;
        order.delayReason = "";
        order.updatedAt = at;
        order.delayHistory = order.delayHistory || [];
        const activeDelay = order.delayHistory.slice().reverse().find(function (entry) { return !entry.clearedAt; });
        if (activeDelay) activeDelay.clearedAt = at;
        order.delayHistory.push({ id: event.id, minutes: 0, reason: "Delay cleared", at: at, clearedAt: at, clear: true });
      }
    });

    const complaints = Array.from(recordSets.complaints.values()).map(normalizeComplaint);
    const complaintMap = new Map(complaints.map(function (complaint) { return [complaint.id, complaint]; }));
    const complaintEvents = sortedByDate(Array.from(recordSets.complaintEvents.values()), "at");
    complaintEvents.forEach(function (event) {
      const complaint = complaintMap.get(event.complaintId);
      if (!complaint) return;
      if (event.kind === "resolved") {
        complaint.status = "resolved";
        complaint.resolution = String(event.resolution || "Resolved by reception").slice(0, 500);
        complaint.updatedAt = event.at;
        complaint.resolvedAt = event.at;
      }
      if (event.kind === "reopened") {
        complaint.status = "open";
        complaint.updatedAt = event.at;
        complaint.resolvedAt = null;
        complaint.resolution = "";
      }
    });

    complaints.forEach(function (complaint) {
      if (!complaint.orderId) return;
      const order = orderMap.get(complaint.orderId);
      if (order && !order.complaintIds.includes(complaint.id)) order.complaintIds.push(complaint.id);
    });

    const feedback = Array.from(recordSets.feedback.values()).map(normalizeFeedback);
    sortedByDate(feedback, "createdAt").forEach(function (entry) {
      if (!entry.orderId) return;
      const order = orderMap.get(entry.orderId);
      if (order) order.rating = entry.rating;
    });

    orders.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    feedback.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    complaints.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    sharedState = {
      version: 1,
      restaurant: "Juniper & Flame",
      menu: createMenu(),
      orders: orders,
      feedback: feedback,
      complaints: complaints,
      sequence: 1040 + orders.length,
      settings: { ...deviceSettings }
    };
  }

  function sharedSignature() {
    return JSON.stringify({
      orders: sharedState.orders,
      feedback: sharedState.feedback,
      complaints: sharedState.complaints
    });
  }

  function emitChange(action) {
    window.dispatchEvent(new CustomEvent("tableflow:change", { detail: { action: action || "update", at: Date.now() } }));
  }

  function emitIfChanged(action, force) {
    const signature = sharedSignature();
    if (force || signature !== lastSignature) {
      lastSignature = signature;
      emitChange(action);
    }
  }

  function reportError(message) {
    window.dispatchEvent(new CustomEvent("tableflow:error", { detail: { message: message } }));
  }

  function getDB() {
    if (sharedMode) {
      const snapshot = clone(sharedState);
      snapshot.settings = { ...deviceSettings };
      return snapshot;
    }
    return readLegacy();
  }

  function fetchCollection(collection) {
    return ergo.shared.list(COLLECTIONS[collection] + "/").then(function (result) {
      if (Array.isArray(result)) return result;
      if (result && Array.isArray(result.items)) return result.items;
      return [];
    });
  }

  function replaceFromRemote(remote) {
    const next = emptyRecordSets();
    Object.keys(COLLECTIONS).forEach(function (collection) {
      (remote[collection] || []).forEach(function (entry) {
        const raw = recordValue(entry);
        let value = raw;
        if (typeof raw === "string") {
          try { value = JSON.parse(raw); } catch (_) { return; }
        }
        if (!value || typeof value !== "object") return;
        next[collection].set(recordKey(collection, entry, value), value);
      });
      pending[collection].forEach(function (value, key) {
        if (!next[collection].has(key)) next[collection].set(key, value);
      });
    });
    recordSets = next;
    rebuildShared();
  }

  function loadRemote() {
    const remote = {};
    return Promise.all(Object.keys(COLLECTIONS).map(function (collection) {
      return fetchCollection(collection).then(function (items) { remote[collection] = items; });
    })).then(function () {
      replaceFromRemote(remote);
      lastSignature = sharedSignature();
    });
  }

  function refreshShared(showError) {
    if (!sharedMode || resetting) return Promise.resolve();
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = loadRemote().then(function () {
      emitIfChanged("sync", false);
    }).catch(function () {
      if (showError) reportError("Live sync is temporarily unavailable. Your screen will keep retrying.");
    }).finally(function () {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  function saveWithRetry(collection, value) {
    let attempt = 0;
    function run() {
      attempt += 1;
      return Promise.resolve(ergo.shared.add(COLLECTIONS[collection], clone(value))).catch(function (error) {
        if (attempt >= 3) throw error;
        return new Promise(function (resolve) { setTimeout(resolve, attempt * 450); }).then(run);
      });
    }
    return run();
  }

  function queueRecord(collection, value) {
    pending[collection].set(value.id, clone(value));
    const token = collection + ":" + value.id;
    if (queued.has(token) || resetting) return;
    queued.add(token);
    writeChain = writeChain.then(function () {
      return saveWithRetry(collection, value);
    }).then(function () {
      pending[collection].delete(value.id);
      queued.delete(token);
    }).catch(function () {
      queued.delete(token);
      reportError("A change could not reach live storage yet. It is still on this screen and will retry automatically.");
    });
  }

  function flushPending() {
    if (!sharedMode || resetting) return;
    Object.keys(COLLECTIONS).forEach(function (collection) {
      Array.from(pending[collection].values()).forEach(function (value) {
        queueRecord(collection, value);
      });
    });
  }

  function clearRemote() {
    return Promise.all(Object.keys(COLLECTIONS).map(function (collection) {
      return fetchCollection(collection).then(function (entries) {
        return Promise.all(entries.map(function (entry) {
          if (!entry || !entry.key || typeof ergo.shared.remove !== "function") return Promise.resolve();
          return Promise.resolve(ergo.shared.remove(entry.key)).catch(function () { return null; });
        }));
      });
    }));
  }

  function createOrder(payload) {
    if (!sharedMode) {
      return updateLegacy(function (db) {
        const table = Number(payload.table);
        const order = buildOrder(payload, generateLegacyOrderId(db, table));
        db.orders.unshift(order);
        return order;
      }, "order:create");
    }
    const table = Math.min(6, Math.max(1, Number(payload.table) || 1));
    const order = buildOrder(payload, createSharedOrderId(table));
    recordSets.orders.set(order.id, order);
    pending.orders.set(order.id, clone(order));
    rebuildShared();
    queueRecord("orders", order);
    emitIfChanged("order:create", true);
    return clone(order);
  }

  function setOrderStatus(orderId, status) {
    if (!ORDER_STAGES.includes(status)) return null;
    if (!sharedMode) {
      return updateLegacy(function (db) {
        const order = db.orders.find(function (entry) { return entry.id === orderId; });
        if (!order) return null;
        const now = new Date().toISOString();
        order.status = status;
        order.updatedAt = now;
        order.stageTimes = order.stageTimes || {};
        order.stageTimes[status] = now;
        if (status === "completed") {
          order.servedAt = now;
          order.delayed = false;
        }
        return order;
      }, "order:" + status);
    }
    const current = sharedState.orders.find(function (entry) { return entry.id === orderId; });
    if (!current) return null;
    const at = new Date().toISOString();
    const event = {
      id: eventId("OE"),
      kind: "status",
      orderId: orderId,
      status: status,
      at: at,
      stageAt: at
    };
    recordSets.orderEvents.set(event.id, event);
    pending.orderEvents.set(event.id, clone(event));
    rebuildShared();
    queueRecord("orderEvents", event);
    emitIfChanged("order:" + status, true);
    return clone(sharedState.orders.find(function (entry) { return entry.id === orderId; }) || null);
  }

  function delayOrder(orderId, minutes, reason) {
    const safeMinutes = Math.max(1, Number(minutes) || 10);
    const safeReason = String(reason || "Kitchen is busy").slice(0, 160);
    if (!sharedMode) {
      return updateLegacy(function (db) {
        const order = db.orders.find(function (entry) { return entry.id === orderId; });
        if (!order || order.status === "completed") return null;
        const now = new Date().toISOString();
        order.delayed = true;
        order.delayMinutes = safeMinutes;
        order.delayReason = safeReason;
        order.delayedAt = now;
        order.updatedAt = now;
        order.delayHistory = order.delayHistory || [];
        order.delayHistory.push({ id: eventId("DH"), minutes: safeMinutes, reason: safeReason, at: now, clearedAt: null });
        return order;
      }, "order:delay");
    }
    const current = sharedState.orders.find(function (entry) { return entry.id === orderId; });
    if (!current || current.status === "completed") return null;
    const event = {
      id: eventId("OE"),
      kind: "delay",
      orderId: orderId,
      minutes: safeMinutes,
      reason: safeReason,
      at: new Date().toISOString()
    };
    recordSets.orderEvents.set(event.id, event);
    pending.orderEvents.set(event.id, clone(event));
    rebuildShared();
    queueRecord("orderEvents", event);
    emitIfChanged("order:delay", true);
    return clone(sharedState.orders.find(function (entry) { return entry.id === orderId; }) || null);
  }

  function clearDelay(orderId) {
    if (!sharedMode) {
      return updateLegacy(function (db) {
        const order = db.orders.find(function (entry) { return entry.id === orderId; });
        if (!order) return null;
        const now = new Date().toISOString();
        order.delayed = false;
        order.delayMinutes = 0;
        order.delayReason = "";
        order.updatedAt = now;
        order.delayHistory = order.delayHistory || [];
        const activeDelay = order.delayHistory.slice().reverse().find(function (entry) { return !entry.clearedAt; });
        if (activeDelay) activeDelay.clearedAt = now;
        order.delayHistory.push({ id: eventId("DH"), minutes: 0, reason: "Delay cleared", at: now, clearedAt: now, clear: true });
        return order;
      }, "order:delay-clear");
    }
    const current = sharedState.orders.find(function (entry) { return entry.id === orderId; });
    if (!current) return null;
    const event = {
      id: eventId("OE"),
      kind: "delay-clear",
      orderId: orderId,
      at: new Date().toISOString()
    };
    recordSets.orderEvents.set(event.id, event);
    pending.orderEvents.set(event.id, clone(event));
    rebuildShared();
    queueRecord("orderEvents", event);
    emitIfChanged("order:delay-clear", true);
    return clone(sharedState.orders.find(function (entry) { return entry.id === orderId; }) || null);
  }

  function addComplaint(payload) {
    if (!sharedMode) {
      return updateLegacy(function (db) {
        const now = new Date().toISOString();
        const complaint = normalizeComplaint({
          id: "C-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 5).toUpperCase(),
          orderId: payload.orderId || "",
          table: Number(payload.table) || 0,
          guestName: payload.guestName || "Guest",
          type: payload.type || "Service",
          message: payload.message || "",
          status: "open",
          priority: payload.priority || "normal",
          createdAt: now,
          updatedAt: now,
          resolution: ""
        });
        db.complaints.unshift(complaint);
        if (payload.orderId) {
          const order = db.orders.find(function (entry) { return entry.id === payload.orderId; });
          if (order) {
            order.complaintIds = order.complaintIds || [];
            order.complaintIds.push(complaint.id);
            order.updatedAt = now;
          }
        }
        return complaint;
      }, "complaint:create");
    }
    const now = new Date().toISOString();
    const complaint = normalizeComplaint({
      id: "C-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 6).toUpperCase(),
      orderId: payload.orderId || "",
      table: Number(payload.table) || 0,
      guestName: payload.guestName || "Guest",
      type: payload.type || "Service",
      message: payload.message || "",
      status: "open",
      priority: payload.priority || "normal",
      createdAt: now,
      updatedAt: now,
      resolution: ""
    });
    recordSets.complaints.set(complaint.id, complaint);
    pending.complaints.set(complaint.id, clone(complaint));
    rebuildShared();
    queueRecord("complaints", complaint);
    emitIfChanged("complaint:create", true);
    return clone(complaint);
  }

  function resolveComplaint(id, resolution, status) {
    const finalStatus = status === "reopened" ? "reopened" : "resolved";
    const safeResolution = String(resolution || "Resolved by reception").slice(0, 500);
    if (!sharedMode) {
      return updateLegacy(function (db) {
        const complaint = db.complaints.find(function (entry) { return entry.id === id; });
        if (!complaint) return null;
        const now = new Date().toISOString();
        complaint.status = finalStatus === "resolved" ? "resolved" : "open";
        complaint.updatedAt = now;
        if (finalStatus === "resolved") {
          complaint.resolution = safeResolution;
          complaint.resolvedAt = now;
        } else {
          complaint.resolution = "";
          complaint.resolvedAt = null;
        }
        return complaint;
      }, "complaint:" + finalStatus);
    }
    const current = sharedState.complaints.find(function (entry) { return entry.id === id; });
    if (!current) return null;
    const event = {
      id: eventId("CE"),
      kind: finalStatus,
      complaintId: id,
      resolution: finalStatus === "resolved" ? safeResolution : "",
      at: new Date().toISOString()
    };
    recordSets.complaintEvents.set(event.id, event);
    pending.complaintEvents.set(event.id, clone(event));
    rebuildShared();
    queueRecord("complaintEvents", event);
    emitIfChanged("complaint:" + finalStatus, true);
    return clone(sharedState.complaints.find(function (entry) { return entry.id === id; }) || null);
  }

  function addFeedback(payload) {
    if (!sharedMode) {
      return updateLegacy(function (db) {
        const feedback = normalizeFeedback({
          id: "F-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 5).toUpperCase(),
          orderId: payload.orderId || "",
          table: Number(payload.table) || 0,
          rating: payload.rating,
          comment: payload.comment || "",
          tags: payload.tags || [],
          createdAt: new Date().toISOString()
        });
        db.feedback.unshift(feedback);
        if (payload.orderId) {
          const order = db.orders.find(function (entry) { return entry.id === payload.orderId; });
          if (order) order.rating = feedback.rating;
        }
        return feedback;
      }, "feedback:create");
    }
    const feedback = normalizeFeedback({
      id: "F-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 6).toUpperCase(),
      orderId: payload.orderId || "",
      table: Number(payload.table) || 0,
      rating: payload.rating,
      comment: payload.comment || "",
      tags: payload.tags || [],
      createdAt: new Date().toISOString()
    });
    recordSets.feedback.set(feedback.id, feedback);
    pending.feedback.set(feedback.id, clone(feedback));
    rebuildShared();
    queueRecord("feedback", feedback);
    emitIfChanged("feedback:create", true);
    return clone(feedback);
  }

  function setSetting(key, value) {
    if (!sharedMode) {
      return updateLegacy(function (db) {
        db.settings[key] = value;
        return db.settings;
      }, "settings:update");
    }
    deviceSettings = { ...deviceSettings, [key]: value };
    if (ergo.db && typeof ergo.db.set === "function") {
      Promise.resolve(ergo.db.set("tableflow_settings", clone(deviceSettings))).catch(function () {
        reportError("This device setting could not be saved.");
      });
    }
    return clone(deviceSettings);
  }

  function resetDemo() {
    if (!sharedMode) {
      legacyMemory = initialDB();
      persistLegacy(legacyMemory, "demo:reset");
      return Promise.resolve();
    }
    resetting = true;
    recordSets = emptyRecordSets();
    Object.keys(pending).forEach(function (name) { pending[name].clear(); });
    rebuildShared();
    emitIfChanged("demo:reset", true);
    writeChain = writeChain.then(clearRemote).then(function () {
      return loadRemote();
    }).catch(function () {
      reportError("Live demo data could not be fully cleared. Please try again.");
    }).finally(function () {
      resetting = false;
      emitIfChanged("demo:reset", true);
    });
    return writeChain;
  }

  function subscribe(callback) {
    const localHandler = function () { callback(getDB()); };
    window.addEventListener("tableflow:change", localHandler);
    let storageHandler = null;
    let channelHandler = null;
    if (sharedMode) {
      channelHandler = function () { window.setTimeout(function () { refreshShared(false); }, 120); };
      if (channel) channel.addEventListener("message", channelHandler);
    } else {
      storageHandler = function (event) {
        if (event.key && event.key !== DB_KEY) return;
        legacyMemory = null;
        callback(getDB());
      };
      channelHandler = function () {
        legacyMemory = null;
        callback(getDB());
      };
      window.addEventListener("storage", storageHandler);
      if (channel) channel.addEventListener("message", channelHandler);
    }
    return function () {
      window.removeEventListener("tableflow:change", localHandler);
      if (storageHandler) window.removeEventListener("storage", storageHandler);
      if (channel && channelHandler) channel.removeEventListener("message", channelHandler);
    };
  }

  function getOwnerPin() {
    if (sharedMode && ergo.db && typeof ergo.db.get === "function") {
      return Promise.resolve(ergo.db.get("tableflow_owner_pin")).then(function (value) {
        return typeof value === "string" && value ? value : DEFAULT_OWNER_PIN;
      }).catch(function () { return DEFAULT_OWNER_PIN; });
    }
    try {
      return Promise.resolve(localStorage.getItem("jf_owner_pin") || DEFAULT_OWNER_PIN);
    } catch (_) {
      return Promise.resolve(DEFAULT_OWNER_PIN);
    }
  }

  function verifyOwnerPin(pin) {
    return getOwnerPin().then(function (saved) { return String(saved) === String(pin); });
  }

  function initialize() {
    if (!sharedMode) {
      legacyMemory = readLegacy();
      resolveReady();
      return;
    }
    const settingsPromise = ergo.db && typeof ergo.db.get === "function"
      ? Promise.resolve(ergo.db.get("tableflow_settings")).then(function (saved) {
          if (saved && typeof saved === "object") deviceSettings = { ...deviceSettings, ...saved };
        }).catch(function () {})
      : Promise.resolve();
    Promise.all([settingsPromise, loadRemote()]).then(function () {
      rebuildShared();
      lastSignature = sharedSignature();
      resolveReady();
      emitChange("ready");
    }).catch(function () {
      sharedMode = false;
      legacyMemory = readLegacy();
      resolveReady();
      emitChange("ready");
      reportError("Live storage could not be reached, so this screen is using local demo mode.");
    });
  }

  if (sharedMode) {
    window.setInterval(function () {
      if (!document.hidden) refreshShared(false);
    }, 5000);
    window.setInterval(flushPending, 10000);
  }

  window.TableFlow = {
    ready: ready,
    isShared: function () { return sharedMode; },
    getDB: getDB,
    createOrder: createOrder,
    setOrderStatus: setOrderStatus,
    delayOrder: delayOrder,
    clearDelay: clearDelay,
    addComplaint: addComplaint,
    resolveComplaint: resolveComplaint,
    reopenComplaint: function (id) { return resolveComplaint(id, "", "reopened"); },
    addFeedback: addFeedback,
    setSetting: setSetting,
    resetDemo: resetDemo,
    refresh: function () { return refreshShared(true); },
    subscribe: subscribe,
    verifyOwnerPin: verifyOwnerPin,
    clone: clone,
    ORDER_STAGES: ORDER_STAGES,
    stageLabels: stageLabels,
    formatMoney: function (amount) {
      return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(amount) || 0);
    },
    timeAgo: function (dateString) {
      const seconds = Math.max(0, Math.floor((Date.now() - new Date(dateString).getTime()) / 1000));
      if (seconds < 60) return seconds < 8 ? "Just now" : seconds + "s ago";
      const minutes = Math.floor(seconds / 60);
      if (minutes < 60) return minutes + "m ago";
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return hours + "h ago";
      return Math.floor(hours / 24) + "d ago";
    },
    elapsedMinutes: function (dateString) {
      return Math.max(0, Math.floor((Date.now() - new Date(dateString).getTime()) / 60000));
    },
    escapeHTML: function (value) {
      return String(value == null ? "" : value).replace(/[&<>'"]/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[character];
      });
    },
    icon: function (name, size) {
      const icons = {
        plus: '<path d="M12 5v14M5 12h14"/>',
        minus: '<path d="M5 12h14"/>',
        bag: '<path d="M6 8h12l1 13H5L6 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
        arrow: '<path d="m9 18 6-6-6-6"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        check: '<path d="m5 12 4 4L19 6"/>',
        star: '<path d="m12 2.8 2.8 5.7 6.3.9-4.5 4.4 1 6.2-5.6-3-5.6 3 1-6.2-4.5-4.4 6.3-.9L12 2.8Z"/>',
        bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
        close: '<path d="m6 6 12 12M18 6 6 18"/>',
        note: '<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>',
        chef: '<path d="M6 14h12v7H6zM6 14a4 4 0 0 1-1-7.9A5 5 0 0 1 15 5a4.5 4.5 0 0 1-.1 9M9 17h6"/>',
        alert: '<path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5M12 18h.01"/>',
        message: '<path d="M21 12a8 8 0 0 1-8 8H5l-3 2 1-5a9 9 0 1 1 18-5Z"/>',
        table: '<path d="M4 10h16M6 10v10M18 10v10M3 6h18v4H3z"/>',
        logout: '<path d="M10 5H4v14h6M14 8l4 4-4 4M8 12h10"/>',
        download: '<path d="M12 3v12m-4-4 4 4 4-4M4 19h16"/>',
        refresh: '<path d="M20 6v5h-5M4 18v-5h5M18.5 9A7 7 0 0 0 6 6.5L4 9m16 6-2 2.5A7 7 0 0 1 5.5 15"/>',
        users: '<path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 20v-2a4 4 0 0 0-3-3.7M16 2.3a4 4 0 0 1 0 7.4"/>'
      };
      return '<svg width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] || icons.note) + "</svg>";
    }
  };

  initialize();
})();