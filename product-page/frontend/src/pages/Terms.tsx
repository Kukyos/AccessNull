import { Link } from 'react-router';
import { Doc } from '../components/Doc';

export default function Terms() {
  return (
<Doc hue="amber" title="Terms" heading="Terms of use">
  <p className="note">Last updated 1 December 2026.</p>
  <p>These terms cover the Novella browser, the AccessNull extension and Novella Pro (“Novella”), made by Team null (A M Armaan). By using Novella you agree to them.</p>

  <h2>What Novella does</h2>
  <p>Novella acts on websites when you ask it to: it clicks, types and reads on your behalf. It is an AI assistant and can make mistakes, misread a page or misunderstand a request. Check anything important, especially orders, payments and messages.</p>

  <h2>Your responsibilities</h2>
  <ul>
    <li>You are responsible for what you ask Novella to do and for the accounts you use with it.</li>
    <li>Keep the “ask me before paying, ordering, sending or deleting” setting on unless you are sure. If you turn it off, Nova will complete those actions without asking.</li>
    <li>Don&apos;t use Novella to break the law or a website&apos;s terms, or to harm anyone.</li>
  </ul>

  <h2>Pro subscription</h2>
  <p>Pro is billed monthly in advance through Razorpay until you cancel. Prices include applicable taxes. Cancelling stops the next charge; Pro stays on until the end of the month you paid for. See <Link to="/refunds">Refunds and cancellation</Link>.</p>

  <h2>No warranty</h2>
  <p>Novella is provided as it is, without warranties. As far as the law allows, we are not liable for losses caused by actions it takes on your instruction, and our total liability is limited to what you paid us in the last three months.</p>

  <h2>Changes and law</h2>
  <p>We may update these terms; the date at the top shows the latest version. These terms are governed by the laws of India, and courts in Coimbatore, Tamil Nadu have jurisdiction.</p>
</Doc>
  );
}
