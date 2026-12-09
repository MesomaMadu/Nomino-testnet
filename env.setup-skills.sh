#!/usr/bin/env bash
# =============================================================================
# env.setup-skills.sh — Compiled Antigravity Skills & Plugins Environment Setup
# Generated automatically: 180 standalone skills + 6 plugins
# Usage:
#   ./env.setup-skills.sh               # Sync/verify skills into target dir
#   ./env.setup-skills.sh --list        # Print full compiled skill & plugin manifest
#   ./env.setup-skills.sh --pack [out]  # Pack local skills into a portable .tar.gz
#   ./env.setup-skills.sh --unpack <gz> # Unpack a portable skills archive into target
# Env overrides:
#   SKILLS_SOURCE_DIR   Source skills root (default: $HOME/.gemini/config/skills)
#   SKILLS_TARGET_DIR   Target skills root (default: ./.agents/skills)
# =============================================================================
set -euo pipefail

SKILLS_SOURCE_DIR="${SKILLS_SOURCE_DIR:-$HOME/.gemini/config/skills}"
PLUGINS_SOURCE_DIR="${PLUGINS_SOURCE_DIR:-$HOME/.gemini/config/plugins}"
SKILLS_TARGET_DIR="${SKILLS_TARGET_DIR:-./.agents/skills}"

# --- Compiled Standalone Skills Manifest (180 total) ---
INSTALLED_SKILLS=(
  "accept-agent-payments" # Use when a developer wants to monetize an API, endpoint, service, model, dataset, tool, or agent-facing resource with Circle USDC pay-per-ca
  "accessibility-engineering" # Audits existing interfaces for WCAG 2.2 AA conformance and remediates the violations found. Use when auditing a page or component for access
  "agent-wallet-policy" # View spending policy on a Circle agent wallet — per-transaction, daily, weekly, and monthly USDC caps and contract allowlists via the `circl
  "algorithmic-art" # Creating algorithmic art using p5.js with seeded randomness and interactive parameter exploration. Use this when users request creating art 
  "animejs" # Timeline, CSS, SVG, and DOM property animations using animejs.
  "api-and-interface-design" # Guides stable API and interface design. Use when designing APIs, module boundaries, or any public interface. Use when creating REST or Graph
  "ask-matt" # Ask which skill or flow fits your situation. A router over the skills in this repo.
  "babylonjs" # Real-time 3D WebGL/WebGPU scenes, physics, and skeletal/keyframe animations using @babylonjs/core.
  "banner-design" # Design banners for social media, ads, website heroes, creative assets, and print. Multiple art direction options with optional generated or 
  "blender-bpy" # Headless 3D scene generation, keyframe animation, and rendering via Blender Python (bpy) scripts.
  "brainstorming" # You MUST use this before any creative work - creating features, building components, adding functionality, modifying behavior, or planning a
  "brand" # Brand voice, visual identity, messaging frameworks, asset management, brand consistency. Activate for branded content, tone of voice, market
  "bridge-tokens" # Build browser or server token bridging across chains with Circle App Kit or standalone Bridge Kit. Bridges USDC across CCTP chains (EVM and 
  "browser-testing-with-devtools" # Tests in real browsers via Chrome DevTools MCP. Use when building or debugging anything that runs in a browser. Use when you need to inspect
  "buy-crypto" # Set up and integrate Circle Onramp, the hosted widget that lets end users buy crypto with fiat (bank transfer, debit card, Apple Pay, Google
  "canvas-design" # Create beautiful visual art in .png and .pdf documents using design philosophy. You should use this skill when the user asks to create a pos
  "caveman" # Terse caveman voice: answer first, fluff gone, every technical fact kept. Use for /caveman, "caveman mode", "talk like caveman", "be brief",
  "ci-cd-and-automation" # Automates CI/CD pipeline setup. Use when setting up or modifying build and deployment pipelines. Use when you need to automate quality gates
  "circle-setup" # First-run onboarding for an AI agent using Circle's agent wallet: install the Circle CLI, keep telemetry off in sandboxes, get the user's Te
  "claude-api" # |-
  "claude-handoff" # Hand the current conversation off to a fresh background agent that picks up the work immediately.
  "code-review" # Review the changes since a fixed point (commit, branch, tag, or merge-base) along two axes: Standards (does the code follow this repo's docu
  "code-simplification" # Simplifies code for clarity. Use when refactoring code for clarity without changing behavior. Use when code works but is harder to read, mai
  "codebase-design" # Shared vocabulary for designing deep modules. Use when the user wants to design or improve a module's interface, find deepening opportunitie
  "constraint-driven-development" # Establishes a project's quality bar as a written contract and stops agents quietly lowering it. Interviews the user on which dimensions matt
  "context-engineering" # Optimizes agent context setup. Use when starting a new session, when agent output quality degrades, when switching between tasks, or when yo
  "deprecation-and-migration" # Manages deprecation and migration. Use when removing old systems, APIs, or features. Use when migrating users from one implementation to ano
  "design" # Comprehensive design skill: brand identity, design tokens, UI styling, logo generation (55 styles, Gemini, Atlas Cloud, MuAPI, or UberLLM AI
  "design-system" # Token architecture, component specifications, and slide generation. Three-layer tokens (primitive→semantic→component), CSS variables, spacin
  "diagnosing-bugs" # Diagnosis loop for hard bugs and performance regressions. Use when the user says "diagnose"/"debug this", or reports something broken/throwi
  "diagnosing-superpowers" # Use when a superpowers session went wrong and your human partner wants to know why — repeated work, ignored plans, stumbles, poor results, a
  "dispatching-parallel-agents" # Use when facing 2+ independent tasks that can be worked on without shared state or sequential dependencies
  "doc-coauthoring" # Guide users through a structured workflow for co-authoring documentation. Use when user wants to write documentation, proposals, technical s
  "documentation-and-adrs" # Records decisions and documentation, and detects when documentation has drifted from the code it describes. Use when you need to document an
  "docx" # Use this skill whenever the user wants to create, read, edit, or manipulate Word documents (.docx files) or Word templates (.dotx files). Tr
  "domain-modeling" # Build and sharpen a project's domain model. Use when discussing codebase terminology, writing or editing a GLOSSARY.md, or recording or edit
  "doubt-driven-development" # Subjects every non-trivial decision to a fresh-context adversarial review before it stands. Use when you want every assumption cross-examine
  "executing-plans" # Use when executing an implementation plan in the current session as the implementer yourself — your human partner chose inline execution, or
  "figma-3d-transforms" # Add or edit 3D transforms — depth, perspective, z-axis rotation, tilt, isometric, and parallax looks that flat 2D rotation cannot express. U
  "figma-code-connect" # Creates and maintains Figma Code Connect template files that map Figma components to code snippets. Use when the user mentions Code Connect,
  "figma-code-workflows" # Import existing local projects, HTML files, or GitHub repos into Figma as editable Design layers, runnable Code Layers, or standalone Code/M
  "figma-create-new-file" # Always use this skill when the user wants to create a new Figma Design, FigJam, or Slides file. You MUST invoke this skill BEFORE every `cre
  "figma-design-to-code" # **MANDATORY prerequisite** — you MUST invoke this skill BEFORE calling the `get_design_context` Figma MCP tool. You MUST trigger this skill 
  "figma-generate-design" # Use this skill alongside figma-use when the task involves translating an application page, view, or multi-section layout into Figma. Trigger
  "figma-generate-diagram" # MANDATORY prerequisite — load this skill BEFORE every `generate_diagram` tool call. NEVER call `generate_diagram` directly without loading t
  "figma-generate-library" # Build or update a professional-grade design system in Figma from a codebase. Use when the user wants to create variables/tokens, build compo
  "figma-generative-plugins" # **MANDATORY prerequisite** — load this skill before calling `create_generative_plugin` or `update_generative_plugin`. Use when the user asks
  "figma-implement-motion" # Translates Figma motion and animations into production-ready application code. Use when implementing animation/motion from a Figma design — 
  "figma-shaders" # **MANDATORY prerequisite** — load this skill before calling `create_shader` or `update_shader`. Use when the user asks to create, author, ch
  "figma-spec" # This skill is required to create, read, edit, review, or comment on Figma specs. You must read it when working on a PRD, brief, RFC or any k
  "figma-use" # **MANDATORY prerequisite** — you MUST invoke this skill BEFORE every `use_figma` tool call. NEVER call `use_figma` directly without loading 
  "figma-use-figjam" # Use this skill to create, edit, or inspect a FigJam board. It covers working with board content, managing pages, and adding, replacing, or g
  "figma-use-motion" # Motion / animation context for the `use_figma` MCP tool — animating Figma nodes via manual keyframes, animation styles, easing, and timeline
  "figma-use-slides" # Use this skill to create, edit, or inspect a Figma Slides deck. It covers building decks from scratch or from existing Design frames, adding
  "figma-weave-workflows" # Use BEFORE building, editing or wiring up a Figma Weave workflow graph or AI pipeline with the weave_* MCP tools. Carries the DAG, handle-ty
  "finishing-a-development-branch" # Use when implementation is complete, all tests pass, and you need to decide how to integrate the work
  "frontend-design" # Guidance for distinctive, intentional visual design when building new UI or reshaping an existing one. Helps with aesthetic direction, typog
  "frontend-ui-engineering" # Builds production-quality, accessible, responsive user-facing UIs. Use when building or modifying interfaces and pages, creating components,
  "fund-agent-wallet" # Fund a Circle agent wallet with USDC via the `circle` CLI. Payments are gas-abstracted: users pay with USDC only, no ETH required. Covers tw
  "generate-project-plan" # Generate a FigJam project plan board from a PRD plus codebase context. Interactive flow: research → propose sections → per-section deep rese
  "gifenc" # Fast pure-JavaScript encoding of Canvas or WebGL frames into animated GIF files using gifenc.
  "git-guardrails-claude-code" # Set up Claude Code hooks to block dangerous git commands (push, reset --hard, clean, branch -D, etc.) before they execute. Use when user wan
  "git-workflow-and-versioning" # Structures git workflow practices. Use when making any code change. Use when committing, branching, resolving conflicts, splitting uncommitt
  "godot" # 2D and 3D game scenes (.tscn), AnimationPlayer tracks, and GDScript logic for Godot Engine.
  "graphify" # any input (code, docs, papers, images) → knowledge graph → clustered communities → HTML + JSON + audit report
  "grill-me" # A relentless interview to sharpen a plan or design.
  "grill-with-docs" # A relentless interview to sharpen a plan or design, which also creates docs (ADR's and glossary) as we go.
  "grilling" # Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any 'grill' trig
  "handoff" # Compact the current conversation into a handoff document for another agent to pick up.
  "idea-refine" # Refines raw ideas into sharp, actionable concepts through structured divergent and convergent thinking. Use when an idea is still vague, whe
  "implement" # Implement a piece of work based on a spec or set of tickets.
  "implement-spec" # Implement the result of /to-spec and /to-tickets in code.
  "improve-codebase-architecture" # Scan a codebase for deepening opportunities, present them as a visual HTML report, then grill through whichever one you pick.
  "incremental-implementation" # Delivers changes incrementally in thin, verifiable slices. Use when implementing any feature or change that touches more than one file, or w
  "interview-me" # Extracts what the user actually wants instead of what they think they should want. Achieves this through one-question-at-a-time interview un
  "investigate-first" # Diagnose ambiguous failures before editing. Use for unknown causes, intermittent behavior, performance regressions, or investigations needin
  "karpathy-guidelines" # Behavioral guidelines to reduce common LLM coding mistakes. Use when writing, reviewing, or refactoring code to avoid overcomplication, make
  "konva" # Interactive 2D HTML5 Canvas stages, layers, shapes, and tweens using Konva / react-konva.
  "lean-build" # Build feature work with high overbuilding risk. Use for new behavior, product slices, or integrations where repository reuse, strict scope, 
  "loop-me" # Grill me about specs for the workflows I want to build, within this workspace.
  "lottie-web" # Rendering and controlling Bodymovin/After Effects JSON animations on the web using lottie-web.
  "lume" # Declarative HTML/CSS3D and WebGL 3D scenes using LUME custom elements.
  "manim" # Programmatic mathematical diagrams, charts, and technical explainer videos in Python using Manim Community Edition.
  "mcp-builder" # Guide for creating high-quality MCP (Model Context Protocol) servers that enable LLMs to interact with external services through well-design
  "migration" # Implement reversible compatibility-safe transitions. Use for schema, data, API, protocol, configuration, or dependency migrations requiring 
  "motion" # Declarative React, JS, and Vue UI animations, gestures, and layout transitions using the motion package.
  "motion-canvas" # Procedural 2D motion graphics and explainer videos in TypeScript using @motion-canvas/core and @motion-canvas/2d.
  "motionsites-web-builder" # Build cinematic, award-level websites, landing pages and hero sections (or detailed prompts for Lovable, Bolt, v0 and other builders) from r
  "observability-and-instrumentation" # Instruments code so production behavior is visible and diagnosable. Use when adding logging, metrics, tracing, or alerting. Use when shippin
  "ola" # Smooth numeric interpolation and spring-like value transitions using the lightweight ola JS library.
  "pay-via-agent-wallet" # Use this skill when the user wants to call a paid API, look something up online, search for data, get prices, odds, or stats, or use any pai
  "pdf" # Use this skill whenever the user wants to do anything with PDF files. This includes reading or extracting text/tables from PDFs, combining o
  "perfect-docs" # The target state for a library's documentation site: quick starts, Learn, Guides and Reference, one home per fact, concepts taught in learni
  "performance-optimization" # Optimizes application performance across frontend, backend, queries, and databases. Use when performance requirements exist, when you suspec
  "planning-and-task-breakdown" # Breaks work into ordered tasks. Use when you have a spec or clear requirements and need to break work into implementable tasks. Use when a t
  "ponytail" # Lazy senior dev mode: the smallest change that fully solves the task, and a reply a busy human understands in one read. Use on any coding ta
  "pptx" # Use this skill any time a .pptx or .potx file is involved in any way — as input, output, or both. This includes: creating slide decks, pitch
  "pr" # Use when writing a PR body.
  "proton-particles" # 2D particle emitters, forces, and bursts in JavaScript using proton-engine.
  "prototype" # Build a throwaway prototype to answer a design question. Use when the user wants to sanity-check whether a state model or logic feels right,
  "receiving-code-review" # Use when receiving code review feedback, before implementing suggestions, especially if feedback seems unclear or technically questionable -
  "recover-eco-funds" # Recover USDC from a legacy Circle CLI Gateway `--method eco` deposit whose fixed refund recipient is the SCA's backing EOA. Use this skill f
  "remotion-best-practices" # Router for all Remotion skills
  "remotion-captions" # Transcribing, displaying and animating captions
  "remotion-create" # Create a new Remotion video
  "remotion-docs" # Search Remotion documentation
  "remotion-elements" # Installs Elements, reusable video components such as titles, backgrounds, charts and caption styles, into a Remotion project with `npx remot
  "remotion-interactivity" # Structures Remotion markup so layers, timing and styles are editable in Remotion Studio. Use when writing a new composition or restructuring
  "remotion-license" # Find Remotion license information, FAQs, terms, and where to buy a license.
  "remotion-maps" # Remotion Map animation knowledge
  "remotion-markup" # Content, animation and effects best practices
  "remotion-multimedia" # Interacting with Mediabunny
  "remotion-render" # Export a Remotion video, still image, or editable OpenTimelineIO timeline
  "remotion-saas" # Build an app with Remotion
  "remotion-studio" # Preview a Remotion video
  "remotion-upgrade" # Upgrade Remotion, and related packages
  "requesting-code-review" # Use when completing tasks, implementing major features, or before merging to verify work meets requirements
  "research" # Investigate a question against high-trust primary sources and capture the findings as a Markdown file in the repo. Use when the user wants a
  "retro" # Conduct a retrospective on a coding session.
  "safe-refactor" # Restructure code while preserving behavior. Use for extraction, consolidation, ownership moves, or cleanup where verification must bracket s
  "scaffold-exercises" # Create exercise directory structures with sections, problems, solutions, and explainers that pass linting. Use when user wants to scaffold e
  "security-and-hardening" # Hardens code against vulnerabilities. Use when auditing an input handler for vulnerabilities, when handling user input, authentication, data
  "security-audit" # Security guidance and vulnerability review for codebases, APIs, services, CLI tools, libraries, and daemons. Use for security questions, foc
  "setup-matt-pocock-skills" # Configure this repo for the engineering skills: set up its issue tracker, triage label vocabulary, and domain doc layout. Run once before fi
  "setup-pre-commit" # Set up Husky pre-commit hooks with lint-staged (Prettier), type checking, and tests in the current repo. Use when user wants to add pre-comm
  "setup-ts-deep-modules" # Wire dependency-cruiser into a TypeScript repo so each package is a deep module, with implementation hidden in subfolders and reachable only
  "shifty" # Low-level, high-performance JavaScript tweening loops using shifty.
  "shipping-and-launch" # Prepares production launches. Use when preparing to deploy to production, or when asking what needs to be in place before shipping. Use when
  "skill-creator" # Create new skills, modify and improve existing skills, and measure skill performance. Use when users want to create a skill from scratch, ed
  "slides" # Create strategic HTML presentations with Chart.js, design tokens, responsive layouts, copywriting formulas, and contextual slide strategies.
  "software-factory" # Shared language for designing a software factory: the tasks it runs and the services it plugs into.
  "source-driven-development" # Grounds every implementation decision in official documentation. Use when you want to verify an approach against the official docs before im
  "spec-driven-development" # Creates specs before coding. Use when starting a new project, feature, or significant change and no specification exists yet. Use when draft
  "subagent-driven-development" # Use when executing implementation plans with independent tasks in the current session
  "surgical-patch" # Fix bugs and small behavior changes at the narrowest responsible layer. Use when regression proof, preserved surrounding behavior, and task-
  "swap-tokens" # Build browser or server token swaps with Circle App Kit or standalone Swap Kit. Supports keyless (permissionless) swaps, EVM and Solana brow
  "systematic-debugging" # Use when encountering any bug, test failure, or unexpected behavior, before proposing fixes
  "taste-skill" # >-
  "tdd" # Test-driven development. Use when the user wants to build features or fix bugs test-first, mentions "red-green-refactor", or wants integrati
  "teach" # Teach the user a new skill or concept, within this workspace.
  "template" # Replace with description of the skill and when Claude should use it.
  "theme-factory" # Toolkit for styling artifacts with a theme. These artifacts can be slides, docs, reportings, HTML landing pages, etc. There are 10 pre-set t
  "threejs" # Interactive 3D WebGL/WebGPU scenes, meshes, shaders, and animation mixers using Three.js.
  "to-questionnaire" # Turn a decision you can't fully answer into a questionnaire for someone else to fill in.
  "to-spec" # Turn the current conversation into a spec and publish it to the project issue tracker: no interview, just synthesis of what you've already d
  "to-tickets" # Break a plan, spec, or the current conversation into a set of tracer-bullet tickets, each declaring its blocking edges, published to the con
  "triage" # Move issues and external PRs through a state machine of triage roles, categorise, verify, grill if needed, and write agent-ready briefs.
  "tweenjs" # Chained property tweening and timeline sequencing in JavaScript using @createjs/tweenjs.
  "twojs" # Renderer-agnostic 2D vector graphics across SVG, Canvas, and WebGL using two.js.
  "ui-styling" # Create beautiful, accessible user interfaces with shadcn/ui components (built on Radix UI + Tailwind), Tailwind CSS utility-first styling, a
  "unify-balance" # Build browser or server unified cross-chain USDC balances with Circle App Kit or standalone Unified Balance Kit. Supports deposit, spend, ge
  "unslop" # Turns vibecoded, AI-looking UI into a designed interface with its own character. Finds a direction from the product itself, then fixes spaci
  "use-agent-wallet" # Set up and manage a Circle agent wallet through the `circle` CLI. The agent wallet is Circle's programmatic USDC wallet for AI agents — used
  "use-arc" # Provide instructions on how to build with Arc, Circle's blockchain where USDC is the native gas token. Arc offers key advantages: USDC as ga
  "use-circle-cli" # Use this skill when the user wants to do anything onchain with stablecoins, USDC, or Circle through a CLI — paying for APIs, sending USDC, b
  "use-circle-wallets" # Choose and implement the right Circle wallet type for your application. Compares developer-controlled, user-controlled, and modular (passkey
  "use-developer-controlled-wallets" # Create and manage Circle developer-controlled wallets where the application retains full custody of wallet keys on behalf of end-users. Cove
  "use-gateway" # Integrate Circle Gateway to hold a unified USDC balance across multiple blockchains and transfer USDC instantly (<500ms) via permissionless 
  "use-modular-wallets" # Build crypto wallets using Circle Modular Wallets SDK with passkey authentication, gasless transactions, and extensible module architecture.
  "use-smart-contract-platform" # Deploy, import, interact with, and monitor smart contracts using Circle Smart Contract Platform APIs. Supports bytecode deployment, template
  "use-usdc" # USDC is Circle's stablecoin deployed across multiple blockchain ecosystems including EVM chains (Ethereum, Base, Arbitrum, Polygon, Arc) and
  "use-user-controlled-wallets" # Build non-custodial wallets where end users retain control of their private keys via Circle's user-controlled wallets SDK. Supports Google, 
  "using-agent-skills" # Discovers and invokes agent skills. Use when starting a session, or when you need to decide which skill or workflow applies to the piece of 
  "using-git-worktrees" # Use when starting feature work that needs isolation from current workspace or before executing implementation plans - ensures an isolated wo
  "using-superpowers" # Use when starting any conversation - establishes how to find and use skills, requiring skill invocation before ANY response including clarif
  "verification-before-completion" # Use when about to claim work is complete, fixed, or passing, before committing or creating PRs - requires running verification commands and 
  "verify-and-stop" # Prove existing work meets acceptance conditions without expanding scope. Use for validation-only tasks, completion checks, focused gate runs
  "video-interaction-mapper" # This skill should be used when the user asks to analyze a UI screen recording and map interaction states into Figma. Trigger for requests su
  "wait-what" # Stop. That last message did not land: re-pitch it.
  "wayfinder" # Plan a huge chunk of work (more than one agent session can hold) as a shared map of decision tickets on your issue tracker, and resolve them
  "web-artifacts-builder" # Suite of tools for creating elaborate, multi-component claude.ai HTML artifacts using modern frontend web technologies (React, Tailwind CSS,
  "webapp-testing" # Toolkit for interacting with and testing local web applications using Playwright. Supports verifying frontend functionality, debugging UI be
  "wizard" # Generate an interactive bash wizard that walks a human through steps only they can perform. Use when provisioning infrastructure, setting up
  "writing-beats" # Writing, exploit; assemble raw material into a journey of beats, grounding each term before a beat leans on it.
  "writing-for-agents" # Writing documents for agents. Use when creating or editing skills, or modifying AGENTS.md or CLAUDE.md.
  "writing-fragments" # Writing, explore: mine raw fragments, no structure yet.
  "writing-plans" # Use when you have a spec or requirements for a multi-step task, before touching code
  "writing-shape" # Writing, exploit: shape raw material into an article, paragraph by paragraph.
  "writing-skills" # Use when creating new skills, editing existing skills, or verifying skills work before deployment
  "xlsx" # Use this skill any time a spreadsheet file is the primary input or output. This means any task where the user wants to: open, read, edit, or
)

# --- Compiled Antigravity Plugins Manifest (6 total) ---
INSTALLED_PLUGINS=(
  "android-cli-plugin|Android CLI|1.0.16625370|4"
  "canva|Canva|1.0.0-agy.b0e08437|7"
  "chrome-devtools-plugin|Chrome DevTools|1.10.1|6"
  "figma|Figma|2.2.239-agy.82ddeba0|18"
  "supabase|Supabase|0.1.17-agy.a224d9f1|2"
  "vercel-plugin|Vercel|0.57.0-agy.1246ba50|40"
)

list_manifest() {
  echo "=== Standalone Skills (${#INSTALLED_SKILLS[@]}) ==="
  for s in "${INSTALLED_SKILLS[@]}"; do
    printf "  - %s\n" "$s"
  done
  echo ""
  echo "=== Installed Plugins (${#INSTALLED_PLUGINS[@]}) ==="
  for row in "${INSTALLED_PLUGINS[@]}"; do
    IFS="|" read -r id label ver scount <<< "$row"
    printf "  - %s (%s v%s, %s plugin skills)\n" "$id" "$label" "$ver" "$scount"
  done
}

pack_skills() {
  local out="${1:-skills-bundle.tar.gz}"
  if [ ! -d "$SKILLS_SOURCE_DIR" ]; then
    echo "ERROR: SKILLS_SOURCE_DIR not found: $SKILLS_SOURCE_DIR" >&2
    exit 1
  fi
  echo "Packing ${#INSTALLED_SKILLS[@]} skills from $SKILLS_SOURCE_DIR -> $out..."
  tar -czf "$out" -C "$SKILLS_SOURCE_DIR" "${INSTALLED_SKILLS[@]}"
  echo "Done: $out"
}

unpack_skills() {
  local archive="${1:-skills-bundle.tar.gz}"
  if [ ! -f "$archive" ]; then
    echo "ERROR: Archive not found: $archive" >&2
    exit 1
  fi
  mkdir -p "$SKILLS_TARGET_DIR"
  echo "Unpacking $archive -> $SKILLS_TARGET_DIR..."
  tar -xzf "$archive" -C "$SKILLS_TARGET_DIR"
  echo "Unpacked successfully into $SKILLS_TARGET_DIR"
}

sync_skills() {
  mkdir -p "$SKILLS_TARGET_DIR"
  local copied=0 missing=0
  for skill in "${INSTALLED_SKILLS[@]}"; do
    if [ -d "$SKILLS_SOURCE_DIR/$skill" ]; then
      rm -rf "$SKILLS_TARGET_DIR/$skill"
      cp -R "$SKILLS_SOURCE_DIR/$skill" "$SKILLS_TARGET_DIR/$skill"
      copied=$((copied + 1))
    else
      echo "WARN: missing in $SKILLS_SOURCE_DIR: $skill" >&2
      missing=$((missing + 1))
    fi
  done
  echo "Synced $copied/${#INSTALLED_SKILLS[@]} skills into $SKILLS_TARGET_DIR (missing: $missing)."
  echo ""
  echo "Plugins to ensure enabled in Antigravity Plugins Manager:"
  for row in "${INSTALLED_PLUGINS[@]}"; do
    IFS="|" read -r id label ver scount <<< "$row"
    printf "  * %s (%s v%s)\n" "$label" "$id" "$ver"
  done
}

case "${1:-sync}" in
  --list|-l) list_manifest ;;
  --pack) pack_skills "${2:-skills-bundle.tar.gz}" ;;
  --unpack) unpack_skills "${2:-skills-bundle.tar.gz}" ;;
  sync|--sync-local|"") sync_skills ;;
  *) echo "Usage: $0 [--list | --pack [file.tar.gz] | --unpack <file.tar.gz> | --sync-local]" >&2; exit 1 ;;
esac
