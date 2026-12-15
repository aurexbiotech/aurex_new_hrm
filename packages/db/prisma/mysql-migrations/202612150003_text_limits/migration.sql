-- Match the API's 500-character limits and MySQL's portable default semantics.
-- Also normalizes an initial schema created by MariaDB before this correction.
ALTER TABLE Department MODIFY description VARCHAR(500) NOT NULL DEFAULT '';
ALTER TABLE Employee MODIFY responsibilities VARCHAR(500) NOT NULL DEFAULT '';
ALTER TABLE Location MODIFY address VARCHAR(500) NOT NULL DEFAULT '';
ALTER TABLE Vendor MODIFY address VARCHAR(500) NOT NULL DEFAULT '';
ALTER TABLE Customer MODIFY address VARCHAR(500) NOT NULL DEFAULT '';
ALTER TABLE PurchaseOrder MODIFY notes VARCHAR(500) NOT NULL DEFAULT '';
