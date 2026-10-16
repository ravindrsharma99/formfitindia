import { Link } from "react-router-dom";

import type { Tool } from "../../types/tool";

export function ToolCard({ tool }: { tool: Tool }) {
  const isAvailable = tool.status === "available";

  const inner = (
    <>
      <div className="tool-card__top">
        <span className="tool-card__icon" aria-hidden="true">
          {tool.icon}
        </span>
        <span className="tool-card__name">{tool.name}</span>
      </div>
      <p className="tool-card__desc">{tool.shortDescription}</p>
      <span className={`pill ${isAvailable ? "pill--available" : ""}`}>
        {isAvailable ? "Ready" : "Coming soon"}
      </span>
    </>
  );

  if (!isAvailable) {
    return (
      <div className="tool-card tool-card--disabled" aria-disabled="true">
        {inner}
      </div>
    );
  }

  return (
    <Link className="tool-card" to={tool.path}>
      {inner}
    </Link>
  );
}
