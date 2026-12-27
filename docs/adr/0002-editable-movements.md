# Movements can be edited and deleted

Any employee can change the quantity of a movement or delete it, although stock records are usually append-only and corrected by a reversing entry. We chose this because fixing a typo directly is simpler for warehouse staff, and nobody needs an audit trail today. A movement keeps who recorded it and who last changed it, but not its earlier quantities.

## Considered Options

- **A full log** of old quantities and deleted movements: more to build and store, with no current use.
- **Keeping only the author**: a quantity changed by someone else would look like the author's own.

## Consequences

- A deleted movement leaves no trace, and overwritten quantities cannot be recovered. A log added later covers only what happens after it.
- A change or deletion is refused when it would make the current stock negative. Past stock is not checked, so a replay of the remaining movements can pass through negative values.
