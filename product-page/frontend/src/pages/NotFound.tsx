import { Link } from 'react-router';
import { Nova } from '../components/Nova';
import { Goo } from '../components/Goo';

export default function NotFound() {
  return (
    <div className="wrap flex min-h-[80svh] flex-col justify-center py-20">
      <title>Page not found: Novella</title>
      <div className="relative w-fit max-w-full">
        <Nova delay={300} className="absolute right-[6%] bottom-[calc(100%-.1em)] w-52 text-[3rem]" onRig={r => setTimeout(() => r.play('sleep'), 5200)} />
        <Goo as="h1" hue="rose" text="There’s nothing at this address." className="display max-w-[12ch]" />
      </div>
      <p className="mt-8"><Link to="/" className="btn btn-primary">Go to the home page</Link></p>
    </div>
  );
}
