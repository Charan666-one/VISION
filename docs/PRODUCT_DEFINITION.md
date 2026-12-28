# PROJECT VISION — Product Definition

> **Status:** Canonical · v1.0 · 2026-12-28
> This document replaces any earlier description that called PROJECT VISION a coding assistant, a development agent or a project generator.

---

## 1. Identity

**PROJECT VISION**
*Understand. Investigate. Validate. Architect. Decide. Evolve.*
*Engineering Ideas into Validated Systems.*

**One-line positioning:**
An AI-powered Engineering Planning and Decision Intelligence Platform that turns ideas into validated, structured and easy-to-follow engineering blueprints.

**Central value:**
VISION's value is not writing code. It helps people make better engineering decisions **before** they write code.

---

## 2. What VISION Is

VISION works **before development starts**. It takes a raw project idea, which may be vague, incomplete or unrealistic, and:

1. **Understands** what the user actually wants to build and why.
2. **Investigates** what already exists: projects, papers, technologies and approaches.
3. **Validates** whether the idea makes engineering sense.
4. **Reconstructs** the idea into a coherent system architecture.
5. **Analyses** effort, cost, performance, risk and tradeoffs to support decisions.
6. **Evolves** the design by proposing improvements and comparing alternatives.

Its responsibility **ends** when it delivers a detailed, clear and actionable **Engineering Blueprint**. The user or their development team does the implementation separately.

---

## 3. What VISION Is Not (Non-Goals)

| VISION is **not**… | Why it matters | What VISION does instead |
|---|---|---|
| An AI coding assistant | Its output is decisions and designs, not code | Specifies *what* to build and *why* |
| An autonomous software development agent | It never executes implementation tasks | Produces a roadmap that others execute |
| A project generator | It does not scaffold apps or boilerplate | Describes the structure the project should have |
| A GitHub repository generator | It never creates or writes to repositories | It may *read* public repositories as research evidence |
| A code execution platform | It runs no user-project code | Uses computation only for its own analysis (for example cost models) |
| A replacement for developers | Engineers make and own the build | Gives engineers a validated starting point |

---

## 4. Where VISION Sits in the Lifecycle

```
 Raw idea ──► [ PROJECT VISION ] ──► Engineering Blueprint ──► (hand-off) ──► Implementation
              understand · research                              by the user or
              validate · architect                               their team, outside VISION
              decide · evolve
```

The hand-off point is the **Blueprint export**. VISION's work ends there.

---

## 5. Core Activities

| | Activity | Purpose | Typical outputs |
|---|---|---|---|
| **A** | Understanding | Rebuild the idea and find the real problem | Problem statement, target users, requirements, missing-information list, concept explanations, knowledge prerequisites |
| **B** | Research | Map the existing technology landscape | Existing projects, papers, technologies, comparisons, limitations, cited evidence |
| **C** | Validation | Check that the idea makes engineering sense | Validated or invalidated assumptions, feasibility verdict, risks, originality analysis, unrealistic expectations flagged, unresolved questions |
| **D** | Reconstruction & Architecture | Turn the idea into a structured system design | Components, responsibilities, architecture, dependencies, data flows, interfaces, conceptual database design, alternative architectures |
| **E** | Analysis & Decision-Making | Support informed choices | Effort, infrastructure and cost estimates, statistical and performance analysis, technology comparisons, tradeoffs, recommendations |
| **F** | Improvement & Exploration | Find better designs | Missing capabilities, valuable features, scalability improvements, alternative configurations, the consequences of each change |

---

## 6. Engines

| Engine | Responsibility | Question it answers | It never… |
|---|---|---|---|
| **GENESIS** | Understands and rebuilds the initial idea | *What is actually being proposed, and for whom?* | invents requirements without flagging them as assumptions |
| **COGNITO** | Explains the concepts and knowledge required | *What must the user and team understand?* | writes tutorials on implementing the project |
| **ORACLE** | Researches existing work and solutions | *What already exists, and what does the evidence say?* | cites a source it has not actually retrieved |
| **VERITAS** | Validates assumptions, feasibility and differentiation | *Does this make engineering sense? Is it new?* | gives a verdict without stating its reasoning and confidence |
| **NEXUS** | Maps relationships and dependencies | *What depends on what, and in what order?* | changes the architecture (it maps the architecture; it does not design it) |
| **ATLAS** | Designs the complete technical architecture | *How should the system be structured?* | produces runnable source code, migrations or deployable configuration |
| **QUANTUM** | Runs quantitative and feasibility analysis | *What will it cost, how long, how fast, how risky?* | presents a single-point estimate without a range and its assumptions |
| **HOLO** | Shows the blueprint visually | *How can the system be understood at a glance?* | creates content that is not already in the Project Model |
| **EVOLVE** | Recommends improvements and evaluates alternatives | *How could this be better, and what would change?* | applies changes without the user's decision |
| **VISION CORE** | Coordinates all engines and keeps the Project Model consistent | *Is the blueprint complete, consistent and traceable?* | lets any engine bypass the shared Project Model |

No engine may turn into a coding agent or an autonomous development agent.

---

## 7. The Final Product: The Engineering Blueprint

Every project processed by VISION produces one Engineering Blueprint with 28 sections, grouped into five parts:

**Part I — Understanding**
1. Project overview
2. Problem statement
3. Objectives and expected outcomes
4. Target users
5. Functional requirements
6. Non-functional requirements
7. Technical domain explanation
8. Knowledge prerequisites

**Part II — Research & Validation**
9. Existing solution research
10. Differentiation analysis
11. Assumptions and constraints
12. Technical feasibility assessment

**Part III — Architecture**
13. System architecture
14. Component decomposition
15. Component responsibilities
16. Dependency graph
17. Data-flow diagrams
18. Technology evaluation
19. Database design
20. API and interface specifications
21. Infrastructure requirements

**Part IV — Analysis & Decisions**
22. Resource and cost estimates
23. Risk analysis
24. Alternative architectural approaches

**Part V — Evolution & Execution Plan**
25. Recommended features and enhancements
26. Implementation roadmap
27. Testing and evaluation strategy
28. Open questions and unresolved decisions

**Acceptance criterion: the independent team test.**
The blueprint must be detailed enough that an engineering team that took no part in the VISION session can understand the proposed system and use the blueprint as the foundation for implementation.

---

## 8. The Boundary: Planning vs Implementation

**The rule:** VISION designs the solution. It does not build the solution.

| VISION **may** produce (design artefacts) | VISION **must not** produce (implementation) |
|---|---|
| Descriptions of what each API should do | Working API code |
| Endpoint and interface contracts (tables, OpenAPI-style outlines) | Server or client implementations |
| Conceptual and logical data models, ER diagrams, table and field lists | Production databases, executed migrations |
| How components should communicate | Running services or deployed infrastructure |
| Algorithms worth considering, with pseudocode and formulas | Complete source files or modules in a programming language |
| How the implementation should be organised | Repository scaffolding, boilerplate, build scripts |
| Which tests should eventually be run | Test code, test execution |
| An implementation roadmap | Execution of that roadmap |

Every code-shaped artefact (pseudocode, schema outline, interface contract) is labelled as a **design artefact, not for direct execution**, and is kept to the minimum needed to make the design clear.

---

## 9. Positioning Statement

> For people and teams who have a project idea but not yet a validated plan, **PROJECT VISION** is an AI-powered Engineering Planning and Decision Intelligence Platform that turns the idea into a researched, validated, architected and easy-to-follow engineering blueprint. Coding assistants help you write code faster. VISION helps you decide **what** is worth building and **how** it should be built, before the first line of code.
