# Bank account

**Topic:** classes, __init__, methods

## Task

Write a class `BankAccount`:
- `BankAccount(owner, balance=0)`
- `deposit(amount)` adds money and returns the new balance
- `withdraw(amount)` takes money out and returns `True`; if there isn't enough money, change nothing and return `False`
- `get_balance()` returns the balance

Tests call methods in order, like `["BankAccount", "deposit", "get_balance"]` with arguments `[["Ana", 10], [5], []]` and expect `[null, 15, 15]` (null = nothing returned by the constructor).

## Examples

```
acct = BankAccount("Ana", 10)
acct.deposit(5)     -> 15
acct.withdraw(100)  -> False
acct.withdraw(15)   -> True
acct.get_balance()  -> 0
```

## How to run

Write your code in `solution.py`. Tests call your class methods in order.

- Terminal (from the kit folder): `python3 tools/run_tests.py exercises/08_classes/01_bank_account` · add `--hidden` for hidden tests
- VS Code: open `solution.py`, press **Ctrl+Shift+B** (Cmd+Shift+B on Mac)
- Practice page: `python3 practice/server.py`, then pick this item

Stuck? Ask your AI tutor: *"I'm stuck on Bank account"* (or type `hint`).

## Real world

Objects bundle data with the rules that protect it, like 'never go below zero'.

## Hints (open one at a time)

<details><summary>Hint 1 · Nudge</summary>

What data does each account need to remember between method calls?

</details>

<details><summary>Hint 2 · Concept</summary>

Store owner and balance on `self` in `__init__`. Methods read and change `self.balance`.

</details>

<details><summary>Hint 3 · Plan</summary>

__init__ saves both; deposit adds and returns; withdraw checks amount > balance first; get_balance returns it.

</details>

<details><summary>Hint 4 · Skeleton</summary>

```python
class BankAccount:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = ___
    def withdraw(self, amount):
        if ___:
            return False
        ...
```

</details>

## When you pass

Explain your solution to the tutor in your own words (`/check`).
