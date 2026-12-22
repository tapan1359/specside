## MODIFIED Requirements

### Requirement: List the books (C1)
The catalog SHALL list every book with its title, author and whether it is on the shelf. A lent book SHALL show the date it is due back.

Wireframes: W01 Book list

#### Scenario: A full shelf
- **WHEN** a member opens the catalog
- **THEN** every book is listed with its title, author and shelf status

#### Scenario: A lent book
- **WHEN** a book in the list is lent
- **THEN** it shows "On loan until" and its due date

#### Scenario: No books yet
- **WHEN** the catalog is empty
- **THEN** the page says there are no books yet
- **AND** it says when the library opens
