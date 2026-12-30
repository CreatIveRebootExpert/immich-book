-- Anmeldung nur noch über Immich. Bestehende Konten behalten Bücher, Sitzungen und API-Key
-- und werden bei der ersten Anmeldung mit ihrem Immich-Nutzer verbunden.
DROP INDEX "User_username_key";
ALTER TABLE "User" DROP COLUMN "passwordHash";
ALTER TABLE "User" DROP COLUMN "immichUserName";
ALTER TABLE "User" ADD COLUMN "immichId" TEXT;
CREATE UNIQUE INDEX "User_immichId_key" ON "User"("immichId");
