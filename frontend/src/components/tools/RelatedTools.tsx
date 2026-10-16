import { TOOLS } from "../../constants/tools";
import type { Tool } from "../../types/tool";
import { ToolCard } from "../common/ToolCard";
import "../../styles/related-tools.css";

/** How many sibling tools to cross-link from each tool page. */
const MAX_RELATED = 6;

interface RelatedToolsProps {
  tool: Tool;
  /** Human-readable category name, e.g. "PDF Tools". */
  categoryLabel: string;
}

/**
 * Internal-linking block shown at the bottom of every tool page. It links to
 * sibling tools in the same category, which helps both crawl depth and users
 * who are looking for an adjacent operation.
 */
export function RelatedTools({ tool, categoryLabel }: RelatedToolsProps) {
  const related = TOOLS.filter(
    (candidate) =>
      candidate.category === tool.category &&
      candidate.id !== tool.id &&
      candidate.status === "available",
  ).slice(0, MAX_RELATED);

  if (related.length === 0) return null;

  return (
    <section className="related-tools" aria-labelledby="related-tools-heading">
      <h2 id="related-tools-heading" className="related-tools__title">
        More {categoryLabel}
      </h2>
      <div className="tool-grid related-tools__grid">
        {related.map((candidate) => (
          <ToolCard key={candidate.id} tool={candidate} />
        ))}
      </div>
    </section>
  );
}
