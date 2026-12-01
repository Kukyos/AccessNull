import { Link } from 'react-router';
import { Doc } from '../components/Doc';

export default function Refunds() {
  return (
<Doc hue="rose" title="Refunds" heading="Refunds and cancellation">
  <p className="note">Last updated 1 December 2026.</p>

  <h2>Cancelling Pro</h2>
  <p>Say “Nova, cancel my Pro subscription”, or open the dashboard and choose Cancel. It takes effect at once: you won&apos;t be charged again, and Pro stays on until the end of the month you&apos;ve paid for. Then you&apos;re back on Free, with nothing lost.</p>

  <h2>Refunds</h2>
  <ul>
    <li>If you ask within 7 days of your first Pro payment, we refund it in full.</li>
    <li>If you were charged twice, or charged after cancelling, we refund the extra charge in full.</li>
    <li>Other monthly payments aren&apos;t refunded, since cancelling stops the next one.</li>
  </ul>
  <p>Approved refunds go back to the original payment method through Razorpay within 5–7 working days. Your bank may take a little longer to show it.</p>

  <h2>How to ask</h2>
  <p><Link to="/contact">Contact us</Link> with the email or phone number you paid with. No forms, no reasons needed within the first 7 days.</p>

  <h2>Delivery</h2>
  <p>Novella is software. Pro features turn on in the browser as soon as the payment goes through; nothing is shipped.</p>
</Doc>
  );
}
