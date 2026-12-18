# Buggy Shop bug reports

Run the shop with `node demo/shop/server.js` and open `http://127.0.0.1:4173`.

## 1. Removing an item leaves the cart total unchanged

> I added a Widget to my cart and the total showed $5.00. Then I clicked Remove on the Widget line. The line disappeared from the cart, but the total still says Total: $5.00 instead of $0.00. It should go back to $0.00 when the cart is empty.

## 2. The SAVE10 coupon is applied again on every click of Apply

> I added a Widget ($5.00) and entered coupon code SAVE10. After clicking Apply once, the total was $4.50 (10% off). I clicked Apply a second time with the same coupon and the total dropped to $4.00 (20% off). The coupon should only be applied once, so the total should stay $4.50.

## 3. Quantity above 9 gives the wrong line total

> I added a Widget to my cart and changed the quantity to 10. The line total shows $5.00 and the cart total is $5.00, but 10 Widgets at $5.00 each should be $50.00. It looks like multi-digit quantities are not treated as numbers.

## 4. Invalid coupon still applies a discount (does not exist)

> I added a Gadget to my cart and typed NOTREAL into the coupon field, then clicked Apply. The page applied a discount and lowered the total. Invalid coupons should show an error and leave the total at $12.50.
