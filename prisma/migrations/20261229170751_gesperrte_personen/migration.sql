-- Bewusst kein Neuaufbau der Tabelle: An ihr hängen Versionen und Exporte mit Löschkaskade.
ALTER TABLE "Project" ADD COLUMN "blockedPeople" TEXT NOT NULL DEFAULT '[]';
