## ADDED Requirements

### Requirement: Join the library (M1)
A person SHALL be able to join the library on their phone with their name, email and home address, and SHALL get a card number at once.

Wireframes: W06 Join the library

#### Scenario: A complete form
- **WHEN** a person fills in their name, email and home address and joins
- **THEN** they become a member and see their new card number

#### Scenario: An email already in use
- **WHEN** a person joins with an email that belongs to a member
- **THEN** the form says the email is already in use and offers to find their card

### Requirement: Show a member card (M2)
A member SHALL be able to show their card on their phone, with their name, card number, a barcode and the date the card expires.

Wireframes: W07 Member card

#### Scenario: At the desk
- **WHEN** a member opens their card
- **THEN** it shows their name, card number, a barcode and the expiry date

### Requirement: Welcome a new member (M3)
The library SHALL send a new member one welcome email with their card number and the opening hours.

Wireframes: W06 Join the library, W12 Welcome email

#### Scenario: Just joined
- **WHEN** a person joins the library
- **THEN** they get one welcome email with their card number and the opening hours

### Requirement: Close a membership (M4)
A librarian SHALL be able to close a membership, but only when the member has no books on loan.

Wireframes: W04 Find a member

#### Scenario: Nothing on loan
- **WHEN** a librarian closes the membership of a member with no books on loan
- **THEN** the card stops working and the member is removed from the member list

#### Scenario: Books still on loan
- **WHEN** a librarian tries to close the membership of a member with books on loan
- **THEN** the screen refuses and lists the books still on loan
