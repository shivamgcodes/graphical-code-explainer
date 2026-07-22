# Product Specification

## What the product does

You point it at a Python repo. It builds a multi-level graph of that repo. You open a browser and navigate that graph.

The graph has three levels of hierarchy (roughly):

1. **System level** — top-level packages / folders. 4–8 nodes. The "what is this repo made of" view.
2. **Module level** — files and classes within a package. Visible when you zoom into a system-level node.
3. **Function level** — individual functions within a file or class. The leaf. Visible when you zoom into a module-level node.

Every node at every level has:
- A name (taken directly from the code)
- A 1–2 sentence description of what it does and why it exists (LLM-generated)

Every edge at every level has:
- A direction (A → B)
- A 1-sentence explanation of why A connects to B and what is significant about what passes between them (LLM-generated)

## Who uses it

An engineer who is new to a codebase — either joining a team, doing a code review, doing due diligence, or trying to understand an open-source library they want to use or contribute to.

## Core user stories

1. "I just joined this team. I want to understand the overall shape of this codebase in 5 minutes."
2. "I need to fix a bug in the auth module. I want to see how auth connects to the rest of the system before I touch anything."
3. "I'm reviewing a PR. I want to understand the module the PR touches, without reading every file in it."
4. "I'm evaluating an open-source library. I want to understand if its architecture makes sense before I adopt it."

## What the product is NOT responsible for

- Keeping the graph in real-time sync with code changes (batch rebuild is fine)
- Explaining runtime behavior or performance
- Showing git history or blame
- Answering freeform questions (no chat interface in v1)

## Input

A path to a local Python repo, or a GitHub URL.

## Output

A web app (local, runs in browser) showing the interactive graph for that repo.
