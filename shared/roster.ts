/**
 * The garrison. Single source of truth for agent identity, flavour and capabilities.
 * Imported by the Convex backend (capabilities) and the web app (profile cards).
 */

export const AGENT_IDS = ["warden", "nyx", "q", "magpie", "argus", "kintsugi", "herald"] as const;
export type AgentId = (typeof AGENT_IDS)[number];

export type ToolName = "read_file" | "list_dir" | "grep" | "pr_files" | "write_file" | "run_cmd" | "start_app" | "http_local" | "osv_lookup" | "finish";

export type Agent = {
  id: AgentId;
  name: string;
  role: string;
  duty: string;
  /** Writes to the repository (branch + PR). Mutating agents always need an approval click. */
  mutates: boolean;
  /** Read-only agents may be chained automatically. */
  autoChain: boolean;
  tools: ToolName[];
  maxSteps: number;
  stats: { label: string; value: number }[];
  computer: { name: string; note: string };
  quote: string;
  origin: string;
  tags: string[];
  colour: string;
  avatar: string;
};

export const ROSTER: Record<AgentId, Agent> = {
  warden: {
    id: "warden",
    name: "Warden",
    role: "Gatekeeper",
    duty: "Detonates the pull request in an egress-locked Sprite. Installs, runs the tests, plants canary secrets and records everything the code does.",
    mutates: false,
    autoChain: true,
    tools: [],
    maxSteps: 0,
    stats: [
      { label: "Vigilance", value: 98 },
      { label: "Patience", value: 95 },
      { label: "Speed", value: 61 },
      { label: "Trust issues", value: 99 },
    ],
    computer: { name: "Cray-1", note: "Bulky, loud, and nothing gets past the front door." },
    quote: "Tests pass. That is not the same as innocent.",
    origin: "Stood at the gate of a package registry for eleven years. Has never once accepted a postinstall script at face value.",
    tags: ["detonation", "egress", "canaries", "supply chain"],
    colour: "#fec242",
    avatar: "/brand/agent-warden.webp",
  },
  nyx: {
    id: "nyx",
    name: "Nyx",
    role: "Pentester",
    duty: "Thinks like an attacker. Maps entry points, follows untrusted input to the code it can hurt, then writes and runs a proof of concept against the app inside the Sprite.",
    mutates: false,
    autoChain: false,
    tools: ["pr_files", "read_file", "list_dir", "grep", "run_cmd", "start_app", "http_local", "finish"],
    maxSteps: 18,
    stats: [
      { label: "Cunning", value: 97 },
      { label: "Stealth", value: 93 },
      { label: "Charm", value: 40 },
      { label: "Caffeine", value: 88 },
    ],
    computer: { name: "ThinkPad T60", note: "Sticker over the webcam. Sticker over the sticker." },
    quote: "Every endpoint is a door. I just check which ones are unlocked.",
    origin: "Learned to read code by breaking it. Prefers the night shift and the second-to-last route in the file.",
    tags: ["access control", "injection", "auth", "PoC"],
    colour: "#d76839",
    avatar: "/brand/agent-nyx.webp",
  },
  q: {
    id: "q",
    name: "Q",
    role: "Security researcher",
    duty: "Watches advisories on OSV, matches them to what the repository installs, and explains each one in plain language.",
    mutates: false,
    autoChain: true,
    tools: ["pr_files", "read_file", "list_dir", "grep", "osv_lookup", "finish"],
    maxSteps: 10,
    stats: [
      { label: "Knowledge", value: 99 },
      { label: "Gadgets", value: 96 },
      { label: "Dry wit", value: 92 },
      { label: "Field work", value: 30 },
    ],
    computer: { name: "Apple Lisa", note: "For sentimental reasons, and a very good story." },
    quote: "Do try not to break it. I shall have to explain the invoice.",
    origin: "Keeps a card index of every CVE since 1999. Has opinions about version ranges.",
    tags: ["CVEs", "OSV", "dependencies", "threat model"],
    colour: "#f3e5c8",
    avatar: "/brand/agent-q.webp",
  },
  magpie: {
    id: "magpie",
    name: "Magpie",
    role: "Secrets and supply chain",
    duty: "Hunts hardcoded secrets, leaked tokens, new or typosquatted dependencies, install-script tricks and CI workflow edits.",
    mutates: false,
    autoChain: true,
    tools: ["pr_files", "read_file", "list_dir", "grep", "finish"],
    maxSteps: 10,
    stats: [
      { label: "Sharp eyes", value: 96 },
      { label: "Hoarding", value: 99 },
      { label: "Subtlety", value: 55 },
      { label: "Shiny things", value: 100 },
    ],
    computer: { name: "Raspberry Pi 1", note: "Taped inside a biscuit tin." },
    quote: "That token is very shiny. And it is not yours.",
    origin: "Collects every string that looks like a key. Returns the real ones to their owners.",
    tags: ["secrets", "typosquats", "CI tampering", "lockfiles"],
    colour: "#fdd363",
    avatar: "/brand/agent-magpie.webp",
  },
  argus: {
    id: "argus",
    name: "Argus",
    role: "Skeptic",
    duty: "Tries to prove every finding wrong. May only throw one out by pointing at the line of code that stops the attack.",
    mutates: false,
    autoChain: true,
    tools: ["pr_files", "read_file", "list_dir", "grep", "run_cmd", "start_app", "http_local", "finish"],
    maxSteps: 12,
    stats: [
      { label: "Doubt", value: 100 },
      { label: "Thoroughness", value: 94 },
      { label: "Optimism", value: 3 },
      { label: "Eyes", value: 100 },
    ],
    computer: { name: "Beige tower, 12 case fans", note: "Hand built. Every fan has a name." },
    quote: "Show me the line that stops it. No line? Then it is real.",
    origin: "Has a hundred eyes and has never closed all of them at once.",
    tags: ["verification", "false positives", "review"],
    colour: "#8fa3b8",
    avatar: "/brand/agent-argus.webp",
  },
  kintsugi: {
    id: "kintsugi",
    name: "Kintsugi",
    role: "Patcher",
    duty: "Writes the smallest fix that meets the finding's guarantee, adds a regression test, runs the tests and opens a fix pull request.",
    mutates: true,
    autoChain: false,
    tools: ["read_file", "list_dir", "grep", "write_file", "run_cmd", "finish"],
    maxSteps: 16,
    stats: [
      { label: "Precision", value: 95 },
      { label: "Calm", value: 99 },
      { label: "Speed", value: 70 },
      { label: "Scope creep", value: 2 },
    ],
    computer: { name: "Framework laptop", note: "Stickers on every replaceable part." },
    quote: "A crack is part of the story. I just fill it with gold.",
    origin: "Named for the art of repairing broken pottery with gold. Never rewrites what only needs mending.",
    tags: ["patches", "regression tests", "fix PRs"],
    colour: "#ffd84a",
    avatar: "/brand/agent-kintsugi.webp",
  },
  herald: {
    id: "herald",
    name: "Herald",
    role: "Reporter",
    duty: "Turns the evidence into a short, polite pull request comment and a maintainer summary. Never changes the verdict.",
    mutates: false,
    autoChain: true,
    tools: [],
    maxSteps: 0,
    stats: [
      { label: "Diplomacy", value: 97 },
      { label: "Brevity", value: 90 },
      { label: "Pomp", value: 80 },
      { label: "Typos", value: 0 },
    ],
    computer: { name: "Typewriter", note: "It is a computer if you are brave." },
    quote: "Hear ye. Your pull request is welcome, once the door is fixed.",
    origin: "Reads every report aloud before sending it. Cuts half of it.",
    tags: ["PR comments", "summaries", "advisories"],
    colour: "#fff3dc",
    avatar: "/brand/agent-herald.webp",
  },
};

export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const VERDICTS = ["safe", "needs_changes", "suspicious", "inconclusive"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABEL: Record<Verdict, string> = {
  safe: "Safe",
  needs_changes: "Needs changes",
  suspicious: "Suspicious",
  inconclusive: "Inconclusive",
};
