// ─── DATA LAYER ──────────────────────────────────────────
const DB = {
  get: k => JSON.parse(localStorage.getItem(k) || 'null'),
  set: (k,v) => localStorage.setItem(k, JSON.stringify(v)),
  getArr: k => JSON.parse(localStorage.getItem(k) || '[]'),
  push: (k,v) => { const a = DB.getArr(k); a.push(v); DB.set(k,a); },
  update: (k,id,data) => {
    const a = DB.getArr(k);
    const i = a.findIndex(x => x.id === id);
    if (i !== -1) { a[i] = {...a[i], ...data}; DB.set(k,a); return true; }
    return false;
  },
  remove: (k,id) => { const a = DB.getArr(k).filter(x=>x.id!==id); DB.set(k,a); }
};

// ─── AUTH ─────────────────────────────────────────────────
const ADMIN_CREDS_KEY = 'wk_admin_creds';
let ADMIN_EMAIL = 'admin@wk.store';
let ADMIN_PASS  = 'admin123';

function loadCreds() {
  const c = DB.get(ADMIN_CREDS_KEY);
  if (c) { ADMIN_EMAIL = c.email; ADMIN_PASS = c.pass; }
}

function doAdminLogin(e) {
  e.preventDefault();
  loadCreds();
  const email = document.getElementById('adminEmail').value.trim();
  const pass  = document.getElementById('adminPass').value;
  const err   = document.getElementById('adminLoginErr');
  if (email === ADMIN_EMAIL && pass === ADMIN_PASS) {
    err.style.display = 'none';
    DB.set('wk_adminSession', true);
    document.getElementById('loginPage').style.display    = 'none';
    document.getElementById('adminDashboard').style.display = 'flex';
    initDashboard();
  } else {
    err.textContent = 'بيانات الدخول غير صحيحة';
    err.style.display = 'block';
  }
}

function adminLogout() {
  DB.set('wk_adminSession', false);
  document.getElementById('adminDashboard').style.display = 'none';
  document.getElementById('loginPage').style.display      = 'flex';
  document.getElementById('adminPass').value = '';
}

// ─── TOAST ────────────────────────────────────────────────
function toast(msg, type='info') {
  const w = document.getElementById('toastWrap');
  const ic = {ok:'✅', err:'❌', info:'💡'};
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span>${ic[type]||'💡'}</span><span>${msg}</span>`;
  w.appendChild(t);
  setTimeout(() => { t.style.opacity='0'; t.style.transition='opacity .3s'; setTimeout(()=>t.remove(),300); }, 3500);
}

// ─── ID GEN ───────────────────────────────────────────────
function genId() { return Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
function fmtPrice(p) { return Number(p).toFixed(3); }
function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ar-KW',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
}

// ─── SECTIONS ─────────────────────────────────────────────
const SECTIONS = {
  orders:'الطلبات', products:'المنتجات', categories:'الفئات',
  messages:'الرسائل', customers:'العملاء', settings:'الإعدادات'
};

function showSection(id) {
  document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
  document.getElementById('sec-'+id)?.classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const btns = document.querySelectorAll('.nav-item');
  btns.forEach(b => { if (b.getAttribute('onclick')?.includes(`'${id}'`)) b.classList.add('active'); });
  document.getElementById('topbarTitle').textContent = SECTIONS[id]||'';
  if (id==='orders')     renderOrders();
  if (id==='products')   { renderProducts(); fillCatSelect('pfCat'); }
  if (id==='categories') renderCategories();
  if (id==='messages')   renderMessages();
  if (id==='customers')  renderCustomers();
  if (id==='settings')   loadSettings();
}

// ─── INIT ─────────────────────────────────────────────────
function initDashboard() {
  renderStats();
  renderOrders();
  startPolling();
  loadSettings();
}

function renderStats() {
  const orders   = DB.getArr('wk_orders');
  const products = DB.getArr('wk_products');
  const users    = DB.getArr('wk_users');
  const pending  = orders.filter(o=>o.status==='pending').length;
  const revenue  = orders.reduce((s,o)=>s+Number(o.total),0);
  document.getElementById('statsGrid').innerHTML = `
    ${stat('📦','الطلبات',orders.length,'rgba(124,109,250,.2)','var(--primary)')}
    ${stat('⏳','قيد الانتظار',pending,'rgba(251,191,36,.15)','var(--gold)')}
    ${stat('🛍️','المنتجات',products.length,'rgba(0,212,255,.15)','var(--accent)')}
    ${stat('👥','العملاء',users.length,'rgba(16,185,129,.15)','var(--success)')}
    ${stat('💰','الإيرادات (ر.ع)',fmtPrice(revenue),'rgba(244,63,94,.15)','var(--danger)')}`;
}

function stat(ic,lbl,val,bg,clr) {
  return `<div class="stat-card">
    <div class="stat-icon" style="background:${bg};color:${clr}">${ic}</div>
    <div class="stat-info"><h3 style="color:${clr}">${val}</h3><p>${lbl}</p></div>
  </div>`;
}

// ─── ORDERS ───────────────────────────────────────────────
const STATUS_MAP = {
  pending:{ar:'قيد الانتظار',cl:'pending'},
  preparing:{ar:'جاري التجهيز',cl:'preparing'},
  shipped:{ar:'في الطريق',cl:'shipped'},
  delivered:{ar:'تم التسليم',cl:'delivered'}
};

function renderOrders() {
  const filter = document.getElementById('orderFilter')?.value || 'all';
  let orders = DB.getArr('wk_orders').sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  if (filter !== 'all') orders = orders.filter(o=>o.status===filter);

  const pending = orders.filter(o=>o.status==='pending').length;
  const badge = document.getElementById('newOrdersBadge');
  badge.textContent = pending; badge.classList.toggle('show', pending>0);

  const body = document.getElementById('ordersBody');
  if (!orders.length) {
    body.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text3);padding:32px">لا توجد طلبات</td></tr>`;
    return;
  }
  body.innerHTML = orders.map(o => {
    const s = STATUS_MAP[o.status]||{ar:o.status,cl:o.status};
    return `<tr>
      <td style="font-weight:700;color:var(--primary)">${o.orderId}</td>
      <td>${o.customerName}</td>
      <td>${o.customerPhone}</td>
      <td>${o.shippingArea}</td>
      <td style="color:var(--gold);font-weight:700">${fmtPrice(o.total)} ر.ع</td>
      <td><span class="status ${s.cl}">${s.ar}</span></td>
      <td style="color:var(--text3)">${fmtDate(o.createdAt)}</td>
      <td><button class="btn btn-ghost" onclick="openOrderDetail('${o.id}')" style="padding:7px 14px;font-size:12px">
        <i class="fa-solid fa-pen-to-square"></i> إدارة
      </button></td>
    </tr>`;
  }).join('');
  renderStats();
}

// ─── DELIVERY DATETIME HELPERS ──────────────────────────────
function fmtDelivery(date, time) {
  if (!date) return '';
  try {
    const d = new Date(date + 'T' + (time || '12:00'));
    return d.toLocaleString('ar-KW', {
      weekday:'long', year:'numeric', month:'long',
      day:'numeric', hour:'2-digit', minute:'2-digit'
    });
  } catch(e) { return date + (time ? ' ' + time : ''); }
}

function updateDeliveryPreview() {
  const date = document.getElementById('odDate')?.value;
  const time = document.getElementById('odTime')?.value;
  const prev = document.getElementById('deliveryPreview');
  if (!prev) return;
  if (date) {
    prev.textContent = '📅 ' + fmtDelivery(date, time);
    prev.style.color = 'var(--accent)';
  } else {
    prev.textContent = 'سيظهر هنا بعد اختيار التاريخ والوقت';
  }
}

let currentOrderId = null;
function openOrderDetail(id) {
  const order = DB.getArr('wk_orders').find(o=>o.id===id);
  if (!order) return;
  currentOrderId = id;
  document.getElementById('ordersTableWrap').style.display = 'none';
  const detail = document.getElementById('orderDetail');
  detail.classList.add('active');

  const s = STATUS_MAP[order.status]||{ar:order.status,cl:order.status};
  document.getElementById('odId').textContent = order.orderId;
  document.getElementById('odStatus').innerHTML = `<span class="status ${s.cl}">${s.ar}</span>`;

  document.getElementById('odInfoGrid').innerHTML = `
    ${oi('👤 العميل',order.customerName)}
    ${oi('📱 الهاتف',order.customerPhone)}
    ${oi('📧 البريد',order.customerEmail)}
    ${oi('📍 المنطقة',order.shippingArea)}
    ${oi('📝 ملاحظات',order.notes||'—')}
    ${oi('⏰ تاريخ الطلب',fmtDate(order.createdAt))}
    ${order.mapLink?`<div class="od-info-item" style="grid-column:1/-1"><label>🗺️</label><p><a href="${order.mapLink}" target="_blank" style="color:var(--primary)">عرض على الخريطة</a></p></div>`:''}`;

  document.getElementById('odItems').innerHTML = (order.items||[]).map(i=>`
    <tr><td>${i.name}</td><td>${fmtPrice(i.price)} ر.ع</td><td>${i.qty}</td>
    <td style="color:var(--gold);font-weight:700">${fmtPrice(i.price*i.qty)} ر.ع</td></tr>`).join('') +
    `<tr><td colspan="3" style="font-weight:800;text-align:right;padding-top:14px">الإجمالي</td>
    <td style="color:var(--gold);font-weight:800;font-size:16px;padding-top:14px">${fmtPrice(order.total)} ر.ع</td></tr>`;

  document.getElementById('odStatusSel').value = order.status;
  // Restore date+time inputs from saved raw values
  const raw = order.deliveryDateRaw || {};
  document.getElementById('odDate').value = raw.date || '';
  document.getElementById('odTime').value = raw.time || '';
  updateDeliveryPreview();
  detail.scrollIntoView({behavior:'smooth'});
}

function oi(lbl,val) {
  return `<div class="od-info-item"><label>${lbl}</label><p>${val||'—'}</p></div>`;
}

function closeOrderDetail() {
  document.getElementById('orderDetail').classList.remove('active');
  document.getElementById('ordersTableWrap').style.display = '';
  currentOrderId = null;
}

function updateOrderStatus() {
  if (!currentOrderId) return;
  const status = document.getElementById('odStatusSel').value;
  const date   = document.getElementById('odDate').value;
  const time   = document.getElementById('odTime').value;
  const deliveryTime = date ? fmtDelivery(date, time) : '';
  const order  = DB.getArr('wk_orders').find(o=>o.id===currentOrderId);
  if (!order) return;

  // Build status history
  const STATUS_IDX = ['pending','preparing','shipped','delivered'];
  const curIdx = STATUS_IDX.indexOf(order.status);
  const newIdx = STATUS_IDX.indexOf(status);
  const history = order.statusHistory || [order.createdAt];
  if (newIdx > curIdx) {
    for (let i = history.length; i <= newIdx; i++) history.push(new Date().toISOString());
  }

  DB.update('wk_orders', currentOrderId, {
    status, deliveryTime,
    deliveryDateRaw: date ? {date, time} : null,
    statusHistory: history
  });

  // Write customer notification
  const s = STATUS_MAP[status];
  const notifTitles = {
    pending: '💻 تم استلام طلبك',
    preparing: '📦 طلبك قيد التجهيز',
    shipped: '🚚 طلبك في الطريق إليك',
    delivered: '✅ تم تسليم طلبك بنجاح'
  };
  if (order.userId) {
    DB.push('wk_notifications', {
      id: genId(),
      userId: order.userId,
      orderId: order.id,
      orderNum: order.orderId,
      status,
      title: notifTitles[status] || '🔔 تحديث الطلب',
      message: `تم تحديث حالة طلبك ${order.orderId} إلى: ${s?.ar||status}`,
      deliveryTime: deliveryTime,
      createdAt: new Date().toISOString(),
      read: false
    });
  }

  toast('تم تحديث حالة الطلب ✅', 'ok');
  openOrderDetail(currentOrderId);
}

function sendWhatsAppUpdate() {
  if (!currentOrderId) return;
  const order = DB.getArr('wk_orders').find(o=>o.id===currentOrderId);
  if (!order) return;
  const status = document.getElementById('odStatusSel').value;
  const date   = document.getElementById('odDate').value;
  const time   = document.getElementById('odTime').value;
  const deliveryTime = date ? fmtDelivery(date, time) : '';
  const s = STATUS_MAP[status];
  const msg = encodeURIComponent(
`🔔 *تحديث طلبك - ${order.orderId}*
الحالة: ${s?.ar||status}${deliveryTime ? '\n📅 موعد التوصيل: ' + deliveryTime : ''}

شكراً لتعاملك مع WK Store 👋`);
  window.open(`https://wa.me/965${order.customerPhone}?text=${msg}`, '_blank');
}

// ─── PRODUCTS ─────────────────────────────────────────────
function saveProduct() {
  const id   = document.getElementById('editProductId').value;
  const name = document.getElementById('pfName').value.trim();
  const cat  = document.getElementById('pfCat').value;
  const price  = parseFloat(document.getElementById('pfPrice').value);
  const stock  = parseInt(document.getElementById('pfStock').value);
  const desc   = document.getElementById('pfDesc').value.trim();
  const featured = document.getElementById('pfFeatured').checked;
  const imgs = [...document.querySelectorAll('#imgInputs input')].map(i=>i.value.trim()).filter(Boolean);

  if (!name || isNaN(price) || isNaN(stock)) { toast('يرجى ملء جميع الحقول المطلوبة', 'err'); return; }

  const data = { name, category:cat, price, stock, desc, featured, images:imgs, updatedAt:new Date().toISOString() };

  if (id) {
    DB.update('wk_products', id, data);
    toast('تم تحديث المنتج ✅', 'ok');
  } else {
    DB.push('wk_products', { id:genId(), ...data, createdAt:new Date().toISOString() });
    toast('تمت إضافة المنتج 🎉', 'ok');
  }
  resetProductForm();
  renderProducts();
}

function editProduct(id) {
  const p = DB.getArr('wk_products').find(x=>x.id===id);
  if (!p) return;
  document.getElementById('editProductId').value = id;
  document.getElementById('pfName').value = p.name;
  document.getElementById('pfCat').value  = p.category;
  document.getElementById('pfPrice').value  = p.price;
  document.getElementById('pfStock').value  = p.stock;
  document.getElementById('pfDesc').value   = p.desc||'';
  document.getElementById('pfFeatured').checked = p.featured||false;
  const inputs = document.querySelectorAll('#imgInputs input');
  (p.images||[]).forEach((url,i) => { if(inputs[i]) inputs[i].value=url; });
  document.getElementById('productFormTitle').textContent = '✏️ تعديل: ' + p.name;
  document.getElementById('productFormWrap').scrollIntoView({behavior:'smooth'});
  previewImages();
}

function deleteProduct(id) {
  if (!confirm('هل تريد حذف هذا المنتج؟')) return;
  DB.remove('wk_products', id);
  renderProducts();
  toast('تم حذف المنتج', 'info');
}

function resetProductForm() {
  document.getElementById('editProductId').value = '';
  document.getElementById('pfName').value = '';
  document.getElementById('pfPrice').value = '';
  document.getElementById('pfStock').value = '';
  document.getElementById('pfDesc').value = '';
  document.getElementById('pfFeatured').checked = false;
  document.querySelectorAll('#imgInputs input').forEach(i=>i.value='');
  document.getElementById('imgPreviews').innerHTML = '';
  document.getElementById('productFormTitle').textContent = '➕ إضافة منتج جديد';
}

function previewImages() {
  const urls = [...document.querySelectorAll('#imgInputs input')].map(i=>i.value.trim()).filter(Boolean);
  document.getElementById('imgPreviews').innerHTML = urls.map(u =>
    `<div class="img-prev"><img src="${u}" alt="" onerror="this.parentElement.innerHTML='❌'" loading="lazy"></div>`
  ).join('');
}
// Live image preview
document.addEventListener('input', e => { if(e.target.closest('#imgInputs')) previewImages(); });

function renderProducts() {
  const search = document.getElementById('prodSearch')?.value.toLowerCase()||'';
  const prods  = DB.getArr('wk_products').filter(p => !search||p.name.toLowerCase().includes(search));
  document.getElementById('prodCount').textContent = prods.length;
  const grid = document.getElementById('productsAdminGrid');
  if (!prods.length) {
    grid.innerHTML = `<p style="color:var(--text3);text-align:center;padding:40px;grid-column:1/-1">لا توجد منتجات</p>`;
    return;
  }
  grid.innerHTML = prods.map(p => {
    const img = p.images?.[0]||'';
    return `
    <div class="ap-card">
      <div class="ap-img">${img?`<img src="${img}" alt="" loading="lazy">`:p.name.charAt(0)}</div>
      <div class="ap-info">
        <div class="ap-name" title="${p.name}">${p.name}</div>
        <div class="ap-price">${fmtPrice(p.price)} ر.ع</div>
        <div style="font-size:12px;color:var(--text3);margin-bottom:8px">المخزون: ${p.stock}</div>
        <div class="ap-actions">
          <button class="btn btn-ghost" onclick="editProduct('${p.id}')"><i class="fa-solid fa-pen"></i></button>
          <button class="btn btn-danger" onclick="deleteProduct('${p.id}')"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
    </div>`;
  }).join('');
}

// ─── CATEGORIES ───────────────────────────────────────────
function fillCatSelect(selId) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  const cats = DB.getArr('wk_categories').filter(c=>c.id!=='all');
  sel.innerHTML = cats.map(c=>`<option value="${c.id}">${c.icon} ${c.name}</option>`).join('');
}

function addCategory() {
  const name = document.getElementById('catName').value.trim();
  const icon = document.getElementById('catIcon').value.trim() || '📦';
  if (!name) { toast('أدخل اسم الفئة', 'err'); return; }
  const cats = DB.getArr('wk_categories');
  const id = name.toLowerCase().replace(/\s+/g,'-').replace(/[^a-z0-9-]/g,'') + '-' + Date.now().toString().slice(-3);
  cats.push({ id, name, icon });
  DB.set('wk_categories', cats);
  document.getElementById('catName').value = '';
  document.getElementById('catIcon').value = '';
  renderCategories();
  fillCatSelect('pfCat');
  toast('تمت إضافة الفئة 🎉', 'ok');
}

function deleteCategory(id) {
  if (['all','electronics','accessories','audio','gaming','smart-home'].includes(id)) {
    toast('لا يمكن حذف الفئات الافتراضية', 'err'); return;
  }
  if (!confirm('حذف هذه الفئة؟')) return;
  DB.remove('wk_categories', id);
  renderCategories();
  toast('تم حذف الفئة', 'info');
}

function renderCategories() {
  const cats  = DB.getArr('wk_categories');
  const prods = DB.getArr('wk_products');
  document.getElementById('catsBody').innerHTML = cats.map(c => {
    const cnt = c.id==='all' ? prods.length : prods.filter(p=>p.category===c.id).length;
    const isDef = ['all','electronics','accessories','audio','gaming','smart-home'].includes(c.id);
    return `<tr>
      <td style="font-size:24px">${c.icon}</td>
      <td style="font-weight:700">${c.name}</td>
      <td><span class="status preparing">${cnt} منتج</span></td>
      <td>${isDef?'<span style="color:var(--text3);font-size:12px">افتراضية</span>':`<button class="btn btn-danger" onclick="deleteCategory('${c.id}')" style="padding:7px 14px;font-size:12px"><i class="fa-solid fa-trash"></i></button>`}</td>
    </tr>`;
  }).join('');
}

// ─── MESSAGES ─────────────────────────────────────────────
function renderMessages() {
  const msgs  = DB.getArr('wk_messages').sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  const unread = msgs.filter(m=>!m.read).length;
  const badge  = document.getElementById('newMsgBadge');
  badge.textContent = unread; badge.classList.toggle('show', unread>0);

  const list = document.getElementById('msgList');
  if (!msgs.length) {
    list.innerHTML = `<p style="color:var(--text3);text-align:center;padding:40px">لا توجد رسائل</p>`;
    return;
  }
  list.innerHTML = msgs.map(m => `
    <div class="msg-card${!m.read?' unread':''}" onclick="markRead('${m.id}')">
      <div class="msg-header">
        <div class="msg-from">
          <div class="msg-avatar">${m.name?.charAt(0)||'؟'}</div>
          <div>
            <div class="msg-name">${m.name||'—'}</div>
            <div class="msg-phone">${m.phone||'—'}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          ${!m.read?'<div class="msg-unread-dot"></div>':''}
          <span class="msg-time">${fmtDate(m.createdAt)}</span>
        </div>
      </div>
      <div class="msg-content">${m.message}</div>
      <div style="margin-top:8px">
        <a href="https://wa.me/965${m.phone}" target="_blank" class="btn btn-ghost" style="font-size:12px;padding:7px 14px">
          <i class="fa-brands fa-whatsapp" style="color:#25D366"></i> رد عبر واتساب
        </a>
      </div>
    </div>`).join('');
}

function markRead(id) {
  DB.update('wk_messages', id, {read:true});
  renderMessages();
}

function markAllRead() {
  const msgs = DB.getArr('wk_messages').map(m=>({...m,read:true}));
  DB.set('wk_messages', msgs);
  renderMessages();
  toast('تم تحديد الكل كمقروء', 'ok');
}

// ─── CUSTOMERS ────────────────────────────────────────────
function renderCustomers() {
  const users  = DB.getArr('wk_users');
  const orders = DB.getArr('wk_orders');
  const body = document.getElementById('customersBody');
  if (!users.length) {
    body.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text3);padding:32px">لا يوجد عملاء مسجلون</td></tr>`;
    return;
  }
  body.innerHTML = users.map(u => {
    const uOrders = orders.filter(o=>o.userId===u.id).length;
    return `<tr>
      <td style="font-weight:700">${u.name}</td>
      <td>${u.phone}</td>
      <td>${u.email}</td>
      <td>${u.shippingArea}</td>
      <td>${fmtDate(u.createdAt)}</td>
      <td><span class="status ${uOrders>0?'preparing':'pending'}">${uOrders} طلب</span></td>
    </tr>`;
  }).join('');
}

// ─── SETTINGS ─────────────────────────────────────────────
function loadSettings() {
  const s = DB.get('wk_settings') || {};
  const c = DB.get(ADMIN_CREDS_KEY) || {};
  document.getElementById('setStoreName').value = s.storeName||'WK Store';
  document.getElementById('setWhatsapp').value  = s.whatsapp||'9659558077';
}

function saveSettings() {
  const storeName = document.getElementById('setStoreName').value.trim();
  const whatsapp  = document.getElementById('setWhatsapp').value.trim();
  const newPass   = document.getElementById('setAdminPass').value;
  const s = DB.get('wk_settings')||{};
  DB.set('wk_settings', {...s, storeName, whatsapp});
  if (newPass && newPass.length >= 6) {
    DB.set(ADMIN_CREDS_KEY, {email:ADMIN_EMAIL, pass:newPass});
    ADMIN_PASS = newPass;
    document.getElementById('setAdminPass').value = '';
    toast('تم تغيير كلمة المرور ✅', 'ok');
  } else {
    toast('تم حفظ الإعدادات ✅', 'ok');
  }
}

// ─── POLLING (simulate real-time) ─────────────────────────
let lastOrderCount = 0;
let lastMsgCount   = 0;

function startPolling() {
  lastOrderCount = DB.getArr('wk_orders').length;
  lastMsgCount   = DB.getArr('wk_messages').length;

  setInterval(() => {
    const orders = DB.getArr('wk_orders');
    const msgs   = DB.getArr('wk_messages');

    // New orders notification
    if (orders.length > lastOrderCount) {
      const diff = orders.length - lastOrderCount;
      toast(`📦 ${diff} طلب جديد وصل!`, 'ok');
      renderStats();
      renderOrders();
      lastOrderCount = orders.length;
    }

    // New messages notification
    if (msgs.length > lastMsgCount) {
      const diff = msgs.length - lastMsgCount;
      toast(`📨 ${diff} رسالة جديدة!`, 'info');
      lastMsgCount = msgs.length;
    }

    // Update badges
    const pending = orders.filter(o=>o.status==='pending').length;
    const nb = document.getElementById('newOrdersBadge');
    nb.textContent = pending; nb.classList.toggle('show', pending>0);

    const unread = msgs.filter(m=>!m.read).length;
    const mb = document.getElementById('newMsgBadge');
    mb.textContent = unread; mb.classList.toggle('show', unread>0);

  }, 5000);
}

// ─── AUTO-LOGIN CHECK ─────────────────────────────────────
window.addEventListener('load', () => {
  loadCreds();
  if (DB.get('wk_adminSession')) {
    document.getElementById('loginPage').style.display    = 'none';
    document.getElementById('adminDashboard').style.display = 'flex';
    initDashboard();
  }
});
