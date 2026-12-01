import { Link } from 'react-router';
import { Comparison } from '../components/Comparison';
import { Demo } from '../components/Demo';
import { useAuth } from '../lib/auth';

const features = [
  ['“Open YouTube and play me a Hindi song.”', 'Say the goal, not the steps', 'Nova works through the real website, telling you what she’s doing. Change your mind halfway and she adjusts.'],
  ['“Should I place the order?”', 'She asks before it counts', 'Paying, ordering, sending and deleting wait for your yes. She never types your card numbers or one-time codes.'],
  ['“Bigger text, and keep only the article.”', 'Pages that suit you', 'Ask for larger text, high contrast or less clutter. Nova can remember how you like each site.'],
  ['“Check my mail in the background.”', 'Errands while you watch', 'She works in another tab while your video keeps playing, and speaks up with the answer.'],
  ['“Stack my tabs, and mute the others.”', 'The whole browser, by voice', 'Tabs, groups, bookmarks, zoom, timers, history, downloads and media, without reaching for a mouse.'],
  ['“Sign me in.”', 'Your logins stay yours', 'If you save a login, it’s encrypted on your computer. Nova asks before filling it in, and the AI never sees it.'],
];

export default function Home() {
  const { session } = useAuth();
  return (
    <>
      <title>Novella: the browser you talk to</title>
      <section className="glow">
        <div className="wrap grid items-center gap-10 py-16 lg:grid-cols-[1fr_1.05fr] lg:py-24">
          <div>
            <h1 className="text-5xl leading-[1.08] sm:text-6xl sm:leading-[1.05]">The browser you talk to.</h1>
            <p className="mt-5 max-w-[46ch] text-xl text-muted">Novella is built around Nova, a voice assistant for people who can’t easily see the screen or use a mouse. Say what you want done. She does it on the real website, and asks before anything you can’t undo.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/download" className="btn btn-primary">Download for Windows</Link>
              <Link to={session ? '/account' : '/signup'} className="btn">{session ? 'Your account' : 'Create account'}</Link>
            </div>
            <p className="mt-4 text-muted">Free early alpha. No account needed to download.</p>
          </div>
          <Demo />
        </div>
      </section>

      <Comparison />

      <section id="features" className="border-t border-line py-20">
        <div className="wrap">
          <h2 className="text-4xl">What you can ask for</h2>
          <ul className="mt-8 border-b border-line">
            {features.map(([quote, title, text]) => (
              <li key={title} className="grid gap-x-10 gap-y-2 border-t border-line py-7 md:grid-cols-2">
                <p className="text-2xl leading-snug">{quote}</p>
                <div><h3 className="text-lg">{title}</h3><p className="mt-1 text-muted">{text}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="pricing" className="glow border-t border-line py-20">
        <div className="wrap">
          <h2 className="text-4xl">Pricing</h2>
          <div className="mt-8 max-w-xl rounded-card border border-line bg-panel p-8">
            <h3 className="text-3xl">Free during the alpha</h3>
            <p className="mt-3 text-muted">Novella costs nothing while we build it. We haven’t decided on paid plans yet, and we’ll say so here before anything changes.</p>
            <Link to="/download" className="btn btn-primary mt-6">Get Novella</Link>
          </div>
        </div>
      </section>
    </>
  );
}
