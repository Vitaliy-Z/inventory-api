# Employee roles: agreed decisions

Input for a future spec. Split out of the authentication feature, which ships without roles: until this feature lands, all employees have equal access.

## Terms

Add these to `GLOSSARY.md` when the feature starts.

| Term        | Ukrainian | Avoid                |
| ----------- | --------- | -------------------- |
| Role        | роль      | Position, group      |
| Loader      | вантажник | Mover, porter        |
| Storekeeper | комірник  | Warehouseman         |
| Manager     | менеджер  | Supervisor           |
| Accountant  | бухгалтер | Bookkeeper           |
| Director    | керівник  | Manager, head, admin |

## Decisions

- An employee has exactly one role. The default is Loader; the migration makes every existing employee a Loader.
- Roles live in a database table seeded with the five roles above, because a Director will be able to add roles. The endpoint for adding roles comes later.
- Only a Director can change an employee's role. Every other endpoint stays open to any signed-in employee.
- There can be several Directors. A Director can change their own role, but the API refuses to remove the role from the last Director.
- A new role takes effect on the employee's next request, without signing in again.
- The first Director is appointed by a command run on the server. Registration never grants the role.
- Any signed-in employee can list employees with their name, email and role.
