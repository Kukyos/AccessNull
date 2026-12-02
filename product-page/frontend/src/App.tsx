import { lazy, Suspense, useEffect, useRef } from 'react';
import { Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { usePageTransition } from './components/Transition';
import { pageY, scrollToY, useSmoothScroll } from './lib/motion';
import { heartbeat, pageView } from './lib/telemetry';
import { Callback, Forgot, Login, Reset, Signup } from './pages/Auth';
import Home from './pages/Home';
import NotFound from './pages/NotFound';

const Account = lazy(() => import('./pages/Account'));
const Contact = lazy(() => import('./pages/Contact'));
const Download = lazy(() => import('./pages/Download'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Refunds = lazy(() => import('./pages/Refunds'));
const Status = lazy(() => import('./pages/Status'));
const Terms = lazy(() => import('./pages/Terms'));

export default function App() {
  useSmoothScroll();
  const [location, curtain] = usePageTransition();
  const { pathname, hash, key } = location;
  const last = useRef(pathname);
  useEffect(() => pageView(pathname), [pathname]);
  useEffect(heartbeat, []);

  useEffect(() => {
    const moved = last.current !== pathname;
    last.current = pathname;
    const go = () => {
      if (pathname === '/download' && /^#(windows|linux|macos)$/.test(hash) && !moved) return; // only switches the instructions
      const target = hash && document.getElementById(hash.slice(1));
      if (target) scrollToY(pageY(target), !moved); else if (moved || !hash) scrollToY(0, false);
    };
    if (moved) document.getElementById('main')?.focus({ preventScroll: true }); // screen readers start at the new page
    // a section's place is only known once the page is laid out
    const t = setTimeout(go, hash ? 180 : 0);
    return () => clearTimeout(t);
  }, [pathname, hash, key]);

  return (
    <>
      <Layout path={pathname}>
        <Suspense fallback={<div className="min-h-dvh" />}>
          <Routes location={location}>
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
            <Route path="/status" element={<Status />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </Layout>
      {curtain}
    </>
  );
}
