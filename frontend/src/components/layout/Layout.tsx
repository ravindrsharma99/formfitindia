import { useLocation } from "react-router-dom";

import { BackendStatus } from "./BackendStatus";
import { Footer } from "./Footer";
import { Header } from "./Header";

export function Layout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      {/*
        The homepage stays clean — a cold-start notice there reads as the whole
        site being broken, before the visitor has even tried anything. It still
        appears on the pages where a failed request actually needs explaining.
      */}
      {pathname !== "/" && <BackendStatus />}
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
