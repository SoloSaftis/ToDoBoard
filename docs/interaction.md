# ToDoBoard interaction review

The main question on opening a project is who is doing what. The next likely actions are finding a task, adding one and answering a question. This review applies Apple’s Human Interface Guidelines to the local web board.

| Observation | Design decision | Guidance |
| --- | --- | --- |
| Two large status panels repeated the assignment information above the tasks. | Keep counts visible and put timestamps, assignment details and the activity log in Agents. The first heading moves about 140 CSS pixels higher in the 1000-pixel sample. | [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) |
| Repeated outlines competed with task names. | Use heavier group headings, shared card surfaces and dividers. Reserve blue for task creation. Pair colored status dots with labels and expose the task state to screen readers. | [Color](https://developer.apple.com/design/human-interface-guidelines/color) |
| The add control occupied a separate full row. Narrow controls were harder to tap. | Put Add a task next to search. Use a 44 CSS pixel minimum height for primary touch controls and a 44-pixel drag handle on narrow or coarse-pointer screens. CSS pixels approximate the platform guidance for the web. | [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) |
| A live refresh could lose keyboard focus. A slow save could erase a second draft. | Restore focused filters and task headings, announce pending and saved states, block duplicate submits and retain new edits while saving. | [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback/) |

## Interaction checks

- Press / outside an editor to search. Escape clears search. Typing a slash inside a note leaves the editor focused.
- Open Add a task, type a draft and press Escape. Reopening restores the draft in the same page. Reloading discards unsaved drafts.
- Use Tab and Enter to open tasks. Use the arrow keys on the drag handle to move a row.
- Review the History filter, active claims and agent handoffs after a refresh.
- Sample screenshots cover desktop and narrow layouts. The automated tests simulate keyboard and delayed-save events. Physical touch, screen reader and user testing remain separate checks.
