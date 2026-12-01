const line = 'say max-w-[90%] rounded-2xl px-4 py-3';

/** The hero's browser frame: an illustration of one request, from asking to the safety question. */
export function Demo() {
  return (
    <figure className="m-0">
      <div className="overflow-hidden rounded-card border border-line bg-bar shadow-[0_24px_60px_rgba(28,27,34,.18)]">
        <div className="flex bg-strip px-3 pt-2" aria-hidden="true">
          <span className="rounded-t-[10px] bg-bar px-4 py-2 text-sm">Steel bottles</span>
          <span className="px-4 py-2 text-sm text-muted">Mail</span>
        </div>
        <div className="flex items-center gap-3 border-b border-line px-4 py-2" aria-hidden="true">
          <span className="flex-1 truncate rounded-full bg-wash px-4 py-1.5 text-sm text-muted">shop.example/bottles</span><span className="orb" />
        </div>
        <div className="h-1" style={{ background: 'var(--spectrum)' }} aria-hidden="true" />
        <ol className="flex min-h-[21rem] flex-col justify-center gap-3 bg-panel p-5">
          <li className={`${line} self-end bg-ink text-white`} style={{ animationDelay: '.2s' }}><span className="sr-only">You: </span>Nova, find me a steel bottle under 300 rupees and check out.</li>
          <li className={`${line} bg-wash`} style={{ animationDelay: '1s' }}><span className="sr-only">Nova: </span>Found one for ₹279. Adding it to your cart.</li>
          <li className={`${line} border-2 border-accent bg-panel`} style={{ animationDelay: '2s' }}><span className="sr-only">Nova: </span>The total is ₹279. Should I place the order?</li>
          <li className={`${line} self-end bg-ink text-white`} style={{ animationDelay: '3s' }}><span className="sr-only">You: </span>Wait, show me first.</li>
        </ol>
      </div>
      <figcaption className="mt-3 text-sm text-muted">An illustration of how a request goes.</figcaption>
    </figure>
  );
}
