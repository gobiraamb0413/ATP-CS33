import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Home } from "../src/team/nivethith/pages/Home";
import Workspace from "../src/team/nivethith/pages/Workspace";
import { Dashboard } from "../src/team/gobiraam/pages/Dashboard";
import { ChatWidget } from "../src/team/sarukan/components/ChatWidget";
import { DataConnectorsView } from "../src/team/sarukan/components/DataConnectorsView";
import { RunHistoryView } from "../src/team/ashmiga/components/RunHistoryView";
import { AgentCopilotDrawer } from "../src/team/ashmiga/components/AgentCopilotDrawer";
import { STARTUP_SCENARIOS } from "../src/team/sarukan/services/StartupTelemetrySample";

describe("Phase 10 — Frontend Route & Integrated Component Render Verification", () => {
  it("renders /, /workspace, /dashboard, and shared components cleanly with zero fabricated claims", () => {
    const wrap = (el: React.ReactElement) =>
      renderToStaticMarkup(
        <MemoryRouter>{el}</MemoryRouter>
      );

    const homeHtml = wrap(<Home />);
    expect(homeHtml).toContain("Dev");
    expect(homeHtml).toContain("Open RootCause Studio");

    const workspaceHtml = wrap(<Workspace />);
    expect(workspaceHtml).toContain("RootCause Studio");
    expect(workspaceHtml).toContain("Upload CSV or XLSX Dataset");

    const dashHtml = wrap(<Dashboard />);
    expect(dashHtml).toContain("Dev");
    expect(dashHtml).toContain("Open RootCause Studio");
    expect(dashHtml).not.toContain("Acme Automation Systems");
    expect(dashHtml).not.toContain("Alex (CTO)");

    const emptyHistoryHtml = wrap(
      <RunHistoryView onLoadRun={() => undefined} liveRuns={[]} datasets={[]} />
    );
    expect(emptyHistoryHtml).toContain("No RootCause runs have been executed");
    expect(emptyHistoryHtml).not.toContain("run-2026-11-02-0941");

    const connectorsHtml = wrap(<DataConnectorsView liveDatasets={[]} />);
    expect(connectorsHtml).toContain("Roadmap");
    expect(connectorsHtml).not.toContain("128,450,000");

    const chatHtml = wrap(<ChatWidget />);
    expect(chatHtml).not.toContain("0.941");
    expect(chatHtml).not.toContain("run-8492");

    const copilotHtml = wrap(
      <AgentCopilotDrawer
        isOpen={true}
        onClose={() => undefined}
        scenario={STARTUP_SCENARIOS[0]}
        activeDatasetName="saas_accounts_billing"
      />
    );
    expect(copilotHtml).toContain("DevConcord Shared AI Copilot");
    expect(copilotHtml).toContain("saas_accounts_billing");
  });
});
