import { Ask } from '../components/home/Ask';
import { Compare } from '../components/home/Compare';
import { Figures } from '../components/home/Figures';
import { Hero } from '../components/home/Hero';
import { Languages } from '../components/home/Languages';
import { Phone } from '../components/home/Phone';
import { Pricing } from '../components/home/Pricing';
import { Progress } from '../components/home/Progress';
import { Request } from '../components/home/Request';
import { Statement } from '../components/home/Statement';

export default function Home() {
  return (
    <>
      <title>Novella: the browser you talk to</title>
      <Hero />
      <Statement />
      <Figures />
      <Request />
      <Languages />
      <Compare />
      <Ask />
      <Phone />
      <Pricing />
      <Progress count={9} />
    </>
  );
}
