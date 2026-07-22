# Graphical Code Explainer

A tool that takes a Python codebase and produces an interactive, zoomable graph that lets any engineer — even one unfamiliar with the repo — understand how it is structured and how its parts connect.

## The core idea

When you first look at an unfamiliar codebase, you don't want to read files. You want to understand the shape: what are the big pieces, how do they talk to each other, and then — only when you need to — drill into one piece to see how it works internally.

This tool gives you exactly that. A graph where every node is a real thing in the code, every edge is a real connection, and you can zoom in and out across levels of abstraction.

## The transformer analogy

Imagine a repo that implements a transformer model. At the top level you see four nodes:

```
Tokenization  →  Embeddings  →  Transformer Block  →  Softmax Output
```

That alone tells you the high-level story. Now you click on "Transformer Block." The view zooms in and you now see its internal structure:

```
Input  →  Multi-Head Attention  →  Add & Norm  →  FFN  →  Add & Norm  →  Output
```

And inside Multi-Head Attention you can go one level deeper:

```
Q Projection  →  K Projection  →  V Projection  →  Scaled Dot-Product  →  Concat  →  Output Projection
```

At every level, edges carry a one-sentence explanation: not just "A calls B" but "why does A hand something to B, and what is significant about what it passes."

You can zoom back out at any point. The view at each level is self-contained and comprehensible on its own.

## What this is not

- It is not a documentation generator (no HTML docs, no docstrings)
- It is not a static analysis security tool
- It is not a code search tool
- It is not a chat interface over your codebase

It is a visual comprehension tool. The output is a screen you look at, navigate, and understand.
