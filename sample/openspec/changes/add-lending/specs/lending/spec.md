## ADDED Requirements

### Requirement: Lend a book to a member (L1)
A librarian SHALL be able to lend a book that is on the shelf to a member, and the book SHALL then show as lent with its due date. A loan lasts three weeks.

Wireframes: W03 Lend a book, W04 Find a member

#### Scenario: A book on the shelf
- **WHEN** a librarian lends a book that is on the shelf to a member
- **THEN** the book shows as lent, with a due date three weeks away

#### Scenario: A book already lent
- **WHEN** a librarian tries to lend a book that is already lent
- **THEN** the loan is refused and the screen says when the book is due back

#### Scenario: A member with an expired card
- **WHEN** a librarian tries to lend a book to a member whose card has expired
- **THEN** the loan is refused and the screen offers to renew the card

### Requirement: Remind a member before the due date (L2)
The library SHALL email a member once, three days before a book is due.

Wireframes: none

#### Scenario: Three days before
- **WHEN** a book is due in three days
- **THEN** the member gets one reminder email naming the book and the due date

### Requirement: Take a book back (L3)
A librarian SHALL be able to mark a lent book as returned, and the book SHALL show as on the shelf again.

#### Scenario: A returned book
- **WHEN** a librarian marks a lent book as returned
- **THEN** the book shows as on the shelf and the loan is closed

#### Scenario: A book returned late
- **WHEN** a librarian marks an overdue book as returned
- **THEN** the loan is closed and the screen says how many days late it was

### Requirement: See overdue loans (L4)
A librarian SHALL see every overdue loan in one list, oldest first, with the book, the member and the number of days overdue.

Wireframes: W05 Overdue loans

#### Scenario: Some loans overdue
- **WHEN** a librarian opens the overdue list
- **THEN** every overdue loan is listed, oldest first

#### Scenario: Nothing overdue
- **WHEN** no loan is overdue
- **THEN** the list says nothing is overdue
