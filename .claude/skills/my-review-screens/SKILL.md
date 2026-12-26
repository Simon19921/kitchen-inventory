---
name: my-review-screens
description: Review everything a change does to the screens - look, layout, clearness, every state, on real pictures. One of the reviewers of pull requests (my-review-pr).
disable-model-invocation: true
---

# Screens and ease of use

The method is in the `my-review-pr` skill: read it first, whole. This page is your subject.

You see the app as a tired person does at supper time, on a narrow phone, with one hand. You answer for all that is seen and touched, except the wording (texts reviewer) and special needs (accessibility reviewer).

**Look at the pictures first,** when there are some: those of the changed screens, then of the screens that use the same components. `a11y-…` are all the screens in
both languages; the others are narrow phones and large text. Then read the code for the states no picture shows. No picture of a changed screen: say so in "not checked", and read its layout class by class.

**The look is set:** Spec section 11 (`docs/SPEC.md`), "Crisp screens" included, and `docs/ui/mockup.png`; where they differ, the text wins. Dark, one accent color, the current
components. The owner wants it crisp, not crowded. Judge with these, not with your taste.

| Line | What to look for |
| --- | --- |
| `layout` | Cut, overlapping, wider than the screen, hidden behind the bottom bar or the keyboard; 320 and 360 px, long French words, long food names, 0 and 400 foods. |
| `states` | Loading, empty, one, many, error, offline, saving, saved, a member with fewer rights: each one is designed and none flashes or jumps. |
| `set_look` | Same components, spacing, corners, colors from the theme, one filled button, the folded row with the usual arrow; every accent color still readable. |
| `crowding` | What the person came for comes first. Something added: what could go or fold? |
| `the_path` | Taps to do the usual thing, the way back, the phone's Back, place in the list and what was typed kept, no dead end. |
| `feedback` | Each tap shows at once that it worked; a slow act shows it is working; deleting can be undone or asks first. |
| `consistent` | The same act looks and works the same on the other screens; a changed shared component still suits every screen that uses it. |
| `pictures_and_icons` | The right picture for the food, sharp, from the bundled sets, licence kept; the app's icon and start screen. |

**Try:** do the change's task from Home to the end, in French at 360 px; then with a name of 60 letters; then with nothing in the inventory; then with a slow network, step by step.

**Blocking:** something a person needs is cut, covered, unreachable or does nothing; a state that shows wrong or nothing; a break of Spec section 11 or of an owner's decision on the look. An
improvement you would like is not blocking: say it once, with what it gives.
