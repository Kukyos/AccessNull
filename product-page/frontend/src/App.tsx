import { useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router';
import { Layout } from './components/Layout';
import { Doc } from './components/Doc';
import Account from './pages/Account';
import { Callback, Forgot, Login, Reset, Signup } from './pages/Auth';
import Contact from './pages/Contact';
import Download from './pages/Download';
import Home from './pages/Home';
import Privacy from './pages/Privacy';
import Refunds from './pages/Refunds';
import Terms from './pages/Terms';

function ScrollToPlace() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView(); else scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <Layout>
      <ScrollToPlace />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<Forgot />} />
        <Route path="/reset-password" element={<Reset />} />
        <Route path="/auth/callback" element={<Callback />} />
        <Route path="/account" element={<Account />} />
        <Route path="/download" element={<Download />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/refunds" element={<Refunds />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="*" element={<Doc title="Page not found"><h1>Page not found</h1><p>There’s nothing at this address. <Link to="/">Go to the home page</Link>.</p></Doc>} />
      </Routes>
    </Layout>
  );
}
