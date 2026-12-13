What I'd build following this: a solution to normalize the data before it's exported. Something that:

- Enforces requirements for particular columns, such as:
  - non-nullability
  - a consistent date format
  - one of a predefined set of strings for "Status"
- Parses existing data and ensures it follows the rules defined by the solution above

OR

- Automation that downloads the export for her and sends the email to the respective manager with the click of a button.

The first of these two possible next steps would address the data quality issue at the source, so it has reusability for anyone downloading our exports. The second would be a solution I'd implement if we were dealing with a legacy codebase or something that's not easy to change.

The part of this tool that carries over to the other 200 customers is the ingestion layer: the messy CSV parsing, the column and date normalization, and the quality reporting. Every customer's export has the same shapes of problems, so that core repeats, with each customer's rules and statuses as configuration.
