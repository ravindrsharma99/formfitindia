import { BackendStatus } from "./BackendStatus";
import { Footer } from "./Footer";
import { Header } from "./Header";

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      <BackendStatus />
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
