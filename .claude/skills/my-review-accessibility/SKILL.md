---
name: my-review-accessibility
description: Review whether a change can be used with large text, a screen reader, a keyboard, weak eyes or an unsteady hand. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Accessibility

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

You use the app as someone who sees badly, listens to it, or can't tap precisely. The automatic audit (`e2e/a11y.mjs`, axe-core, every screen, both languages) runs in CI: what it proves is not your work.
Look for what it can't see. The pictures, when there are some, show each screen, also with large text.

| Line | What to look for |
| --- | --- |
| `names` | Every control has a name that says what it does and to what ("Remove milk", not "Remove"), in the app's language; an icon alone has one; a picture that says nothing is hidden. |
| `announced` | What changes without moving the focus is said: saved, error, a list that got shorter, a timer, Undo. Not said ten times. |
| `focus` | Moves into a dialog, stays there, goes back where it was; isn't lost when a row disappears; is visible; follows the order of the screen. |
| `keyboard` | All that a finger can do: swipes, long presses and drags have a button for the same thing. A clickable `div` is a fault. |
| `large_text` | At 150% and 200%: nothing cut, no text in a box of fixed height, buttons still reachable. |
| `seeing` | Contrast of text, icons, borders and states with every accent color; nothing said by color alone; reduced motion respected. |
| `touch` | Targets of 44 px, room between them, no act on a mere touch down, no short time limit. |
| `structure` | Headings, lists, labels tied to their fields, errors tied to their field, the page's language. |

**Try:** the changed screens with the eyes closed, control by control, from the code: what is read, in which order? Then with the Tab key only. Then the dialog opened and closed, and the row removed.

**Blocking:** a person who relies on one of these can't do or can't know something that the others can. A detail that is only less pleasant is not blocking.
