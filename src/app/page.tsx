import { Header } from "@/components/Header";
import { Library } from "@/components/Library";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { heldBook, shelfBook } from "@/lib/library";
import { requireUser } from "@/lib/session";
import { accessList } from "@/lib/tokens";

export default async function HomePage() {
  const user = await requireUser();
  const [projects, access, held, fonts] = await Promise.all([
    db.project.findMany({ where: { ownerId: user.id }, orderBy: { updatedAt: "desc" } }),
    accessList(user.id),
    heldBook(user.id),
    db.font.findMany({ where: { ownerId: user.id }, select: { id: true, family: true, format: true } }),
  ]);
  return (
    <>
      <Header username={user.username} />
      <Library books={projects.map(shelfBook)} access={access} endpoint={`${env.appUrl}/api/mcp`} held={held} connected={!!user.immichKeyEnc} fonts={fonts} />
    </>
  );
}
