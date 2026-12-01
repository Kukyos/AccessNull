import { Link } from 'react-router';
import { Doc } from '../components/Doc';
import { release, REPO } from '../data/release';
import { useAuth } from '../lib/auth';

export default function Download() {
  const { session } = useAuth();
  return (
    <Doc title="Download">
      <h1>Download Novella</h1>
      <p>{release.version} for 64-bit Windows. This is an early alpha: expect rough edges, and check anything important.</p>
      <p><a className="btn btn-primary no-underline!" href={release.url}>Download for Windows ({release.size})</a></p>

      <h2>Install on Windows</h2>
      <ol className="list-decimal space-y-2 pl-6">
        <li>Download <span className="wrap-anywhere">{release.file}</span>.</li>
        <li>Right-click it and choose Extract All. Don’t run it from inside the zip.</li>
        <li>Open the extracted folder and run <strong>Novella\Novella.exe</strong>.</li>
      </ol>
      <p>Windows may warn that it doesn’t recognise the app. Check that your download matches this SHA-256 before you run it:</p>
      <p className="rounded-xl bg-wash p-4 font-mono text-sm break-all">{release.sha256}</p>
      <p>In PowerShell: <code className="break-all">Get-FileHash {release.file}</code></p>

      <h2>Linux and macOS</h2>
      <p>There’s no download yet. You can run Novella from source with Node.js and your own service keys; see the <a href={`${REPO}#run-the-browser`}>instructions on GitHub</a>. macOS support is written but hasn’t been tested on a Mac.</p>

      <h2>Accounts</h2>
      <p>{session ? <>You’re signed in. <Link to="/account">Your account</Link> will work in Novella later on.</> : <>You don’t need one to download. <Link to="/signup">Create an account</Link> now and it will work in Novella later on.</>}</p>
      <p><a href={release.page}>Release details on GitHub</a></p>
    </Doc>
  );
}
