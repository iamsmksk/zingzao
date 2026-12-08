"""Claude Code hook: surfaces the learner's latest progress notes.

  session  -> full summary at session start (stage, recent log, reviews due)
  prompt   -> one-line reminder on every prompt (keeps tutor mode on)

Standard library only. Prints plain text, which Claude Code adds as context.
"""
import os
import sys

ROOT = os.environ.get("CLAUDE_PROJECT_DIR") or os.path.dirname(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools"))

try:
    import progress  # tools/progress.py
except Exception as exc:  # never break the session because of the hook
    print(f"[tutor] progress helper unavailable: {exc}")
    sys.exit(0)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "session"
    try:
        if mode == "prompt":
            print(progress.one_line(ROOT))
        else:
            print(progress.session_summary(ROOT))
    except Exception as exc:
        print(f"[tutor] could not read progress files: {exc}")


if __name__ == "__main__":
    main()
