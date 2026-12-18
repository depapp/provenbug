import http from 'node:http';

const fixed = process.env.FIXED === '1' || process.env.FIXED === 'true' || process.argv.includes('--fixed');
const port = Number(process.env.PORT) || (fixed ? 4174 : 4173);

const products = {
  widget: { id: 'widget', name: 'Widget', price: 5 },
  gadget: { id: 'gadget', name: 'Gadget', price: 12.5 },
  doohickey: { id: 'doohickey', name: 'Doohickey', price: 8 },
};

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${fixed ? 'Fixed Shop' : 'Buggy Shop'}</title>
  <style>
    :root { font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #17202a; background: #f4f6f8; }
    body { margin: 0; padding: 24px; }
    main { max-width: 760px; margin: 0 auto; }
    h1 { margin-top: 0; }
    .products { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; }
    article, .cart { background: #fff; border: 1px solid #d8dee4; border-radius: 10px; padding: 16px; }
    article h2 { margin: 0 0 8px; font-size: 1.1rem; }
    .price { margin: 0 0 12px; color: #4a5568; }
    button { background: #2563eb; color: #fff; border: 0; border-radius: 6px; padding: 8px 12px; cursor: pointer; }
    button:hover { background: #1d4ed8; }
    .cart { margin-top: 24px; }
    #cart-lines { list-style: none; padding: 0; margin: 0 0 16px; }
    #cart-lines li { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid #edf0f3; }
    #cart-lines .item-name { flex: 1; }
    #cart-lines input { width: 64px; padding: 6px; border: 1px solid #cbd5e0; border-radius: 6px; }
    #cart-lines .line-total { width: 72px; text-align: right; font-variant-numeric: tabular-nums; }
    #cart-lines button { background: #e2e8f0; color: #17202a; }
    #cart-lines button:hover { background: #cbd5e0; }
    .totals p { margin: 4px 0; }
    .total { font-weight: 700; font-size: 1.1rem; }
    .coupon { display: flex; gap: 8px; margin-top: 12px; align-items: end; }
    .coupon label { display: flex; flex-direction: column; gap: 4px; font-size: 0.9rem; }
    .coupon input { padding: 8px; border: 1px solid #cbd5e0; border-radius: 6px; }
    #coupon-message { min-height: 1.2em; color: #4a5568; margin: 8px 0 0; }
  </style>
</head>
<body>
  <main>
    <h1>${fixed ? 'Fixed Shop' : 'Buggy Shop'}</h1>
    <section aria-label="Products">
      <div class="products">
        <article data-testid="product-widget">
          <h2>Widget</h2>
          <p class="price">$5.00</p>
          <button data-add="widget">Add Widget to cart</button>
        </article>
        <article data-testid="product-gadget">
          <h2>Gadget</h2>
          <p class="price">$12.50</p>
          <button data-add="gadget">Add Gadget to cart</button>
        </article>
        <article data-testid="product-doohickey">
          <h2>Doohickey</h2>
          <p class="price">$8.00</p>
          <button data-add="doohickey">Add Doohickey to cart</button>
        </article>
      </div>
    </section>

    <section class="cart" aria-label="Cart">
      <h2>Cart</h2>
      <ul id="cart-lines" data-testid="cart-lines"></ul>
      <div class="totals">
        <p data-testid="cart-subtotal">Subtotal: $0.00</p>
        <p data-testid="cart-discount">Discount: $0.00</p>
        <p class="total" data-testid="cart-total">Total: $0.00</p>
      </div>
      <div class="coupon">
        <label for="coupon">Coupon code
          <input id="coupon" name="coupon" type="text" />
        </label>
        <button data-testid="apply-coupon">Apply coupon</button>
      </div>
      <p id="coupon-message" role="status"></p>
    </section>
  </main>

  <script>
    const PRODUCTS = ${JSON.stringify(products)};
    let cart = [];
    let discountRate = 0;

    const money = (value) => '$' + value.toFixed(2);
    const linesEl = document.getElementById('cart-lines');
    const subtotalEl = document.querySelector('[data-testid="cart-subtotal"]');
    const discountEl = document.querySelector('[data-testid="cart-discount"]');
    const totalEl = document.querySelector('[data-testid="cart-total"]');
    const couponInput = document.getElementById('coupon');
    const couponMessage = document.getElementById('coupon-message');

    function parseQuantity(raw) {
      const text = String(raw);
      ${fixed ? 'return /^[1-9]\\d*$/.test(text) ? Number(text) : 1;' : 'return /^[1-9]$/.test(text) ? Number(text) : 1;'}
    }

    function lineTotal(item) {
      return item.price * parseQuantity(item.quantity);
    }

    function renderCartLines() {
      linesEl.innerHTML = cart.map((item) => \`
        <li data-testid="cart-line-\${item.id}">
          <span class="item-name">\${item.name}</span>
          <input type="text" inputmode="numeric" aria-label="Quantity for \${item.name}" data-qty="\${item.id}" value="\${item.quantity}" />
          <span class="line-total" data-testid="line-total-\${item.id}">\${money(lineTotal(item))}</span>
          <button type="button" aria-label="Remove \${item.name} from cart" data-remove="\${item.id}">Remove</button>
        </li>\`).join('');
    }

    function updateTotals() {
      const subtotal = cart.reduce((sum, item) => sum + lineTotal(item), 0);
      const discount = subtotal * discountRate;
      subtotalEl.textContent = 'Subtotal: ' + money(subtotal);
      discountEl.textContent = 'Discount: ' + money(discount);
      totalEl.textContent = 'Total: ' + money(subtotal - discount);
    }

    function addToCart(id) {
      const product = PRODUCTS[id];
      const existing = cart.find((item) => item.id === id);
      if (existing) {
        existing.quantity = String(Number(existing.quantity) + 1);
      } else {
        cart.push({ ...product, quantity: '1' });
      }
      renderCartLines();
      updateTotals();
    }

    document.querySelectorAll('[data-add]').forEach((button) => {
      button.addEventListener('click', () => addToCart(button.dataset.add));
    });

    linesEl.addEventListener('input', (event) => {
      const input = event.target.closest('input[data-qty]');
      if (!input) return;
      const item = cart.find((entry) => entry.id === input.dataset.qty);
      if (!item) return;
      item.quantity = input.value;
      const line = document.querySelector('[data-testid="line-total-' + item.id + '"]');
      if (line) line.textContent = money(lineTotal(item));
      updateTotals();
    });

    linesEl.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-remove]');
      if (!button) return;
      cart = cart.filter((item) => item.id !== button.dataset.remove);
      renderCartLines();
      ${fixed ? 'updateTotals();' : ''}
    });

    document.querySelector('[data-testid="apply-coupon"]').addEventListener('click', () => {
      const code = couponInput.value.trim().toUpperCase();
      if (code !== 'SAVE10') {
        couponMessage.textContent = 'Invalid coupon code';
        return;
      }
      ${fixed ? 'discountRate = 0.1;' : 'discountRate = Math.min(1, discountRate + 0.1);'}
      couponMessage.textContent = 'Coupon SAVE10 applied';
      updateTotals();
    });
  </script>
</body>
</html>`;

const server = http.createServer((request, response) => {
  if (request.method === 'GET' && (request.url === '/' || request.url === '/index.html')) {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(html);
    return;
  }
  response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end('Not found');
});

server.listen(port, () => {
  console.log(`${fixed ? 'Fixed' : 'Buggy'} shop listening on http://127.0.0.1:${port}`);
});
