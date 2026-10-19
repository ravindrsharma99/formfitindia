import { Link } from "react-router-dom";

import { AdSlot } from "../../components/common/AdSlot";
import { ToolCard } from "../../components/common/ToolCard";
import {
  IMAGE_TOOLS,
  PDF_TOOLS,
  EXCEL_TOOLS,
  WORD_TOOLS,
  AI_TOOLS,
  CALCULATOR_TOOLS,
  UTILITY_TOOLS,
} from "../../constants/tools";
import { useSeo } from "../../hooks/useSeo";

export function Home() {
  useSeo({
    title: "FormFit India — Free Online Image & PDF Tools",
    description:
      "Free online tools to compress, resize, and convert images and PDFs. Fast, private and built for Indian forms, exams and applications.",
    canonicalPath: "/",
  });

  return (
    <>
      <section className="hero">
        <div className="container">
          <h1 className="hero__title">
            Every image &amp; PDF tool you need,
            <br />
            in one place.
          </h1>
          <p className="hero__subtitle">
            Compress, resize and convert photos — merge and edit PDFs. Free,
            fast and private. No sign-up, no watermarks, and your files are
            deleted automatically.
          </p>
          <div className="hero__badges">
            <span className="badge badge--primary">🔒 Privacy-first</span>
            <span className="badge badge--accent">⚡ Instant results</span>
            <span className="badge">🇮🇳 Built for India</span>
          </div>
          <div className="btn-row" style={{ marginTop: 24 }}>
            <Link className="btn btn--primary" to="/image">
              Image Tools
            </Link>
            <Link className="btn btn--primary" to="/pdf">
              PDF Tools
            </Link>
          </div>
        </div>
      </section>

      <div className="page container">
        <AdSlot slot="home-top" />

        <section aria-labelledby="image-tools-heading">
          <div className="section-head">
            <h2 id="image-tools-heading">Image Tools</h2>
            <Link to="/image">View all →</Link>
          </div>
          <div className="tool-grid">
            {IMAGE_TOOLS.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        </section>

        <AdSlot slot="home-middle" />

        <section aria-labelledby="pdf-tools-heading">
          <h2 id="pdf-tools-heading">PDF Tools</h2>
          <div className="tool-grid">
            {PDF_TOOLS.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        </section>

        {EXCEL_TOOLS.length > 0 && (
          <>
            <AdSlot slot="home-excel" />

            <section aria-labelledby="excel-tools-heading">
              <div className="section-head">
                <h2 id="excel-tools-heading">Excel Tools</h2>
                <Link to="/excel">View all →</Link>
              </div>
              <div className="tool-grid">
                {EXCEL_TOOLS.map((tool) => (
                  <ToolCard key={tool.id} tool={tool} />
                ))}
              </div>
            </section>
          </>
        )}

        {WORD_TOOLS.length > 0 && (
          <>
            <AdSlot slot="home-word" />

            <section aria-labelledby="word-tools-heading">
              <div className="section-head">
                <h2 id="word-tools-heading">Word Tools</h2>
                <Link to="/word">View all →</Link>
              </div>
              <div className="tool-grid">
                {WORD_TOOLS.map((tool) => (
                  <ToolCard key={tool.id} tool={tool} />
                ))}
              </div>
            </section>
          </>
        )}

        <AdSlot slot="home-ai" />

        <section aria-labelledby="ai-tools-heading">
          <div className="section-head">
            <h2 id="ai-tools-heading">AI Tools</h2>
            <Link to="/ai">View all →</Link>
          </div>
          <div className="tool-grid">
            {AI_TOOLS.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        </section>

        {CALCULATOR_TOOLS.length > 0 && (
          <>
            <AdSlot slot="home-calculator" />

            <section aria-labelledby="calculator-tools-heading">
              <div className="section-head">
                <h2 id="calculator-tools-heading">Calculators</h2>
                <Link to="/calculator">View all →</Link>
              </div>
              <div className="tool-grid">
                {CALCULATOR_TOOLS.map((tool) => (
                  <ToolCard key={tool.id} tool={tool} />
                ))}
              </div>
            </section>
          </>
        )}

        {UTILITY_TOOLS.length > 0 && (
          <>
            <AdSlot slot="home-utility" />

            <section aria-labelledby="utility-tools-heading">
              <div className="section-head">
                <h2 id="utility-tools-heading">Utility Tools</h2>
                <Link to="/utility">View all →</Link>
              </div>
              <div className="tool-grid">
                {UTILITY_TOOLS.map((tool) => (
                  <ToolCard key={tool.id} tool={tool} />
                ))}
              </div>
            </section>
          </>
        )}

        <AdSlot variant="rectangle" slot="home-bottom" />

        <section className="info-grid" aria-labelledby="why-heading">
          <div className="info-card">
            <h3 id="why-heading">Why use FormFit India?</h3>
            <ul className="steps">
              <li>
                <strong>Free forever.</strong> No limits hidden behind a paywall.
              </li>
              <li>
                <strong>Private by design.</strong> Files are processed temporarily and
                never stored.
              </li>
              <li>
                <strong>Mobile-first.</strong> Works smoothly on any phone or computer.
              </li>
            </ul>
          </div>
          <div className="info-card">
            <h3>Built for real requirements</h3>
            <ul className="steps">
              <li>Target exact file sizes in KB for online forms.</li>
              <li>Resize to specific pixels for passports and signatures.</li>
              <li>Merge and convert documents in seconds.</li>
            </ul>
          </div>
        </section>
      </div>
    </>
  );
}
