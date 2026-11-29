"use client";

import { useState } from "react";
import type { WorkspaceCrawlPage } from "@website-bot-scroll/db/site-workspace";

type PageList = { status: "idle" | "loading" | "error" } | { status: "loaded"; pages: WorkspaceCrawlPage[] };

export function CollectedPages({ endpoint, count }: { endpoint: string; count: number }) {
  const [list, setList] = useState<PageList>({ status: "idle" });
  async function loadPages() {
    setList({ status: "loading" });
    try {
      const response = await fetch(`${endpoint}?view=pages`, { cache: "no-store" });
      if (!response.ok || response.redirected) throw new Error("Page list unavailable");
      const pages: WorkspaceCrawlPage[] = await response.json();
      setList({ status: "loaded", pages });
    } catch {
      setList({ status: "error" });
    }
  }

  return <details className="crawl-result-details" onToggle={(event) => {
    if (event.currentTarget.open && list.status === "idle") void loadPages();
  }}>
    <summary>View collected pages ({count})</summary>
    {list.status === "loading" ? <p role="status">Loading collected pages…</p> : null}
    {list.status === "error" ? <div role="alert">
      <p>Couldn’t load the collected pages.</p>
      <button type="button" className="button button-small button-ghost" onClick={() => void loadPages()}>Try again</button>
    </div> : null}
    {list.status === "loaded" ? list.pages.length ? <div className="crawl-page-scroll" tabIndex={0} role="region" aria-label="Collected page results">
      <table className="crawl-page-table">
        <thead><tr><th scope="col">Final URL</th><th scope="col">Response</th></tr></thead>
        <tbody>{list.pages.map(({ url, statusCode }, index) => <tr key={index}>
          <td>{url}</td><td>{statusCode !== null ? <span className="crawl-http-badge" data-success={statusCode >= 200 && statusCode < 300}>HTTP {statusCode}</span> : "Unavailable"}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p>No page details are available for this report.</p> : null}
  </details>;
}
