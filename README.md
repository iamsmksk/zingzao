# ZingZao skills

This branch sets up Claude Code's skills on a new computer. It matches the computer it was made on.

```
git clone -b skills https://github.com/iamsmksk/zingzao.git zingzao-skills
cd zingzao-skills
node install.js --dry-run     # see what it would do
node install.js               # do it
```

You need Node, Git and Claude Code (signed in). Spec Kit also needs [uv](https://docs.astral.sh/uv/).

## What it installs

Six plugin collections (superpowers, mattpocock-skills, claude-mem, gstack, agent-skills, foundry-research), Spec Kit, and a handful of single skills, including the planner and parallel runners from am-will/swarms (they are fetched from that repository). `skills.json` lists each one with where it comes from and the version the original computer had.

Anything already installed is skipped, and one failing step never stops the others. gstack needs one more step afterwards: in a Claude Code chat run `/gstack:gstack-setup`.

## MCP servers (listed, not installed)

`skills.json` also lists the MCP servers ZingZao's Agent hub offers: context7, sequential-thinking, fetch, memory, **CodeGraph** (a local map of your code, used to tell an agent what a change would affect) and playwright. They are not installed by `install.js`, because each one runs a program on your computer. Add them from the hub's MCP servers panel, which shows the exact command and asks you first. `install.js` prints the list at the end so you can see what is available.

## What is not here, and why

- **The skills themselves.** They belong to their authors, and they change. `install.js` fetches each one from its author, so you get the current version. `skills.json` records the version the original computer had, in case you want to match it.
- **Skills from your Claude account.** They come down by themselves when you sign in to Claude on the new computer, and some are personal, so they don't belong in a public repository.

The same list is built into ZingZao (`extension/starter-skills.json`), which can also set these up from inside the app.
