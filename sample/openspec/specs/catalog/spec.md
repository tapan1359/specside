# catalog Specification

## Purpose
Members need to see what the library has before they visit. The catalog lists every book, lets a member search it, and shows the details of one book.

## Requirements

### Requirement: List the books (C1)
The catalog SHALL list every book with its title, author and whether it is on the shelf.

Wireframes: W01 Book list

#### Scenario: A full shelf
- **WHEN** a member opens the catalog
- **THEN** every book is listed with its title, author and shelf status
- **AND** the newest books come first

#### Scenario: No books yet
- **WHEN** the catalog is empty
- **THEN** the page says there are no books yet

### Requirement: Search by title or author (C2)
A member SHALL be able to search the catalog by title or author, and a search with no match SHALL say so plainly.

Wireframes: W01 Book list

#### Scenario: A match
- **WHEN** a member searches for part of a title
- **THEN** the matching books are listed

#### Scenario: No match
- **WHEN** nothing matches the search
- **THEN** the page says no books match and offers to clear the search

### Requirement: Show one book (C3)
The catalog SHALL show one book on its own page, with its title, author, year, shelf mark and a short description.

Wireframes: W02 Book details

#### Scenario: Open a book
- **WHEN** a member picks a book from the list
- **THEN** its page shows the title, author, year, shelf mark and description
