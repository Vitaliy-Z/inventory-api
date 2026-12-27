# Inventory

Inventory management for a warehouse and the people who work in it.

## Language

### People

**Employee**:
A person who works at the warehouse and is registered in the system.
_Avoid_: User, account

**Session**:
A period of up to seven days during which an employee stays signed in on one device. An employee can have several at once.
_Avoid_: Token, login

### Stock

**Product**:
A kind of goods that the warehouse keeps, identified by its SKU.
_Avoid_: Item, good, article

**SKU**:
The code that identifies one product among all others, regardless of letter case.
_Avoid_: Article, article number, code

**Movement**:
A recorded change in the stock of one product by a whole number of units, made by an employee. It is either a receipt or a write-off.
_Avoid_: Transaction, operation, entry

**Receipt**:
A movement that brings a product into the warehouse.
_Avoid_: Delivery, income, arrival

**Write-off**:
A movement that takes a product out of the warehouse for any reason, not only loss or damage.
_Avoid_: Issue, withdrawal, expense

**Stock**:
The quantity of a product in the warehouse now: all its receipts minus all its write-offs. It is never negative.
_Avoid_: Balance, remainder, inventory
