import Link from "next/link";
import { logoutAction } from "@/app/actions";

export function Header({ username }: { username: string }) {
  return (
    <header className="glass sticky top-0 z-20 mx-3 mt-3 rounded-full">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2.5">
        <Link href="/" className="text-base font-semibold">Fotobuch</Link>
        <nav className="ml-auto flex items-center gap-2">
          <span className="mr-2 text-muted">{username}</span>
          <Link href="/settings" className="btn">Einstellungen</Link>
          <form action={logoutAction}><button className="btn">Abmelden</button></form>
        </nav>
      </div>
    </header>
  );
}
