/* VOIDFORM storefront cart controller.
 * Cart lines are stored in localStorage; every price shown comes from the server. */
(function () {
  'use strict';

  var KEY = 'ib_cart_v1';
  var COUPON_KEY = 'ib_coupon_v1';
  var drawer = document.getElementById('cart-drawer');
  var scrim = document.getElementById('cart-scrim');

  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }

  function write(lines) {
    localStorage.setItem(KEY, JSON.stringify(lines));
    refresh();
  }

  function getCoupon() {
    return localStorage.getItem(COUPON_KEY) || '';
  }

  function setCoupon(code) {
    if (code) localStorage.setItem(COUPON_KEY, code);
    else localStorage.removeItem(COUPON_KEY);
    refresh();
  }

  function add(productId, variant, quantity) {
    var lines = read();
    var found = lines.find(function (l) { return l.productId === productId && l.variant === variant; });
    if (found) found.quantity = Math.min(10, found.quantity + quantity);
    else lines.push({ productId: productId, variant: variant, quantity: Math.min(10, quantity) });
    write(lines);
    openCart();
  }

  function setQty(productId, variant, qty) {
    var lines = read();
    var found = lines.find(function (l) { return l.productId === productId && l.variant === variant; });
    if (!found) return;
    if (qty <= 0) lines = lines.filter(function (l) { return !(l.productId === productId && l.variant === variant); });
    else found.quantity = Math.min(10, qty);
    write(lines);
  }

  function remove(productId, variant) { setQty(productId, variant, 0); }

  function openCart() {
    drawer && drawer.setAttribute('data-open', 'true');
    scrim && scrim.setAttribute('data-open', 'true');
    document.body.style.overflow = 'hidden';
  }

  function closeCart() {
    drawer && drawer.setAttribute('data-open', 'false');
    scrim && scrim.setAttribute('data-open', 'false');
    document.body.style.overflow = '';
  }

  document.getElementById('cart-toggle')?.addEventListener('click', openCart);
  document.getElementById('cart-close')?.addEventListener('click', closeCart);
  scrim?.addEventListener('click', closeCart);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeCart(); });

  document.getElementById('coupon-apply')?.addEventListener('click', function () {
    setCoupon((document.getElementById('coupon-input') || {}).value || '');
  });

  var money = function (cents) { return '$' + (cents / 100).toFixed(2); };

  function renderLines(quote) {
    var box = document.getElementById('cart-lines');
    var footer = document.getElementById('cart-footer');
    var empty = document.getElementById('cart-empty');
    if (!box || !footer || !empty) return;
    if (!quote.lines.length) {
      empty.classList.remove('hidden');
      box.classList.add('hidden');
      footer.classList.add('hidden');
      return;
    }
    empty.classList.add('hidden');
    box.classList.remove('hidden');
    footer.classList.remove('hidden');
    box.innerHTML = quote.lines.map(function (l) {
      return '<div class="flex gap-4 border-b border-line pb-5">' +
        '<img src="' + (l.image || '') + '" alt="" class="h-24 w-20 object-cover border border-line" />' +
        '<div class="flex min-w-0 flex-1 flex-col">' +
          '<div class="flex justify-between gap-2"><span class="text-sm">' + l.name + '</span>' +
          '<span class="mono text-sm">' + money(l.lineTotal) + '</span></div>' +
          (l.variant ? '<span class="mono text-[11px] text-ash">' + l.variant + '</span>' : '') +
          '<div class="mt-auto flex items-center justify-between pt-2">' +
            '<div class="flex items-center border border-line">' +
              '<button type="button" data-act="dec" data-pid="' + l.productId + '" data-var="' + (l.variant || '') + '" class="mono px-3 py-1 text-ash hover:text-chalk">−</button>' +
              '<span class="mono px-2 text-xs">' + l.quantity + '</span>' +
              '<button type="button" data-act="inc" data-pid="' + l.productId + '" data-var="' + (l.variant || '') + '" class="mono px-3 py-1 text-ash hover:text-chalk">+</button>' +
            '</div>' +
            '<button type="button" data-act="rm" data-pid="' + l.productId + '" data-var="' + (l.variant || '') + '" class="mono text-[11px] text-ash hover:text-chalk">REMOVE</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    box.querySelectorAll('button[data-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-pid');
        var variant = btn.getAttribute('data-var') || null;
        var act = btn.getAttribute('data-act');
        var lines = read();
        var found = lines.find(function (x) { return x.productId === pid && x.variant === variant; });
        if (!found) return;
        if (act === 'inc') setQty(pid, variant, found.quantity + 1);
        else if (act === 'dec') setQty(pid, variant, found.quantity - 1);
        else remove(pid, variant);
      });
    });

    document.getElementById('cart-subtotal').textContent = money(quote.subtotal);
    document.getElementById('cart-discount').textContent = quote.discount ? '−' + money(quote.discount) : '—';
    document.getElementById('cart-shipping').textContent = quote.shipping ? money(quote.shipping) : 'FREE';
    document.getElementById('cart-total').textContent = money(quote.total);
    var ci = document.getElementById('coupon-input');
    if (ci && !ci.value && getCoupon()) ci.value = getCoupon();
    var msg = document.getElementById('coupon-msg');
    if (msg) {
      msg.textContent = quote.couponError || (quote.discount ? 'CODE APPLIED' : '');
      msg.style.color = quote.couponError ? 'var(--color-ash)' : 'var(--color-chalk)';
    }
  }

  var paypalReady = false;
  var currentQuote = null;

  function renderPaypal(quote) {
    var host = document.getElementById('paypal-buttons');
    if (!host) return;
    if (!quote.lines.length) { host.innerHTML = ''; paypalReady = false; return; }

    if (typeof paypal !== 'undefined') {
      if (paypalReady) return;
      host.innerHTML = '';
      paypal.Buttons({
        style: { shape: 'rect', color: 'white', label: 'paypal', layout: 'vertical' },
        createOrder: function () {
          return fetch('/api/paypal/create-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lines: read(), couponCode: getCoupon() }),
          }).then(function (r) { return r.json(); }).then(function (d) {
            if (!d.ok) throw new Error(d.error || 'Could not create order');
            return d.orderId;
          });
        },
        onApprove: function (data) {
          return fetch('/api/paypal/capture', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: data.orderID }),
          }).then(function (r) { return r.json(); }).then(function (d) {
            if (!d.ok) throw new Error(d.error || 'Capture failed');
            localStorage.removeItem(KEY);
            localStorage.removeItem(COUPON_KEY);
            window.location.href = '/order/confirmed?order=' + encodeURIComponent(d.localOrderId);
          });
        },
        onError: function (err) {
          var pe = document.getElementById('paypal-error');
          if (pe) pe.textContent = String(err && err.message ? err.message : err);
        },
      }).render('#paypal-buttons');
      paypalReady = true;
      return;
    }

    // 先向服务端询问 client id 与 env，再动态加载 SDK（密钥不写死在前端）
    fetch('/api/paypal/config').then(function (r) { return r.json(); }).then(function (cfg) {
      if (!cfg.ok || !cfg.clientId) return;
      var s = document.createElement('script');
      s.src = 'https://www.paypal.com/sdk/js?client-id=' + encodeURIComponent(cfg.clientId) +
        '&currency=USD&intent=capture&components=buttons';
      s.onload = function () { paypalReady = false; renderPaypal(quote); };
      document.head.appendChild(s);
    }).catch(function () {});
  }

  var refreshTimer = null;
  function refresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      var lines = read();
      var count = lines.reduce(function (s, l) { return s + l.quantity; }, 0);
      var cc = document.getElementById('cart-count');
      if (cc) cc.textContent = '[' + count + ']';
      fetch('/api/cart/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines: lines, couponCode: getCoupon() }),
      }).then(function (r) { return r.json(); }).then(function (quote) {
        currentQuote = quote;
        renderLines(quote || { lines: [] });
        renderPaypal(quote || { lines: [] });
      }).catch(function () {});
    }, 60);
  }

  window.IB_CART = { add: add, refresh: refresh };
  window.addEventListener('DOMContentLoaded', refresh);
  refresh();
})();
