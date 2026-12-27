# Phase 10 spaced review

The Practice review queue shows up to five due reviews by default. Expand it to see all due work. Each review offers a short reasoning prompt, optional hint and explanation. Where a suitable problem is available, the queue links to a different problem on the same topic within 300 rating points. Known accepted problems are excluded. Incomplete history can leave already solved problems in the suggestions.

Use **Pause review** to keep a card out of the due queue and daily plans. **Resume review** restores the original due date, so an overdue card may become due immediately. Rescheduling for one, three or seven days also resumes the card. Scheduling and grading use card revisions to reject stale actions. Only grades create review history entries.

Pause state is included in the existing optional training sync. An older client that omits the pause field preserves it for retained cards. An explicit null resumes a card. SQLite and D1 use the same revision checked snapshot storage. Review prompts do not record quiz answers or read journal text.
