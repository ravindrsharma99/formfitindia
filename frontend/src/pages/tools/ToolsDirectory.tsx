import { AdSlot } from "../../components/common/AdSlot";
import { ToolCard } from "../../components/common/ToolCard";
import { TOOLS } from "../../constants/tools";
import { useSeo } from "../../hooks/useSeo";
import { breadcrumbList, collectionPage } from "../../seo/structuredData";
import { useSearchParams } from "react-router-dom";

function matches(tool: (typeof import("../../constants/tools"))["TOOLS"][number], query: string) {
  const haystack = [tool.name, tool.shortDescription, tool.description, ...tool.keywords]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

export function ToolsDirectory() {
  const availableTools = TOOLS.filter((tool) => tool.status === "available");

  useSeo({
    title: "All Tools — Searchable Directory",
    description:
      "Browse every FormFit India image and PDF tool. Compress, resize, convert, merge, split and more — all free and private.",
    canonicalPath: "/tools",
    jsonLd: [
      breadcrumbList([
        { name: "Home", path: "/" },
        { name: "All Tools", path: "/tools" },
      ]),
      collectionPage({
        name: "All Tools",
        description:
          "Every free FormFit India image, PDF, Excel, Word, AI and utility tool in one searchable directory.",
        path: "/tools",
        tools: availableTools,
      }),
    ],
  });

  // The search box and category filter are driven by the URL so results are
  // shareable/bookmarkable and the site-wide SearchAction target actually works.
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("q") ?? "";
  const category = readCategory(searchParams.get("category"));

  const results = filterTools(query, category);

  function updateParams(updates: { q?: string; category?: Filter }) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (updates.q !== undefined) {
          const value = updates.q.trim();
          if (value) next.set("q", updates.q);
          else next.delete("q");
        }
        if (updates.category !== undefined) {
          if (updates.category === "all") next.delete("category");
          else next.set("category", updates.category);
        }
        return next;
      },
      { replace: true },
    );
  }

  return (
    <div className="page container">
      <h1>All Tools</h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        Search below or browse by category to find the right tool.
      </p>

      <AdSlot slot="directory-top" />

      <div className="search-box">
        <span className="search-box__icon" aria-hidden="true">
          🔍
        </span>
        <label className="sr-only" htmlFor="tool-search">
          Search tools
        </label>
        <input
          id="tool-search"
          type="search"
          placeholder="Search tools, e.g. 'compress', 'merge', 'passport'"
          value={query}
          onChange={(event) => updateParams({ q: event.target.value })}
          autoComplete="off"
        />
      </div>

      <div className="btn-row" role="group" aria-label="Filter by category">
        {FILTERS.map((value) => (
          <button
            key={value}
            type="button"
            className={`btn ${category === value ? "btn--primary" : "btn--ghost"}`}
            aria-pressed={category === value}
            onClick={() => updateParams({ category: value })}
          >
            {FILTER_LABELS[value]}
          </button>
        ))}
      </div>

      <p style={{ color: "var(--color-text-muted)", marginTop: 16 }}>
        {results.length} tool{results.length === 1 ? "" : "s"} found
      </p>

      {results.length > 0 ? (
        <div className="tool-grid">
          {results.map((tool) => (
            <ToolCard key={tool.id} tool={tool} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-state__icon" aria-hidden="true">
            🔎
          </div>
          <h2 style={{ marginBottom: 4 }}>No tools matched</h2>
          <p style={{ margin: 0 }}>
            Try a different keyword like “compress”, “resize” or “split”.
          </p>
        </div>
      )}

      <AdSlot variant="rectangle" slot="directory-bottom" />
    </div>
  );
}

// Extracted helper keeps the component readable.
type Filter = "all" | "image" | "pdf" | "excel" | "word" | "ai" | "calculator" | "utility";

const FILTERS: Filter[] = [
  "all",
  "image",
  "pdf",
  "excel",
  "word",
  "ai",
  "calculator",
  "utility",
];

const FILTER_LABELS: Record<Filter, string> = {
  all: "All",
  image: "Image",
  pdf: "PDF",
  excel: "Excel",
  word: "Word",
  ai: "AI",
  calculator: "Calculators",
  utility: "Utility",
};

function filterTools(query: string, category: Filter) {
  const q = query.trim().toLowerCase();
  return TOOLS.filter((tool) => {
    if (category !== "all" && tool.category !== category) return false;
    if (!q) return true;
    return matches(tool, q);
  });
}

/** Validate the `?category=` value from the URL, falling back to "all". */
function readCategory(value: string | null): Filter {
  return value && (FILTERS as readonly string[]).includes(value) ? (value as Filter) : "all";
}
