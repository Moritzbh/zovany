# One row per ad per calendar day

Start from [example.csv](../demo/example.csv). Use UTF-8, the exact header and comma delimiters. This simple format has no quoting, embedded commas or multiline fields. Use up to 10,000 rows and 2 MB. Each import replaces the view after confirmation.

| Field | Meaning |
| --- | --- |
| date | YYYY-MM-DD in one shop timezone |
| ad_id | Stable identifier, 1 to 60 ASCII letters, numbers, underscores or hyphens |
| ad_name | Same name for each ID, 1 to 80 characters |
| sales | Gross sales before refunds, including tax |
| refunds | Gross refunds allocated back to those sales |
| tax | Tax still owed after refunds |
| product_cost | Cost of goods after adjustments |
| fulfilment | Shipping and packing costs |
| fees | Payment and other variable costs |
| spend | Advertising expense |
| orders | Whole number of attributed orders |

Use non-negative euro amounts with a decimal point and at most two decimals. Zero means known zero. Empty costs are rejected. Attribute each order once before preparing this summary. Do not mix currencies. Sales after refunds must cover tax. Cross-period negative sales need reconciliation before import.

Contribution = sales less refunds, tax, product cost, fulfilment, fees and advertising. Fixed costs are excluded. The file stays in the current tab. Only notes on synthetic ads use browser storage. Clear the note field to remove a note. CSV data does not enter the application database.
