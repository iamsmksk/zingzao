---
name: zing-research
description: Research a question on the web with citations, in the style of Perplexity, and record it in the ZingZao trail. Use when the person asks to research, look up, compare options, fact-check, or find current documentation. Every claim gets a source link, and uncited claims are marked as such.
---
<!-- zingzao-managed -->

# Cited research

Answer the question from sources you actually opened, and leave a record someone can re-check.

## Tools, best first
1. A Perplexity tool if one is connected (an MCP server named Perplexity, or the `llm -m sonar-pro` command from the perplexity-web-research skill). Use `sonar-deep-research` only for broad questions.
2. For long, multi-source questions, the foundry-research plugin (`/foundry-research:deep-research <question>`) if it is installed.
3. Otherwise your own web search and page-fetch tools. Open the pages; do not cite a result you only saw in a snippet.

## Method
1. Split the question into 2 to 5 sub-questions. Search each one.
2. Prefer primary sources: official docs, the repository, the paper, the standard. Treat blogs and forums as leads, not proof.
3. For each claim you will use, note: the claim in your own words, the URL, and a short quote or the section name that supports it.
4. Check any number, version or date against a second source or the primary one. If two sources disagree, say so and show both.
5. Mark confidence: high (primary source, confirmed), medium (one good source), low (secondary or inferred). Say what is unknown.

## Output
- A short answer first, then findings. Every finding ends with its numbered source, like [1].
- A source list at the end: number, title, URL, date retrieved.
- Anything you could not source is labelled "no source found". Do not fill gaps from memory without saying so.

## Record it (if `.zing/trail.js` exists)
One entry per finding or one per question:
`node .zing/trail.js add research "<finding or question>" --text "<claim, quote, caveats>" --source <url> --source <url> --confidence high --by <your name>`
Related earlier work: add `--ref <ID>`. Research with no `--source` is reported as uncited by `node .zing/trail.js verify`.
