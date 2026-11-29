import { describe, expect, it } from "vitest";
import { compareCrawlPages, filterCrawlPages, crawlReportCsv } from "./crawl-report";

const first = { url: "https://example.com/about", statusCode: 200 };
const changed = { ...first, statusCode: 404 };
const onlyBaseline = { url: "https://example.com/contact", statusCode: 200 };
const onlySelected = { url: "https://example.com/shop", statusCode: null };

describe("crawl report data", () => {
  it("reports unique URLs and compares known status codes", () => {
    const result = compareCrawlPages([first, onlyBaseline, onlyBaseline], [changed, onlySelected]);
    expect(result).toEqual({ onlySelected: [onlySelected], onlyBaseline: [onlyBaseline], statusChanges: [{ url: first.url, baseline: 200, selected: 404 }] });
  });

  it("combines URL search and response filtering", () => {
    expect(filterCrawlPages([first, changed, onlyBaseline, onlySelected], " ABOUT ", "4xx")).toEqual([changed]);
    expect(filterCrawlPages([first, onlySelected], "", "unavailable")).toEqual([onlySelected]);
  });

  it("includes run coverage and escapes CSV values and formulas", () => {
    const csv = crawlReportCsv({
      id: "run-1", status: "PARTIAL", stopReason: "rate_limited",
      coverage: { discovered: 7, attempted: 2, collected: 1, failed: 1, unattempted: 5 },
    }, [{ url: '=HYPERLINK("x","y")', statusCode: 200 }]);
    expect(csv).toContain('"summary","run-1","","","PARTIAL","rate_limited","7","2","1","1","5"');
    expect(csv).toContain(`"'=HYPERLINK(""x"",""y"")"`);
  });
});
