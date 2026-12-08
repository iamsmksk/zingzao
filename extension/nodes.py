"""Linked lists and trees for tests stored as plain data: the code added under the learner's part."""

PREFIX = "# ===== Provided by Zing"
MARK = "# ===== Provided by ZingZao: write your code ABOVE this line and leave the rest as it is ====="

CLASSES = '''
class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next


class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right
'''

# kind -> (how a test value becomes an object, how a result becomes a test value)
HELPERS = {
    "value": ('''
def _value(item):
    return item
''', "_value", "_value"),
    "linked": ('''
def _linked(values):
    head = None
    for value in reversed(values):
        head = ListNode(value, head)
    return head


def _values(head):
    values = []
    while head:
        values.append(head.val)
        head = head.next
        if len(values) > 100000:
            raise ValueError("Your linked list loops back on itself.")
    return values
''', "_linked", "_values"),
    "linked_lists": ('''
def _linked_lists(lists):
    return [_linked(values) for values in lists]


def _many_values(heads):
    return [_values(head) for head in heads]
''', "_linked_lists", "_many_values"),
    "cycle": ('''
def _cycle(pair):
    values, position = pair
    made = [ListNode(value) for value in values]
    for node, following in zip(made, made[1:]):
        node.next = following
    if made and position >= 0:
        made[-1].next = made[position]
    return made[0] if made else None
''', "_cycle", None),
    "tree": ('''
def _tree(values):
    if not values or values[0] is None:
        return None
    root = TreeNode(values[0])
    waiting, at = [root], 1
    for node in waiting:
        for side in ("left", "right"):
            if at < len(values) and values[at] is not None:
                child = TreeNode(values[at])
                if side == "left":
                    node.left = child
                else:
                    node.right = child
                waiting.append(child)
            at += 1
    return root


def _levels(root):
    values, waiting = [], [root]
    for node in waiting:
        values.append(node.val if node else None)
        if node:
            waiting += [node.left, node.right]
        if len(values) > 100000:
            raise ValueError("Your tree loops back on itself.")
    while values and values[-1] is None:
        values.pop()
    return values
''', "_tree", "_levels"),
}


def provided(function, structure):
    """The block for one exercise and the name of the function its tests call."""
    params, returns = structure.get("params"), structure.get("returns")
    if not isinstance(params, list) or any(p not in HELPERS for p in params) or \
            (returns != "first" and (returns not in HELPERS or HELPERS[returns][2] is None)) or \
            (returns == "first" and (not params or HELPERS[params[0]][2] is None)):
        raise ValueError("The exercise has an unusable linked list or tree structure.")
    used = set(params) | {returns} - {"first"}
    if used & {"linked_lists", "cycle"}:
        used.add("linked")
    back = HELPERS[params[0] if returns == "first" else returns][2]
    name = f"{function}_from_test"
    makers = "".join(HELPERS[p][1] + ", " for p in params)
    call = [f"    given = [make(item) for make, item in zip(({makers}), args)]"]
    call += [f"    {function}(*given)", f"    return {back}(given[0])"] if returns == "first" else [f"    return {back}({function}(*given))"]
    helpers = "".join("\n" + HELPERS[kind][0] for kind in HELPERS if kind in used | {"value"})
    wrapper = "\n".join([f"def {name}(*args):", *call])
    return f"{MARK}\n{CLASSES}{helpers}\n\n{wrapper}\n", name


def split(code):
    """(the learner's part, the provided part); ordinary exercises have no provided part."""
    at = code.find(PREFIX)
    return (code, "") if at < 0 else (code[:at].rstrip(), code[at:])


def join(mine, block):
    return mine.rstrip() + "\n\n\n" + block if block else mine
