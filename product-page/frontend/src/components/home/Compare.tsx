import { CHECKED, rivals } from '../../data/comparison';
import { detectBrowser } from '../../lib/detectBrowser';
import { Goo } from '../Goo';
import { Marker } from '../Words';
import { Numbers } from './Numbers';
import { SideBySide } from './SideBySide';

const yours = detectBrowser(navigator);
const mine = rivals.find(r => r.id === yours)?.name;

export function Compare() {
  return (
    <section id="compare" data-sec="Compare" className="pt-28">
      <div className="wrap">
        <Marker n="04">Compare</Marker>
        <Goo as="h2" hue="mint" text={mine ? `You’re using ${mine}. Here’s how Novella differs.` : 'How Novella differs from your browser.'} className="display mt-4 max-w-[17ch]" />
        <p className="mt-6 max-w-[58ch] text-lg text-muted">Every figure comes from the maker’s own page or a public measurement, checked {CHECKED}. Select a browser’s name to see its source. Your browser is recognised on this page and nothing is sent anywhere.</p>
      </div>
      <Numbers yours={yours} />
      <SideBySide yours={yours} />
    </section>
  );
}
