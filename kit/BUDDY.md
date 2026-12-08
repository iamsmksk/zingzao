# Buddy mode: practising with a friend

Type `buddy <friend's name>` in your AI chat (`/buddy` in Claude Code). The AI tutor joins as a third
party: hints for both of you, asks each of you to explain, and logs what each
person learned.

## Two ways to pair

1. **Solo then compare:** both open the same problem, solve alone for
   10 minutes, then explain your approaches to each other and the tutor.
2. **One shared editor:** use **VS Code Live Share** (extension
   `ms-vsliveshare.vsliveshare`, already recommended in this folder).
   - Host: Ctrl/Cmd+Shift+P > `Live Share: Start Collaboration Session`, send
     the link.
   - Roles: the **driver** types, the **navigator** thinks out loud and asks
     questions. Swap every problem.
   - The host runs the AI agent; the guest can follow along in the shared
     terminal.

## Keep it fun

- Shared streak: one problem each day together.
- Weekly contest: `/mock` with 2 problems, same time limit, compare times.
- Shared upsolve queue: missed problems go into `progress/review-queue.md`
  with both names.

## Safety

- Live Share shows your files to your guest: share only this folder, and
  never files with passwords, keys or personal data.
- Two people can agree on a wrong idea: always run the hidden tests
  (`--hidden` or Submit) and let the tutor check the reasoning.
