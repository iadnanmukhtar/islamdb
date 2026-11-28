import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { MetaProvider, Title } from "@solidjs/meta";
import { HttpHeader } from "@solidjs/start";
import { Suspense } from "solid-js";
import "bootstrap-icons/font/bootstrap-icons.css";
import "./style.css";
import "./unlocked.css";
import { Shell, Footer } from "./unlocked-shell";
export default function App() {
  return (
    <Router
      root={(p) => (
        <MetaProvider>
          <HttpHeader name="Cache-Control" value="private, no-store" />
          <Title>IslamDB</Title>
          <Shell />
          <div class="page-body">
            <Suspense fallback={<p role="status">Loading…</p>}>
              {p.children}
            </Suspense>
          </div>
          <Footer />
        </MetaProvider>
      )}
    >
      <FileRoutes />
    </Router>
  );
}
