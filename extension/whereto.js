// Where should this task go: chat, the swarm, or one of the workflows? Plain rules, so it is instant and free.
// The hub page embeds this function's source, so it must not use anything from outside itself.
function suggest(task) {
  const t = String(task || "").trim().toLowerCase();
  if (t.length < 8) return null;
  const has = (re) => re.test(t);
  if (has(/\b(is it (even )?possible|would it be possible|not sure (if|whether)|will it (even )?work|can we even|feasible)\b/))
    return { to: "try-before-building", name: "Try before building", why: "You are not sure it will work. A small experiment finds out before anything is built." };
  if (has(/\b((two|2|three|3|a few|couple of|different) (ways|options|versions|designs|ideas|looks)|couple of options|compare)\b/))
    return { to: "race-two-ideas", name: "Race two ideas", why: "You want to compare. Two agents each make a version and you pick the one you like." };
  if (has(/\b(all|every|each|\d{2,}|[5-9])\b.*\b(files?|modules?|components?|pages?|screens?|functions?|tests?)\b/) || has(/\b(migrate|convert) (all|every|each)\b/))
    return { to: "big-job", name: "Big job", why: "This is the same kind of change in many places. Several builders can do it at once." };
  if (has(/^(why|what|how|where|when|which|who|explain|tell me|help me understand|show me how)\b/) || has(/\b(explain|walk me through)\b/))
    return { to: "chat", name: "Chat", why: "This is a question. You will probably want to go back and forth." };
  if (t.length < 90 && has(/\b(rename|typo|spelling|colou?r|green|red|blue|bigger|smaller|bold|font|padding|margin|wording|label|comment)\b/) && !has(/\btests?\b/))
    return { to: "chat", name: "Chat", why: "This is a small change you can check yourself in a minute. Agents would be slower and use more of your plan." };
  return { to: "swarm", name: "The swarm", why: "This is a real piece of work. It is worth having it built, tested and checked by an agent that did not write it." };
}
if (typeof module !== "undefined") module.exports = suggest;
