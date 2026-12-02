import { Link } from 'react-router';
import { Doc } from '../components/Doc';

export default function Privacy() {
  return (
<Doc hue="mint" title="Privacy">
  
  <p className="note">Last updated 2 December 2026.</p>
  <p>Novella is a voice assistant, so it has to hear you and read the pages you ask it to work on. This page says exactly what stays on your computer, what leaves it, and who receives it.</p>

  <h2>What stays on your computer</h2>
  <ul>
    <li>Your history, settings, the sites you&apos;ve told Nova to restyle, and her memory of earlier tasks. They are encrypted with your Windows sign-in.</li>
    <li>Transcripts of what you asked and what Nova did. You choose how many days they are kept, or set it to zero to keep none. “Forget everything” in the dashboard deletes them.</li>
    <li>Private tabs leave no history and no transcript.</li>
  </ul>

  <h2>What leaves your computer</h2>
  <div className="table-scroll"><table><thead><tr><th scope="col">What</th><th scope="col">Sent to</th><th scope="col">Why</th></tr></thead><tbody>
    <tr><td>Your voice, after you say Nova&apos;s name, while she works or asks, and for a few seconds after. In newer builds, also while you hold Space</td><td>ElevenLabs (speech recognition)</td><td>To turn speech into text. Her name is listened for on your computer. If that part isn&apos;t installed, all speech is sent, and she tells you so.</td></tr>
    <tr><td>Your request, a text outline of the current page, the titles of your open tabs, and her notes and memories</td><td>Speko, which passes it to Anthropic&apos;s Claude models</td><td>To decide the next step. What’s in password, card and one-time-code fields is replaced before anything is sent.</td></tr>
    <tr><td>A screenshot, only when Nova needs to look at the page</td><td>An AI vision model through our AI router</td><td>To describe images or pages that have no text to read.</td></tr>
    <tr><td>What Nova says</td><td>ElevenLabs</td><td>To turn her replies into speech.</td></tr>
    <tr><td>Your email address, your plan, and your password (stored only as a hash), if you create an account. Your name, date of birth, country and language, only if you choose to give them. If you use Google, the name, email and picture link Google shares. If you sign in to Novella: your Nova and look settings (her name, voice, theme, layout, start page, search engine) and your bookmarks, unless you turn syncing off. What helps you (for example, that you can’t see the screen), only if you choose to say: this is sensitive, is used only to set Nova up on your computers, and is never sent to the AI. Your voice print, saved passwords, spending and health, history, phone and guardian never leave your computer</td><td>Supabase (Tokyo, Japan)</td><td>To sign you in and run your account.</td></tr>
    <tr><td>Payment details, if you buy Pro</td><td>Razorpay</td><td>To take payment. Novella never sees or stores your card or UPI details.</td></tr>
    <tr><td>Usage counts: which kind of request was made (a page load, Nova&apos;s brain, her voice, sign-in), whether it worked, how long it took, and a random ID for your computer or browser. Never the address of a page, nothing you type or say, and no account ID</td><td>Our Supabase database, shown publicly on the <Link to="/status">status page</Link></td><td>To show that Novella and this site are working. Turn it off in Novella with Settings, Privacy, “Send usage counts”.</td></tr>
  </tbody></table></div>
  <p>We don&apos;t sell your data and don&apos;t use it for advertising.</p>

  <h2>Websites you visit</h2>
  <p>Sites see you as they would in any browser. A site must ask before it uses your microphone, camera, location or notifications, and you can change your answers in the dashboard.</p>

  <h2>Your rights</h2>
  <p>You can delete everything Novella keeps on your computer at any time from the dashboard. For anything held by us or our providers, <Link to="/contact">contact us</Link> and we will answer within 30 days, in line with India&apos;s Digital Personal Data Protection Act, 2023.</p>

  <h2>Changes</h2>
  <p>If this policy changes, the date at the top changes and the change is listed here.</p>
  <ul><li>2 December 2026: added usage counts for the live status page.</li><li>2 December 2026: you can sign in to Novella with your account. Listed the settings and bookmarks that sync, and the optional “what helps you” detail.</li><li>2 December 2026: corrected who receives your voice (ElevenLabs) and when, and listed the tab titles, notes and memories sent with a request.</li><li>1 December 2026: the browser is now called Novella. Added accounts, which are optional, and the details they can hold.</li></ul>
</Doc>
  );
}
