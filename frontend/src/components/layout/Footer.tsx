import { Link } from "react-router-dom";

import { IMAGE_TOOLS, PDF_TOOLS, EXCEL_TOOLS, WORD_TOOLS, CALCULATOR_TOOLS } from "../../constants/tools";

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="site-footer__grid">
          <div>
            <div className="site-footer__title">FormFit India</div>
            <p style={{ margin: 0, maxWidth: "40ch" }}>
              Free, fast and private online tools to compress, resize and convert
              images and PDFs. Built for Indian forms, exams and everyday needs.
            </p>
          </div>
          <div>
            <div className="site-footer__title">Image Tools</div>
            <ul className="site-footer__links">
              {IMAGE_TOOLS.slice(0, 5).map((tool) => (
                <li key={tool.id}>
                  {tool.status === "available" ? (
                    <Link to={tool.path}>{tool.name}</Link>
                  ) : (
                    <span>{tool.name}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="site-footer__title">PDF Tools</div>
            <ul className="site-footer__links">
              {PDF_TOOLS.slice(0, 5).map((tool) => (
                <li key={tool.id}>
                  {tool.status === "available" ? (
                    <Link to={tool.path}>{tool.name}</Link>
                  ) : (
                    <span>{tool.name}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="site-footer__title">Excel Tools</div>
            <ul className="site-footer__links">
              {EXCEL_TOOLS.slice(0, 5).map((tool) => (
                <li key={tool.id}>
                  {tool.status === "available" ? (
                    <Link to={tool.path}>{tool.name}</Link>
                  ) : (
                    <span>{tool.name}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="site-footer__title">Word Tools</div>
            <ul className="site-footer__links">
              {WORD_TOOLS.slice(0, 5).map((tool) => (
                <li key={tool.id}>
                  {tool.status === "available" ? (
                    <Link to={tool.path}>{tool.name}</Link>
                  ) : (
                    <span>{tool.name}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="site-footer__title">Calculators</div>
            <ul className="site-footer__links">
              {CALCULATOR_TOOLS.slice(0, 5).map((tool) => (
                <li key={tool.id}>
                  {tool.status === "available" ? (
                    <Link to={tool.path}>{tool.name}</Link>
                  ) : (
                    <span>{tool.name}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="site-footer__bottom">
          <span>
            © {year} FormFit India. <Link to="/jobs">Background jobs</Link> ·{" "}
            <Link to="/profile">Profile</Link> ·{" "}
            <Link to="/history">Your history</Link> ·{" "}
            <Link to="/utility/email-document">Email a document</Link>
          </span>
          <span>Your files are never stored. Processed files are deleted automatically.</span>
        </div>
      </div>
    </footer>
  );
}
