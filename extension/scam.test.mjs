// node scam.test.mjs: the scam shield and the amount the guardian hears
import assert from 'node:assert/strict';
import { scam, amountOf, level } from './rules.js';
const is = (page, why) => assert.ok(scam(page), `should flag: ${why}`);
const not = (page, why) => assert.equal(scam(page), '', `false alarm: ${why}`);
is({ url: 'https://rbi-verify.com/pay', title: 'RBI Account Verification' }, 'lookalike host');
is({ url: 'https://sbi-kyc-update.in/', title: 'Update KYC' }, 'SBI in the host');
is({ url: 'https://secure-portal.xyz/', title: 'Reserve Bank of India | Safe Account' }, 'authority in the title');
is({ url: 'https://example.com/case', title: 'Case 4471', text: 'You are under digital arrest. Pay the verification fee of ₹45,000 now.' }, 'lure words');
is({ url: 'https://shop.example/', title: 'x', text: 'Your Aadhaar will be blocked today. Pay ₹999 fee to keep it active.' }, 'blocked + pay');
not({ url: 'https://www.amazon.in/checkout', title: 'Amazon.in Checkout', text: 'As per RBI guidelines, your card will be saved. Pay ₹1,299' }, 'RBI note at a real checkout');
not({ url: 'https://www.onlinesbi.sbi/', title: 'State Bank of India' }, 'the real SBI');
not({ url: 'https://www.incometax.gov.in/iec/foportal/', title: 'Income Tax Department', text: 'e-Pay Tax' }, 'the real income tax site');
not({ url: 'https://sbi.bank.in/', title: 'State Bank of India' }, 'the new bank.in domain');
not({ url: 'https://www.redbus.in/', title: 'Bus tickets', text: 'Pay ₹780' }, 'ordinary booking');
not({ url: 'http://localhost:8765/shop', title: 'Test shop' }, 'local test shop');
not({ url: 'not a url' }, 'bad url');
assert.equal(amountOf('Pay ₹5,000', 'Total ₹99'), '5,000');
assert.equal(amountOf('Pay now', 'Total: Rs. 1,299.50'), '1,299.50');
assert.equal(amountOf('Pay now', 'nothing'), '');
for (const key of ['guardian', 'phone', 'confirm']) assert.equal(level({ type: 'set', key, value: 'x' }), 'never', key);
console.log('scam.test ok');
// brand names are not risky words: "BookMyShow" is a link, "Book now" still asks
import { labelLevel } from './rules.js';
assert.equal(labelLevel({ tag: 'a', label: 'PVR Phoenix - BookMyShow' }, 'https://duckduckgo.com/'), 'free');
assert.equal(labelLevel({ tag: 'button', label: 'Book now' }, 'https://x.in/'), 'always');
assert.equal(labelLevel({ tag: 'button', label: 'Pay with PayPal' }, 'https://x.in/'), 'always');
console.log('brands ok');
