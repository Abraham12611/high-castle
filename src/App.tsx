import { useEffect } from "react";
import { Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { AgentChip, DashNav, SiteFooter, SiteHeader, Toaster } from "./ui";
import { Link } from "react-router-dom";
import { Key } from "./ui";
import { Landing } from "./pages/Landing";
import { About, Garrison, AgentProfile } from "./pages/Public";
import { Keep } from "./pages/Keep";
import { Runs, RunDetail, NewRun } from "./pages/Runs";
import { Findings, FindingDetail, Cves } from "./pages/Findings";
import { Repos, Gatehouse, Settings } from "./pages/Manage";

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => window.scrollTo(0, 0), [pathname]);
  return null;
}

function PublicLayout() {
  return (
    <>
      <SiteHeader />
      <Outlet />
      <SiteFooter />
    </>
  );
}

function DashLayout() {
  const overview = useQuery(api.runs.overview);
  const lastAgent = overview?.active[0]?.agent ?? overview?.recent[0]?.agent ?? "warden";
  return (
    <>
      <header className="dash-head">
        <div className="wrap">
          <Link to="/" className="brand" style={{ fontSize: "1.6rem" }}>
            <img src="/brand/logo.svg" alt="HighCastle" />
          </Link>
          <DashNav gatehouse={overview?.gatehouse} />
          <AgentChip id={lastAgent} />
          <Key to="/dashboard/runs/new" small>Start a run</Key>
        </div>
      </header>
      <main className="wrap" style={{ paddingBottom: "6rem" }}>
        <Outlet />
      </main>
    </>
  );
}

export function App() {
  return (
    <>
      <ScrollTop />
      <Toaster />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Landing />} />
          <Route path="garrison" element={<Garrison />} />
          <Route path="garrison/:agent" element={<AgentProfile />} />
          <Route path="about" element={<About />} />
        </Route>
        <Route path="dashboard" element={<DashLayout />}>
          <Route index element={<Keep />} />
          <Route path="runs" element={<Runs />} />
          <Route path="runs/new" element={<NewRun />} />
          <Route path="runs/:id" element={<RunDetail />} />
          <Route path="findings" element={<Findings />} />
          <Route path="findings/:id" element={<FindingDetail />} />
          <Route path="cves" element={<Cves />} />
          <Route path="repos" element={<Repos />} />
          <Route path="garrison" element={<Garrison inApp />} />
          <Route path="garrison/:agent" element={<AgentProfile inApp />} />
          <Route path="gatehouse" element={<Gatehouse />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<div className="wrap" style={{ padding: "6rem 0" }}><h1 className="page-title">Not found</h1><p className="page-sub"><Link to="/" style={{ color: "var(--gold)" }}>Back to the gate</Link></p></div>} />
      </Routes>
    </>
  );
}
